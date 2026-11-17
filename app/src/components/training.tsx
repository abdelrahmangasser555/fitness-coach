// Training mode building blocks: exercise art, tutorial video sheet, and the Start training place/workout picker.
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, ExternalLink, Clock, Flame } from 'lucide-react'
import { Sheet, Chip } from './ui'
import { Fx, FX_NAMES, type FxName } from './fx'
import { useKey } from '@/lib/hooks'
import { store } from '@/lib/store'
import { go, toast } from '@/lib/app'
import { K, uid, today, type Profile } from '@/lib/model'
import { WORKOUTS, CATS, TK, exById, newSession, yt, type CustomExercise, type Exercise, type Place, type Workout, type ActiveTraining } from '@/lib/training'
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
            <iframe className="absolute inset-0 h-full w-full" src={`https://www.youtube-nocookie.com/embed/${ex.video.id}?autoplay=1&rel=0&playsinline=1&modestbranding=1`} title={ex.name} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-secondary/60 px-4 py-6 text-center"><ExArt id={ex.id} ex={ex} size={96} /><div className="text-[13px] text-muted-foreground">Opens a YouTube search for “{ex.name}” so you can pick a demo.</div></div>
        )}
        {ex.cue && <div className="mt-3 rounded-2xl bg-secondary/70 px-4 py-3 text-[14px] leading-snug">{ex.cue}</div>}
        <a href={yt(ex.video, ex.name)} target="_blank" rel="noreferrer" className="mb-2 mt-3 flex items-center justify-center gap-2 rounded-2xl bg-card py-3 text-[14px] font-semibold ring-1 ring-border"><ExternalLink size={16} /> {ex.video.id ? `Watch on YouTube · ${ex.video.channel}` : 'Search YouTube'}</a>
      </>)}
    </Sheet>
  )
}

/** Start training: pick a place, then a workout made for it. Starts locked training mode straight away (no photo needed first). */
export function StartTrainingSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [place, setPlace] = useState<Place | null>(null)
  const [busy, setBusy] = useState(false)
  const close = () => { onClose(); setTimeout(() => setPlace(null), 300) }
  const start = async (w: Workout) => {
    if (busy) return
    setBusy(true)
    try {
      const s = newSession(w, uid(), today())
      localStorage.setItem(`fc.train.${s.id}`, JSON.stringify(s))
      await store.put(K.session(s.id), s)
      await store.put(K.active, { id: s.id, startedAt: s.startedAt, date: s.date } satisfies ActiveTraining)
      close(); go('training')
    } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  const list = WORKOUTS.filter((w) => w.place === place)
  return (
    <Sheet open={open} onClose={close} tall={!!place} title={<span className="flex items-center gap-2">{place && <button aria-label="Back" onClick={() => setPlace(null)} className="-ml-1 grid h-8 w-8 place-items-center rounded-full bg-secondary"><ChevronLeft size={18} /></button>}<Fx name={place === 'gym' ? 'atgym' : place === 'inside' ? 'inside' : 'train'} size={28} />{place ? (place === 'gym' ? 'At the gym' : 'Inside') : 'Start training'}</span>}>
      <AnimatePresence mode="wait" initial={false}>
        {!place ? (
          <motion.div key="place" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
            <p className="mb-3 px-1 text-[14px] text-muted-foreground">Where are you training today?</p>
            <div className="grid grid-cols-2 gap-3 pb-2">
              {([['inside', 'inside', 'Inside', 'Home, office or hotel. No kit needed.'], ['gym', 'atgym', 'At the gym', 'Barbells, machines, cables. Coach-verified.']] as [Place, FxName, string, string][]).map(([v, fx, t, sub]) => (
                <motion.button key={v} data-place={v} whileTap={{ scale: 0.96 }} onClick={() => setPlace(v)}
                  className={cn('flex flex-col items-center gap-2 rounded-[26px] px-3 pb-4 pt-5 text-center ring-1 ring-border', v === 'gym' ? 'bg-gradient-to-b from-[var(--train)]/25 to-card' : 'bg-gradient-to-b from-[var(--fuel)]/22 to-card')}>
                  <Fx name={fx} size={96} />
                  <div className="text-[18px] font-extrabold leading-tight">{t}</div>
                  <div className="text-[12.5px] leading-snug text-muted-foreground">{sub}</div>
                </motion.button>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div key="list" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="pb-3">
            <p className="mb-3 px-1 text-[14px] text-muted-foreground">{place === 'gym' ? 'Pick a session. Snap a photo during it so your coach can verify the gym, insha Allah.' : 'Pick a session. A quick snap or a line about it is all the proof your coach needs.'}</p>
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
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}

