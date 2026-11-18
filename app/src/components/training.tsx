// Training mode building blocks: exercise art, tutorial video sheet, and the Start training place/workout picker.
import { useState, useEffect } from 'react'
import { useStoreVersion } from '@/lib/hooks'
import { nowLoc } from '@/lib/live'
import { todayWorkout, swapKey } from '@/lib/today-workout'
import type { DayPlan, Loc } from '@/lib/model'
import type { TrainingSession } from '@/lib/training'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, ExternalLink, Clock, Flame, Share2 } from 'lucide-react'
import { Sheet, Chip, Button, Input } from './ui'
import { Fx, FX_NAMES, type FxName } from './fx'
import { useKey } from '@/lib/hooks'
import { store } from '@/lib/store'
import { go, toast } from '@/lib/app'
import { K, uid, today, type Profile } from '@/lib/model'
import { WORKOUTS, CATS, TK, exById, newSession, templateToWorkout, yt, type CustomExercise, type Exercise, type Place, type Workout, type WorkoutTemplate, type ActiveTraining } from '@/lib/training'
import { newTemplate, saveTemplate, shareLink, shareTemplate } from '@/lib/workouts'
import { cn } from '@/lib/utils'

const art = import.meta.glob('../assets/ex/*.webp', { eager: true, import: 'default' }) as Record<string, string>
export function exSrc(id: string, sex?: 'male' | 'female') { return art[`../assets/ex/ex-${sex === 'female' ? 'f-' : ''}${id}.webp`] ?? art[`../assets/ex/ex-${id}.webp`] }
export const hasArt = (id: string) => !!art[`../assets/ex/ex-${id}.webp`]
const CAT_TONE: Record<string, string> = { chest: '#ff5a7a', back: '#3fb8ff', shoulders: '#ffb020', arms: '#ff8a3d', legs: '#7c5cff', glutes: '#e05cff', core: '#21d4a8', full: '#ff4d4d', cardio: '#ff3b6b', mobility: '#4dd0e1', sports: '#9ccc3d' }
export const initials = (name: string) => name.replace(/\(.*?\)/g, '').split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
export function useCustomEx() { return useKey<CustomExercise[]>(TK.custom) ?? [] }

/** Exercise picture: clay character (male/female from the profile) when we have one, else the custom icon,
 *  else a generic tile in the category colour with the category icon and the exercise initials. */
export function ExArt({ id, size = 120, className, ex: given }: { id: string; size?: number; className?: string; ex?: Exercise }) {
  const p = useKey<Profile>(K.profile)
  const custom = useCustomEx()
  const src = exSrc(id, p?.sex)
  if (src) return <img src={src} alt="" loading="lazy" draggable={false} className={cn('shrink-0 select-none object-contain drop-shadow-[0_8px_14px_rgba(0,0,0,0.3)]', className)} style={{ width: size, height: size }} />
  const ex = given ?? exById(id, custom)
  if (ex?.icon && (FX_NAMES as string[]).includes(ex.icon)) return <span className={cn('grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}><Fx name={ex.icon as FxName} size={Math.round(size * 0.86)} /></span>
  const tone = CAT_TONE[ex?.cat ?? ''] ?? '#8b8b9a'; const catIcon = (CATS.find((c) => c.id === ex?.cat)?.icon ?? 'workout') as FxName
  return (
    <span data-generic-ex className={cn('relative grid shrink-0 place-items-center overflow-hidden rounded-[30%] text-white', className)}
      style={{ width: size * 0.84, height: size * 0.84, margin: size * 0.08, background: `radial-gradient(120% 120% at 30% 20%, ${tone}, ${tone}99 55%, #1b1b22)`, boxShadow: `inset 0 2px 6px rgba(255,255,255,0.35), 0 6px 14px -6px ${tone}` }}>
      <span className="num font-extrabold tracking-tight drop-shadow" style={{ fontSize: size * 0.3 }}>{initials(ex?.name ?? id)}</span>
      {size >= 40 && <Fx name={catIcon} size={Math.round(size * 0.34)} className="absolute bottom-[4%] right-[4%]" />}
    </span>
  )
}

export function VideoSheet({ ex, onClose }: { ex: Exercise | null; onClose: () => void }) {
  return (
    <Sheet open={!!ex} onClose={onClose} title={ex ? <span className="flex items-center gap-2"><ExArt id={ex.id} ex={ex} size={30} />{ex.name}</span> : null}>
      {ex && (<>
        {ex.video.id ? (
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
            {/* The host sends Referrer-Policy: no-referrer; YouTube refuses embeds without a referrer (Error 153), so this iframe opts back in. */}
            <iframe className="absolute inset-0 h-full w-full" src={`https://www.youtube-nocookie.com/embed/${ex.video.id}?autoplay=1&rel=0&playsinline=1&modestbranding=1&origin=${encodeURIComponent(location.origin)}&widget_referrer=${encodeURIComponent(location.origin + location.pathname)}`} title={ex.name} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen data-yt-embed />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-secondary/60 px-4 py-6 text-center"><ExArt id={ex.id} ex={ex} size={96} /><div className="text-[13px] text-muted-foreground">Opens a YouTube search for “{ex.name}” so you can pick a demo.</div></div>
        )}
        {ex.cue && <div className="mt-3 rounded-2xl bg-secondary/70 px-4 py-3 text-[14px] leading-snug">{ex.cue}</div>}
        <a href={yt(ex.video, ex.name)} target="_blank" rel="noreferrer" className="mb-2 mt-3 flex items-center justify-center gap-2 rounded-2xl bg-card py-3 text-[14px] font-semibold ring-1 ring-border"><ExternalLink size={16} /> {ex.video.id ? `Open in YouTube · ${ex.video.channel}` : 'Search YouTube'}</a>
        {ex.video.id && <div className="mb-2 text-center text-[11.5px] text-muted-foreground">Not playing? Open it in the YouTube app instead.</div>}
      </>)}
    </Sheet>
  )
}

/** Start training: pick a place, then a workout made for it. Starts locked training mode straight away (no photo needed first). */
export function useTodayWorkout() {
  useStoreVersion()
  const p = useKey<Profile>(K.profile); const d = today(); const loc = nowLoc(d) as Loc | undefined
  const plan = useKey<DayPlan>(K.plan(d)); const tpls = useKey<WorkoutTemplate[]>(TK.templates) ?? []
  const sessions = store.keysWithPrefix('session:').map((k) => store.get<TrainingSession>(k)!).filter((x) => x?.endedAt)
  const [swap, setSwapS] = useState<string | null>(() => localStorage.getItem(swapKey(d)))
  const setSwap = (id: string | null) => { if (id) localStorage.setItem(swapKey(d), id); else localStorage.removeItem(swapKey(d)); setSwapS(id) }
  return { ...todayWorkout(p!, d, loc, plan, sessions, tpls, swap), setSwap, swapped: !!swap }
}

/** Today's planned workout (opened from Today's workout card): start straight away or swap within the place rules. */
function TodayView({ onStart, busy }: { onStart: (w: Workout, tpl?: string) => void; busy: boolean }) {
  const t = useTodayWorkout(); const custom = useCustomEx(); const [swapping, setSwapping] = useState(false)
  const w = t.workout; const exs = w.items.map((x) => exById(x, custom)).filter(Boolean) as Exercise[]
  const groups: [string, Workout[]][] = [['At the gym', t.options.filter((o) => o.place === 'gym')], ['Home & indoor', t.options.filter((o) => o.place === 'inside')]]
  return (
    <div className="pb-3" data-today-workout={w.id}>
      {t.notice && <div data-place-notice={t.where} className="mb-3 flex items-start gap-2 rounded-2xl bg-secondary/70 px-3 py-2.5 text-[12.5px] text-muted-foreground"><Fx name={t.where === 'out' ? 'out' : t.where === 'office' ? 'office' : 'home'} size={26} /><span>{t.notice}</span></div>}
      <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[var(--train)]/30 to-card p-4 ring-1 ring-[var(--train)]/40">
        <div className="flex items-center gap-3"><Fx name={w.icon as FxName} size={76} /><div className="min-w-0"><div className="text-[12px] font-semibold uppercase tracking-wide text-[var(--train)]">{t.why}</div><div className="text-[24px] font-extrabold leading-tight" data-today-title>{w.title}</div><div className="text-[12.5px] text-muted-foreground">{w.sub}</div></div></div>
        <div className="mt-2 flex flex-wrap gap-1.5"><Chip tone="train">{w.place === 'gym' ? 'At the gym' : 'Inside'}</Chip><Chip><Clock size={10} />{w.minutes} min</Chip><Chip tone="move"><Flame size={10} />~{w.kcal} kcal</Chip></div>
        {exs.length > 0 && <div className="mt-3 space-y-1.5">{exs.map((e) => <div key={e.id} className="flex items-center gap-2 rounded-2xl bg-background/50 px-2 py-1.5"><ExArt id={e.id} size={38} className="drop-shadow-none" /><span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{e.name}</span><span className="num text-[12px] text-muted-foreground">{e.sets}×{e.reps ?? (e.sec ? e.sec + 's' : e.min ? e.min + 'm' : '')}</span></div>)}</div>}
        <Button variant="train" size="lg" className="mt-4 w-full" disabled={busy} onClick={() => onStart(w, w.id.startsWith('tpl:') ? w.id.slice(4) : undefined)} data-today-start>Start {w.title}</Button>
      </div>
      <button onClick={() => setSwapping(!swapping)} data-today-swap className="mt-3 w-full rounded-2xl bg-secondary py-2.5 text-[14px] font-semibold">{swapping ? 'Hide other workouts' : 'Swap workout'}</button>
      {t.swapped && <button onClick={() => t.setSwap(null)} className="mt-2 w-full text-center text-[12px] text-muted-foreground underline">Back to the planned workout</button>}
      {swapping && groups.map(([label, list]) => list.length > 0 && (
        <div key={label} className="mt-3" data-swap-group={label}>
          <div className="mb-2 px-1 text-[12.5px] font-semibold text-muted-foreground">{label}</div>
          <div className="grid grid-cols-2 gap-2">{list.map((o) => <motion.button key={o.id} whileTap={{ scale: 0.96 }} data-swap-option={o.id} onClick={() => { t.setSwap(o.id); setSwapping(false) }} className={cn('flex items-center gap-2 rounded-[18px] bg-card p-2 text-left ring-1', o.id === w.id ? 'ring-[var(--train)]' : 'ring-border')}><Fx name={o.icon as FxName} size={40} /><div className="min-w-0"><div className="truncate text-[13.5px] font-bold">{o.title}</div><div className="text-[11px] text-muted-foreground">{o.minutes} min</div></div></motion.button>)}</div>
        </div>))}
      {swapping && !t.gymAllowed && <div className="mt-3 rounded-2xl bg-secondary/50 px-3 py-2 text-[12px] text-muted-foreground" data-gym-locked>Gym workouts appear when you’re home (the gym is 5 minutes from home).</div>}
    </div>
  )
}

export function StartTrainingSheet({ open, onClose, today: todayMode }: { open: boolean; onClose: () => void; today?: boolean }) {
  const [place, setPlace] = useState<Place | null>(null)
  const [chooser, setChooser] = useState(false)
  useEffect(() => { if (open) setChooser(!todayMode) }, [open, todayMode])
  const here = nowLoc(today())
  const [busy, setBusy] = useState(false)
  const [naming, setNaming] = useState<Workout | null>(null); const [name, setName] = useState('')
  const custom = useCustomEx()
  const tpls = (useKey<WorkoutTemplate[]>(TK.templates) ?? []).filter((t) => t.place === place).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const close = () => { onClose(); setTimeout(() => { setPlace(null); setNaming(null); setName(''); setChooser(false) }, 300) }
  const startOwn = async () => {
    if (!naming || !place) return
    const t = newTemplate(name || (place === 'gym' ? 'My gym workout' : 'My home workout'), place)
    await saveTemplate(t)
    await start({ ...naming, id: `tpl:${t.id}`, title: t.name, items: [] }, t.id)
  }
  const start = async (w: Workout, template?: string) => {
    if (w.id.endsWith('-own') && !template) { setNaming(w); return }
    if (busy) return
    setBusy(true)
    try {
      await startSession(w, template, custom)
      close(); go('training')
    } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  const list = WORKOUTS.filter((w) => w.place === place)
  return (
    <Sheet open={open} onClose={close} tall={!!place || !chooser} title={!chooser && !place ? <span className="flex items-center gap-2"><Fx name="train" size={28} />Today’s workout</span> : <span className="flex items-center gap-2">{place && <button aria-label="Back" onClick={() => setPlace(null)} className="-ml-1 grid h-8 w-8 place-items-center rounded-full bg-secondary"><ChevronLeft size={18} /></button>}<Fx name={place === 'gym' ? 'atgym' : place === 'inside' ? 'inside' : 'train'} size={28} />{place ? (place === 'gym' ? 'At the gym' : 'Inside') : 'Start training'}</span>}>
      <AnimatePresence mode="wait" initial={false}>
        {!chooser && !place ? (
          <motion.div key="today" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <TodayView busy={busy} onStart={(w, tpl) => void start(w, tpl)} />
            <button onClick={() => setChooser(true)} className="mb-2 w-full text-center text-[12.5px] font-semibold text-muted-foreground">Pick a place and workout instead</button>
          </motion.div>
        ) : !place ? (
          <motion.div key="place" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
            <p className="mb-3 px-1 text-[14px] text-muted-foreground">Where are you training today?</p>
            <div className="grid grid-cols-2 gap-3 pb-2">
              {([['inside', 'inside', 'Inside', 'Home, office or hotel. No kit needed.'], ['gym', 'atgym', 'At the gym', 'Barbells, machines, cables. Coach-verified.']] as [Place, FxName, string, string][]).map(([v, fx, t, sub]) => (
                <motion.button key={v} data-place={v} whileTap={{ scale: 0.96 }} onClick={() => { if (v === 'gym' && here && here !== 'home') { toast(here === 'office' ? 'You’re at the office. Gym sessions are for when you’re home.' : 'You’re out. The gym opens up when you get home, insha Allah.'); return } setPlace(v) }}
                  data-locked={v === 'gym' && here && here !== 'home' ? 'true' : undefined}
                  className={cn('flex flex-col items-center gap-2 rounded-[26px] px-3 pb-4 pt-5 text-center ring-1 ring-border', v === 'gym' ? 'bg-gradient-to-b from-[var(--train)]/25 to-card' : 'bg-gradient-to-b from-[var(--fuel)]/22 to-card', v === 'gym' && here && here !== 'home' && 'opacity-50 grayscale')}>
                  <Fx name={fx} size={96} />
                  <div className="text-[18px] font-extrabold leading-tight">{t}</div>
                  <div className="text-[12.5px] leading-snug text-muted-foreground">{v === 'gym' && here && here !== 'home' ? 'Only from home' : sub}</div>
                </motion.button>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div key="list" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="pb-3">
            <p className="mb-3 px-1 text-[14px] text-muted-foreground">{place === 'gym' ? 'Pick a session. Snap a photo during it so your coach can verify the gym, insha Allah.' : 'Pick a session. A quick snap or a line about it is all the proof your coach needs.'}</p>
            {naming ? (
              <div className="rounded-[22px] bg-card p-4 ring-1 ring-border" data-name-step>
                <div className="flex items-center gap-2"><Fx name="train" size={44} /><div><div className="text-[16px] font-bold">Name your workout</div><div className="text-[12.5px] text-muted-foreground">It’s saved so you can repeat it or share it later.</div></div></div>
                <Input autoFocus className="mt-3" value={name} onChange={(e) => setName(e.target.value)} placeholder={place === 'gym' ? 'e.g. Chest & back, Thursday' : 'e.g. 20-minute bedroom burner'} maxLength={60} data-workout-name onKeyDown={(e) => { if (e.key === 'Enter') void startOwn() }} />
                <div className="mt-3 flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setNaming(null)}>Back</Button><Button variant="train" className="flex-[2]" disabled={busy} onClick={startOwn} data-name-start>Start and pick exercises</Button></div>
              </div>
            ) : <>
            {tpls.length > 0 && <>
              <div className="mb-2 px-1 text-[12.5px] font-semibold text-muted-foreground">Your workouts</div>
              <div className="mb-3 grid grid-cols-2 gap-2.5">
                {tpls.map((t) => { const w = templateToWorkout(t); return (
                  <div key={t.id} className="relative">
                    <motion.button data-template={t.name} whileTap={{ scale: 0.96 }} disabled={busy} onClick={() => start(w, t.id)} className="flex w-full flex-col items-start rounded-[22px] bg-gradient-to-b from-[var(--train)]/18 to-card p-3 text-left ring-1 ring-[var(--train)]/40">
                      <Fx name="train" size={48} />
                      <div className="mt-1 pr-6 text-[15px] font-bold leading-tight">{t.name}</div>
                      <div className="mt-0.5 text-[11.5px] text-muted-foreground">{w.sub}</div>
                      <div className="mt-2 flex -space-x-2">{t.items.slice(0, 4).map((x) => <span key={x.id} className="grid h-8 w-8 place-items-center rounded-full bg-secondary ring-2 ring-card"><ExArt id={x.id} size={26} className="drop-shadow-none" /></span>)}</div>
                    </motion.button>
                    <ShareButton t={t} className="absolute right-2 top-2" />
                  </div>) })}
              </div>
              <div className="mb-2 px-1 text-[12.5px] font-semibold text-muted-foreground">Suggestions</div>
            </>}
            <div className="grid grid-cols-2 gap-2.5">
              {list.map((w) => (
                <motion.button key={w.id} data-workout={w.id} whileTap={{ scale: 0.96 }} disabled={busy} onClick={() => start(w)} className="flex flex-col items-start rounded-[22px] bg-card p-3 text-left ring-1 ring-border active:bg-secondary">
                  <Fx name={w.icon as FxName} size={64} />
                  <div className="mt-1.5 text-[15.5px] font-bold leading-tight">{w.title}</div>
                  <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">{w.sub}</div>
                  <div className="mt-2 flex flex-wrap gap-1"><Chip tone="train"><Clock size={10} />{w.minutes}m</Chip><Chip tone="move"><Flame size={10} />{w.kcal}</Chip></div>
                  {!w.items.length && <div className="mt-2 text-[11px] font-semibold text-[var(--train)]">220+ exercises · add your own</div>}
                  <div className="mt-2 flex -space-x-2">{w.items.slice(0, 4).map((x) => <span key={x} className="grid h-8 w-8 place-items-center rounded-full bg-secondary ring-2 ring-card"><ExArt id={x} size={26} className="drop-shadow-none" /></span>)}</div>
                </motion.button>
              ))}
            </div>
            <div className="mt-3 px-1 text-[11.5px] text-muted-foreground">Workouts are suggestions: add or remove any exercise during the session.</div>
            </>}
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}


/** Share a named workout: publishes an anonymous encrypted copy and opens the share sheet (or copies the link). */
export function ShareButton({ t, className, label }: { t: WorkoutTemplate; className?: string; label?: boolean }) {
  const [busy, setBusy] = useState(false)
  const go2 = async (e: React.MouseEvent) => {
    e.stopPropagation(); if (busy) return
    if (!t.items.length) { toast('Add some exercises first, then share it'); return }
    setBusy(true)
    try { const url = await shareTemplate(t); const r = await shareLink(url, t.name); if (r === 'copied') toast('Link copied. Send it to a friend.'); else if (r === 'failed') toast(url) } catch (er) { toast((er as Error).message) } finally { setBusy(false) }
  }
  return label
    ? <Button size="sm" variant="secondary" onClick={go2} disabled={busy} className={className} data-share-workout={t.name}><Share2 size={14} />{busy ? 'Sharing…' : 'Share'}</Button>
    : <button aria-label={`Share ${t.name}`} onClick={go2} disabled={busy} data-share-workout={t.name} className={cn('grid h-8 w-8 place-items-center rounded-full bg-background/70 backdrop-blur', className)}><Share2 size={15} /></button>
}

/** Start locked training mode for a workout (optionally a named template). */
export async function startSession(w: Workout, template: string | undefined, custom: CustomExercise[]) {
  const s = { ...newSession(w, uid(), today(), undefined, custom), ...(template ? { template } : {}) }
  localStorage.setItem(`fc.train.${s.id}`, JSON.stringify(s))
  await store.put(K.session(s.id), s)
  await store.put(K.active, { id: s.id, startedAt: s.startedAt, date: s.date } satisfies ActiveTraining)
  // publish 'training now' to partner/family straight away (the timer ring on their side)
  void (globalThis as unknown as { __fcTick?: (f: boolean) => Promise<void> }).__fcTick?.(true)
}
