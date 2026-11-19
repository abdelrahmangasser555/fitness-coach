// Locked training mode. While `train:active` is set, the whole app is this screen: only Add food, Take a snap and Finish.
import { feedback } from '@/lib/feedback'
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Check, Eye, Minus, Plus, Play, Loader2, SkipForward, Timer, Camera, PenLine, Trash2 } from 'lucide-react'
import { Button, Chip, Sheet, Textarea } from '@/components/ui'
import { Fx, type FxName } from '@/components/fx'
import { FoodSheet, Thumb } from '@/components/sheets'
import { ExArt, VideoSheet, useCustomEx } from '@/components/training'
import { ExerciseLibrary } from '@/components/exercise-library'
import { useKey, saveImage } from '@/lib/hooks'
import { store } from '@/lib/store'
import { go, toast, updateDay } from '@/lib/app'
import { K, type FoodEntry, type WorkoutLog, type GymCheckin } from '@/lib/model'
import { adjustRest } from '@/lib/game'
import { templates, saveTemplate } from '@/lib/workouts'
import { exById, exLog, sessionStats, toTemplateItem, workoutById, type ActiveTraining, type ExLog, type Exercise, type SetLog, type TrainingSession } from '@/lib/training'
import { cn } from '@/lib/utils'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`
const hms = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : mmss(s))

export default function Training() {
  const active = useKey<ActiveTraining | null>(K.active)
  const remote = useKey<TrainingSession>(active ? K.session(active.id) : '__none')
  const [s, setS] = useState<TrainingSession | null>(() => { if (!active) return null; try { return JSON.parse(localStorage.getItem(`fc.train.${active.id}`) || 'null') } catch { return null } })
  useEffect(() => { if (!s && remote) setS(remote) }, [remote, s])
  // finished on another device → leave locked mode here too
  useEffect(() => { if (remote?.endedAt && active) { localStorage.removeItem(`fc.train.${active.id}`); void store.put(K.active, null) } }, [remote?.endedAt])
  const dirty = useRef(false)
  const save = (n: TrainingSession, push = false) => {
    setS(n); localStorage.setItem(`fc.train.${n.id}`, JSON.stringify(n))
    if (push) { dirty.current = false; void store.put(K.session(n.id), n) } else dirty.current = true
  }
  useEffect(() => { const t = setInterval(() => { if (dirty.current && s) { dirty.current = false; void store.put(K.session(s.id), s) } }, 120_000); return () => clearInterval(t) }, [s])

  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t) }, [])
  const [cur, setCur] = useState<number | null>(null)
  const savedRests = useKey<Record<string, number>>(K.rest) || {}
  // rest belongs to the exercise whose set was just ticked, even after the screen moves on to the next one
  const [rest, setRest] = useState<{ until: number; total: number; note?: string; exId: string; exName: string; dflt: number } | null>(null)
  const [hold, setHold] = useState<{ e: number; k: number; until: number } | null>(null)
  const [video, setVideo] = useState<string | null>(null)
  const [food, setFood] = useState(false)
  const [finish, setFinish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [snapBusy, setSnapBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const custom = useCustomEx()
  const [lib, setLib] = useState(false)
  const autoLib = useRef(false)
  useEffect(() => { if (s && !s.exercises.length && !autoLib.current) { autoLib.current = true; setLib(true) } }, [s])
  // named workouts: keep the saved template in step with the exercises picked in this session
  const tplSig = s?.template ? s.exercises.map((x) => x.id).join(',') : ''
  useEffect(() => {
    if (!s?.template) return
    const h = setTimeout(() => { const t = templates().find((x) => x.id === s.template); if (!t) return
      const items = s.exercises.map((x) => exById(x.id, custom, x)).filter((x): x is Exercise => !!x).map(toTemplateItem)
      if (items.map((i) => i.id).join(',') === t.items.map((i) => i.id).join(',')) return
      void saveTemplate({ ...t, items, updatedAt: new Date().toISOString() }) }, 2000)
    return () => clearTimeout(h)
  }, [tplSig]) // eslint-disable-line react-hooks/exhaustive-deps
  const w = s ? workoutById(s.workout) : undefined
  const stats = useMemo(() => (s ? sessionStats(s) : null), [s])

  const now = Date.now()
  useEffect(() => { if (rest && now >= rest.until) { setRest(null); navigator.vibrate?.([120, 60, 120]) } }, [now, rest])
  useEffect(() => { if (hold && now >= hold.until) { const h = hold; setHold(null); navigator.vibrate?.(200); setSet(h.e, h.k, { done: true }, true) } }, [now, hold])

  if (!active) return null
  if (!s) return <div className="fixed inset-0 z-40 grid place-items-center bg-background"><Loader2 className="animate-spin text-muted-foreground" /></div>
  const idx = Math.min(cur ?? Math.max(0, s.exercises.findIndex((e) => !e.done)), Math.max(0, s.exercises.length - 1))
  const e = s.exercises[idx] as ExLog | undefined; const def = e ? exById(e.id, custom, e)! : undefined
  const el = Math.floor((now - new Date(s.startedAt).getTime()) / 1000)
  const pct = stats!.setsTotal ? stats!.setsDone / stats!.setsTotal : 0
  function nudgeRest(delta: number) {
    if (!rest) return
    const left = Math.max(0, Math.ceil((rest.until - Date.now()) / 1000))
    const next = adjustRest(left, delta)
    if (delta < 0 && next === left) { feedback('error'); return }
    const base = savedRests[rest.exId] ?? (rest.dflt || 15)
    const saved = adjustRest(base, delta)
    void store.put(K.rest, { ...savedRests, [rest.exId]: saved })
    setRest({ ...rest, until: Date.now() + next * 1000, total: Math.max(rest.total, next), note: `Rest saved for ${rest.exName}: ${mmss(saved)}` })
    feedback('toggle')
  }
  function resetRest() {
    if (!rest) return
    const map = { ...savedRests }; delete map[rest.exId]
    void store.put(K.rest, map)
    const d = rest.dflt > 0 ? rest.dflt : 15
    setRest({ ...rest, until: Date.now() + d * 1000, total: d, note: `Rest reset for ${rest.exName}: ${mmss(d)} (default)` })
    feedback('toggle')
  }

  function patchEx(i: number, f: (x: ExLog) => ExLog, push = false) { save({ ...s!, exercises: s!.exercises.map((x, j) => (j === i ? f(x) : x)) }, push) }
  function setSet(i: number, k: number, p: Partial<SetLog>, fromTimer = false) {
    const x = s!.exercises[i]; const sets = x.sets.map((y, j) => (j === k ? { ...y, ...p } : y))
    const allDone = sets.every((y) => y.done)
    const justDone = p.done === true && !x.sets[k].done
    patchEx(i, () => ({ ...x, sets, done: allDone }), allDone && !x.done)
    if (justDone) {
      navigator.vibrate?.(30)
      const d = exById(x.id, custom, x)!
      const secs = savedRests[x.id] ?? d.rest
      if (allDone) { toast(`${x.name} done ✓`); const next = s!.exercises.findIndex((y, j) => j !== i && !y.done); if (next >= 0) setTimeout(() => setCur(next), 450) }
      if (secs) setRest({ until: Date.now() + secs * 1000, total: secs, exId: x.id, exName: x.name, dflt: d.rest, note: savedRests[x.id] != null ? `Rest saved for ${x.name}: ${mmss(secs)}` : undefined })
    }
  }
  function toggleEx(i: number) { const x = s!.exercises[i]; const done = !x.done; patchEx(i, () => ({ ...x, done, sets: x.sets.map((y) => ({ ...y, done })) }), true); if (done) { toast(`${x.name} done ✓`); const next = s!.exercises.findIndex((y, j) => j !== i && !y.done); if (next >= 0) setTimeout(() => setCur(next), 350) } }
  function addEx(ex: Exercise) { const n = { ...s!, exercises: [...s!.exercises, exLog(ex)] }; save(n, s!.exercises.length === 0); if (!s!.exercises.length) setCur(0) }
  function removeEx(i: number) {
    const x = s!.exercises[i]; if (x.sets.some((y) => y.done) && !confirm(`Remove ${x.name}? Its ticked sets will be dropped.`)) return
    save({ ...s!, exercises: s!.exercises.filter((_, j) => j !== i) }, true); setCur(Math.max(0, i - 1)); toast(`${x.name} removed`)
  }
  function addSet(i: number) { const x = s!.exercises[i]; const last = x.sets[x.sets.length - 1] ?? {}; patchEx(i, () => ({ ...x, done: false, sets: [...x.sets, { ...last, done: false }] })) }

  async function snap(f: File | undefined) {
    if (!f) return
    setSnapBusy(true)
    try {
      const m = await saveImage(f, 'gym', { date: s!.date })
      save({ ...s!, proof: { ...s!.proof, photos: [...s!.proof.photos, m.id] } }, true)
      toast(s!.place === 'gym' ? 'Snap attached. Your coach will verify the gym' : 'Snap attached as proof')
    } catch (err) { toast((err as Error).message) } finally { setSnapBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }
  function onFood(m: FoodEntry) { save({ ...s!, foods: [...(s!.foods || []), m.id] }, true) }

  async function done(discard = false) {
    setBusy(true)
    try {
      if (discard) { await store.put(K.session(s!.id), null) }
      else {
        const minutes = Math.max(1, Math.round(el / 60))
        const kcal = Math.round((w?.kcal ?? 200) * Math.min(1.5, Math.max(0.3, minutes / (w?.minutes ?? 30))))
        const noProof = !s!.proof.photos.length && !s!.proof.text?.trim()
        const end = new Date().toISOString()
        let checkin: string | undefined
        await updateDay(s!.date, (d) => {
          const log: WorkoutLog = { id: s!.id, time: s!.startedAt, kind: s!.place === 'gym' ? 'gym' : 'home', title: s!.title, minutes, kcal, done: s!.exercises.filter((x) => x.done).map((x) => x.name), note: `session:${s!.id}` }
          const gym = [...(d.gym || [])]
          if (s!.place === 'gym') { const c: GymCheckin = { id: `g${s!.id}`, at: s!.startedAt, endedAt: end, minutes, photo: s!.proof.photos[0], session: s!.id, ...(noProof ? { rejected: true, reviewNote: 'No snap or note added' } : {}) }; checkin = c.id; gym.push(c) }
          return { ...d, workouts: [...d.workouts.filter((x) => x.id !== s!.id), log], gym }
        })
        await store.put(K.session(s!.id), { ...s!, endedAt: end, minutes, kcal, noProof: noProof || undefined, checkin })
      }
      localStorage.removeItem(`fc.train.${s!.id}`)
      await store.put(K.active, null)
      void (globalThis as unknown as { __fcTick?: (f: boolean) => Promise<void> }).__fcTick?.(true)
      feedback('success')
      setFinish(false)
      toast(discard ? 'Session discarded' : 'Session saved. Well done, alhamdulillah 💪')
      go(discard ? 'today' : `train?s=${s!.id}`)
    } catch (err) { toast((err as Error).message) } finally { setBusy(false) }
  }

  const restLeft = rest ? Math.ceil((rest.until - now) / 1000) : 0
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background" data-training>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(ev) => snap(ev.target.files?.[0])} />
      {/* header */}
      <div className="shrink-0 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <Fx name={(w?.icon ?? 'train') as FxName} size={44} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground"><span className="h-2 w-2 animate-pulse rounded-full bg-[var(--move)]" />Training · {s.place === 'gym' ? 'At the gym' : 'Inside'}</div>
            <div className="truncate text-[19px] font-extrabold leading-tight">{s.title}</div>
          </div>
          <div className="text-right"><div className="num text-[30px] font-bold leading-none tabular-nums">{hms(el)}</div><div className="mt-0.5 text-[11px] text-muted-foreground">{stats!.exDone}/{stats!.exTotal} moves</div></div>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-secondary"><motion.div className="h-full rounded-full bg-gradient-to-r from-[var(--train)] to-[var(--fuel)]" animate={{ width: `${Math.round(pct * 100)}%` }} /></div>
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{stats!.setsDone} of {stats!.setsTotal} sets</span><span className="flex items-center gap-2">{s.proof.photos.length > 0 && <span className="text-[var(--fuel)]">📸 {s.proof.photos.length}</span>}{(s.foods?.length ?? 0) > 0 && <span>🍽 {s.foods!.length}</span>}</span></div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-40">
        {/* exercise strip */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 pt-1 [scrollbar-width:none]">
          {s.exercises.map((x, i) => (
            <button key={x.id + i} onClick={() => setCur(i)} data-ex={x.id} className={cn('relative flex w-[68px] shrink-0 flex-col items-center rounded-2xl pb-1.5 pt-1 ring-1 transition', i === idx ? 'bg-[var(--train)]/15 ring-[var(--train)]' : 'bg-card ring-border', x.done && 'opacity-60')}>
              <ExArt id={x.id} size={48} className="drop-shadow-none" />
              <span className="mt-0.5 w-full truncate px-1 text-center text-[9.5px] font-semibold">{x.name}</span>
              {x.done && <span className="absolute right-1 top-1 grid h-4.5 w-4.5 place-items-center rounded-full bg-[var(--fuel)] text-black"><Check size={11} strokeWidth={3.5} /></span>}
            </button>
          ))}
          <button onClick={() => setLib(true)} data-add-exercise className="flex w-[68px] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-[var(--train)]/50 text-[var(--train)]"><Plus size={22} strokeWidth={3} /><span className="text-[9.5px] font-bold">Add</span></button>
        </div>

        {/* current exercise */}
        {!e || !def ? (
          <button onClick={() => setLib(true)} className="mt-2 flex w-full flex-col items-center gap-2 rounded-[28px] bg-gradient-to-b from-[var(--train)]/18 to-card px-4 py-8 text-center ring-1 ring-border">
            <Fx name="train" size={96} /><div className="text-[20px] font-extrabold">Build your session</div><div className="text-[13px] text-muted-foreground">Pick exercises from the library or create your own. Add more any time.</div>
            <span className="mt-2 flex items-center gap-1.5 rounded-full bg-[var(--train)] px-4 py-2 text-[14px] font-bold text-black"><Plus size={16} strokeWidth={3} />Add exercises</span>
          </button>
        ) : (<>
        <AnimatePresence mode="wait">
          <motion.div key={idx} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}
            className="relative mt-1 overflow-hidden rounded-[28px] bg-gradient-to-b from-[var(--train)]/18 via-card to-card p-4 ring-1 ring-border">
            <button onClick={() => toggleEx(idx)} aria-label="Mark exercise done" data-done-ex
              className={cn('absolute left-3 top-3 z-10 grid h-12 w-12 place-items-center rounded-full ring-2 transition', e.done ? 'bg-[var(--fuel)] text-black ring-transparent' : 'bg-background/70 text-muted-foreground ring-border backdrop-blur')}><Check size={24} strokeWidth={3} /></button>
            <button onClick={() => setVideo(e.id)} aria-label="Watch tutorial" data-eye
              className="absolute right-3 top-3 z-10 grid h-12 w-12 place-items-center rounded-full bg-background/70 text-foreground ring-1 ring-border backdrop-blur"><Eye size={22} /></button>
            <div className="flex justify-center"><motion.div animate={{ y: [0, -5, 0] }} transition={{ repeat: Infinity, duration: 3 }}><ExArt id={e.id} size={176} /></motion.div></div>
            <div className="mt-1 text-center">
              <div className="text-[25px] font-extrabold leading-tight tracking-tight">{e.name}</div>
              <div className="mt-1 flex justify-center gap-1.5"><Chip tone="train">{def.kind === 'cardio' ? `${def.min} min` : `${e.sets.length} × ${def.kind === 'time' ? `${def.sec}s` : `${def.reps}`}`}</Chip>{def.kind === 'weighted' && <Chip tone="gold">weight + reps</Chip>}{(savedRests[e.id] ?? def.rest) > 0 && <Chip tone={savedRests[e.id] != null ? 'train' : undefined}><Timer size={11} />rest {mmss(savedRests[e.id] ?? def.rest)}{savedRests[e.id] != null ? ' · yours' : ''}</Chip>}</div>
              <p className="mx-auto mt-2 max-w-sm text-[13px] leading-snug text-muted-foreground">{def.cue}</p>
            </div>
            <div className="mt-4 space-y-2">
              {e.sets.map((x, k) => <SetRow key={k} n={k + 1} kind={e.kind} x={x} holding={hold?.e === idx && hold.k === k ? Math.ceil((hold.until - now) / 1000) : null}
                onChange={(p) => setSet(idx, k, p)} onHold={() => setHold({ e: idx, k, until: Date.now() + (x.sec ?? def.sec ?? 30) * 1000 })} />)}
              <div className="flex gap-2">
                <button onClick={() => addSet(idx)} className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-2 text-[13px] font-semibold text-muted-foreground"><Plus size={15} /> Add a set</button>
                <button onClick={() => removeEx(idx)} data-remove-ex className="flex items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-[13px] font-semibold text-muted-foreground"><Trash2 size={14} /> Remove</button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {(() => { const n = s.exercises.findIndex((x, j) => j > idx && !x.done); const nx = n >= 0 ? s.exercises[n] : s.exercises.find((x, j) => j !== idx && !x.done); return nx ? (
          <button onClick={() => setCur(s.exercises.indexOf(nx))} className="mt-3 flex w-full items-center gap-3 rounded-[22px] bg-card p-3 text-left ring-1 ring-border">
            <ExArt id={nx.id} size={52} className="drop-shadow-none" /><div className="min-w-0 flex-1"><div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Next up</div><div className="truncate font-bold">{nx.name}</div></div><span className="text-[12px] text-muted-foreground">{nx.sets.length} sets</span>
          </button>) : <div className="mt-3 flex items-center gap-3 rounded-[22px] bg-[var(--fuel)]/12 p-3 text-[14px] font-semibold"><Fx name="medal" size={40} />Every move done. Add another or tap Finish.</div> })()}
        <button onClick={() => setLib(true)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-[22px] py-3 text-[14px] font-semibold text-[var(--train)] ring-1 ring-[var(--train)]/40"><Plus size={17} strokeWidth={3} />Add exercise</button>
        </>)}
      </div>

      {/* rest timer */}
      <AnimatePresence>
        {rest && restLeft > 0 && (
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} data-rest
            className="absolute inset-x-3 bottom-[calc(96px+env(safe-area-inset-bottom))] z-10 rounded-[24px] bg-card p-3 shadow-2xl ring-1 ring-border">
            <div className="flex items-center gap-3">
              <Ring v={restLeft / rest.total} label={mmss(restLeft)} />
              <div className="min-w-0 flex-1"><div className="text-[15px] font-bold">Rest</div><div className="truncate text-[12px] text-muted-foreground">{rest.exName}. Next set when the ring empties.</div></div>
              <button onClick={() => setRest(null)} aria-label="Skip rest" className="grid h-10 w-10 place-items-center rounded-full bg-secondary"><SkipForward size={17} /></button>
            </div>
            <div className="mt-2 flex gap-2">
              <button data-rest-minus onClick={() => nudgeRest(-15)} className="h-10 flex-1 rounded-full bg-secondary text-[13px] font-semibold">−15s</button>
              <button data-rest-plus onClick={() => nudgeRest(15)} className="h-10 flex-1 rounded-full bg-secondary text-[13px] font-semibold">+15s</button>
              <button data-rest-reset onClick={resetRest} className="h-10 flex-1 rounded-full bg-secondary text-[13px] font-semibold">Reset</button>
            </div>
            {rest.note && <motion.div key={rest.note} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 text-center text-[12px] font-medium text-muted-foreground" data-rest-saved>{rest.note}</motion.div>}
          </motion.div>
        )}
      </AnimatePresence>

      {/* locked action bar */}
      <div className="absolute inset-x-0 bottom-0 z-20 border-t border-border bg-background/90 px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl">
        <div className="mx-auto grid max-w-md grid-cols-[1fr_1fr_1.3fr] gap-2">
          <button onClick={() => setFood(true)} data-action="food" className="flex h-[64px] flex-col items-center justify-center gap-0.5 rounded-2xl bg-card text-[12px] font-semibold ring-1 ring-border active:scale-95"><Fx name="food" size={30} />Add food</button>
          <button onClick={() => fileRef.current?.click()} data-action="snap" disabled={snapBusy} className="flex h-[64px] flex-col items-center justify-center gap-0.5 rounded-2xl bg-card text-[12px] font-semibold ring-1 ring-border active:scale-95">{snapBusy ? <Loader2 className="animate-spin" size={26} /> : <Fx name="photo" size={30} />}Take a snap</button>
          <button onClick={() => setFinish(true)} data-action="finish" className="flex h-[64px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[var(--train)] to-[var(--fuel)] text-[17px] font-extrabold text-black shadow-[0_8px_24px_-8px_var(--train)] active:scale-95"><Check size={22} strokeWidth={3} />Finish</button>
        </div>
      </div>

      <VideoSheet ex={video ? exById(video, custom, s.exercises.find((x) => x.id === video)) ?? null : null} onClose={() => setVideo(null)} />
      <ExerciseLibrary open={lib} onClose={() => setLib(false)} onPick={addEx} picked={s.exercises.map((x) => x.id)} place={s.place} />
      <FoodSheet open={food} onClose={() => setFood(false)} date={s.date} session={s.id} onSaved={onFood} />
      <Sheet open={finish} onClose={() => setFinish(false)} title={<span className="flex items-center gap-2"><Fx name="medal" size={28} />Finish {s.title}</span>}>
        <div className="grid grid-cols-3 gap-2">
          {[['Time', hms(el)], ['Sets', `${stats!.setsDone}/${stats!.setsTotal}`], [stats!.volume ? 'Volume' : 'Reps', stats!.volume ? `${stats!.volume.toLocaleString()} kg` : String(stats!.reps)]].map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-secondary px-3 py-2.5"><div className="text-[11px] text-muted-foreground">{l}</div><div className="num text-[18px] font-bold">{v}</div></div>))}
        </div>
        <div className="mt-4 px-1 text-[13px] font-semibold">Proof for your coach</div>
        {s.proof.photos.length > 0 ? (
          <div className="mt-2 flex gap-2 overflow-x-auto">{s.proof.photos.map((p) => <Thumb key={p} id={p} view={{ name: s.title, at: s.date, items: s.proof.photos.map((id) => ({ id, name: s.title, at: s.date })) }} className="h-20 w-20 shrink-0 rounded-2xl" />)}<button onClick={() => fileRef.current?.click()} className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-secondary text-muted-foreground"><Camera size={22} /></button></div>
        ) : (
          <button onClick={() => fileRef.current?.click()} className="mt-2 flex w-full items-center gap-3 rounded-2xl bg-secondary/70 p-3 text-left"><Fx name="photo" size={40} /><div className="flex-1"><div className="font-semibold">Take a snap</div><div className="text-[12px] text-muted-foreground">{s.place === 'gym' ? 'The gym floor, a machine, the mirror. Anything that shows the gym.' : 'Where you trained, or your mat.'}</div></div></button>
        )}
        <div className="mt-3 flex items-center gap-1.5 px-1 text-[12.5px] font-medium text-muted-foreground"><PenLine size={14} />Or a quick justification (optional)</div>
        <Textarea className="mt-1.5 min-h-20" value={s.proof.text ?? ''} onChange={(ev) => save({ ...s, proof: { ...s.proof, text: ev.target.value } })} placeholder={s.place === 'gym' ? 'e.g. Phone stayed in the locker, trained at the club gym' : 'e.g. Did it in the living room before Maghrib'} />
        <div className="mt-3 flex items-start gap-2 rounded-2xl bg-secondary/60 px-3 py-2.5 text-[12px] text-muted-foreground"><Fx name="hourglass" size={20} />{s.place === 'gym' ? 'Your coach verifies gym sessions from the snap or note. Without either it’s saved as Not verified and won’t count for the gym streak.' : 'Your coach reviews it. Without a snap or note it’s still saved, marked Not verified.'}</div>
        <Button size="lg" variant="train" className="mt-4 w-full" onClick={() => done()} disabled={busy} data-finish-confirm>{busy ? <Loader2 className="animate-spin" size={18} /> : <Check size={18} />} Save session</Button>
        <button onClick={() => { if (confirm('Discard this session? Nothing will be saved.')) void done(true) }} className="mb-2 mt-2 w-full py-2 text-[13px] font-medium text-destructive">Discard session</button>
      </Sheet>
    </div>
  )
}

function Ring({ v, label }: { v: number; label: string }) {
  const r = 22, c = 2 * Math.PI * r
  return (
    <div className="relative grid h-14 w-14 place-items-center">
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90"><circle cx="28" cy="28" r={r} fill="none" stroke="var(--secondary)" strokeWidth="6" /><circle cx="28" cy="28" r={r} fill="none" stroke="var(--train)" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, v)))} style={{ transition: 'stroke-dashoffset 1s linear' }} /></svg>
      <span className="num relative text-[13px] font-bold">{label}</span>
    </div>
  )
}

function Num({ value, onChange, step = 1, unit, wide }: { value?: number; onChange: (v: number | undefined) => void; step?: number; unit: string; wide?: boolean }) {
  return (
    <div className={cn('flex h-12 items-center rounded-2xl bg-secondary', wide ? 'flex-1' : 'flex-1')}>
      <button onClick={() => onChange(Math.max(0, +((value ?? 0) - step).toFixed(2)))} className="grid h-12 w-10 place-items-center text-muted-foreground" aria-label={`less ${unit}`}><Minus size={16} /></button>
      <input inputMode="decimal" value={value ?? ''} onChange={(ev) => { const t = ev.target.value.replace(/[^\d.]/g, ''); onChange(t === '' ? undefined : +t) }} placeholder="–" className="num w-full min-w-0 bg-transparent text-center text-[18px] font-bold outline-none" />
      <span className="pr-1 text-[11px] text-muted-foreground">{unit}</span>
      <button onClick={() => onChange(+((value ?? 0) + step).toFixed(2))} className="grid h-12 w-10 place-items-center text-muted-foreground" aria-label={`more ${unit}`}><Plus size={16} /></button>
    </div>
  )
}

function SetRow({ n, kind, x, onChange, onHold, holding }: { n: number; kind: ExLog['kind']; x: SetLog; onChange: (p: Partial<SetLog>) => void; onHold: () => void; holding: number | null }) {
  return (
    <div className={cn('flex items-center gap-2 rounded-2xl p-1.5 ring-1 transition', x.done ? 'bg-[var(--fuel)]/10 ring-[var(--fuel)]/40' : 'bg-background/40 ring-border')} data-set={n}>
      <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold', x.done ? 'bg-[var(--fuel)] text-black' : 'bg-secondary text-muted-foreground')}>{n}</span>
      {kind === 'weighted' && <><Num value={x.kg} onChange={(v) => onChange({ kg: v })} step={2.5} unit="kg" /><Num value={x.reps} onChange={(v) => onChange({ reps: v })} unit="reps" /></>}
      {kind === 'reps' && <Num value={x.reps} onChange={(v) => onChange({ reps: v })} unit="reps" wide />}
      {kind === 'time' && <><Num value={x.sec} onChange={(v) => onChange({ sec: v })} step={5} unit="sec" wide />
        <button onClick={onHold} disabled={x.done || holding != null} className={cn('grid h-12 min-w-12 place-items-center rounded-2xl px-2 font-bold', holding != null ? 'bg-[var(--move)] text-white' : 'bg-secondary text-foreground')} aria-label="Start timer">{holding != null ? <span className="num text-[15px]">{holding}s</span> : <Play size={18} />}</button></>}
      {kind === 'cardio' && <><Num value={x.min} onChange={(v) => onChange({ min: v })} unit="min" /><Num value={x.km} onChange={(v) => onChange({ km: v })} step={0.1} unit="km" /></>}
      <button onClick={() => onChange({ done: !x.done })} aria-label={`Set ${n} done`} data-tick className={cn('grid h-12 w-12 shrink-0 place-items-center rounded-2xl transition active:scale-90', x.done ? 'bg-[var(--fuel)] text-black' : 'bg-secondary text-muted-foreground')}><Check size={22} strokeWidth={3} /></button>
    </div>
  )
}

