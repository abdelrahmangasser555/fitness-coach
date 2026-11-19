import { useState } from 'react'
// Train: training records only, grouped by day. Tap a session for its details (#/train?s=<id>) or a day (#/train?d=<date>).
import { ChevronLeft, ChevronRight, Dumbbell } from 'lucide-react'
import { motion } from 'framer-motion'
import { Card, Chip, SectionTitle, Button } from '@/components/ui'
import { Char } from '@/components/char'
import { Fx, type FxName } from '@/components/fx'
import { Thumb } from '@/components/sheets'
import { VBadge } from '@/components/badges'
import { ExArt, ShareButton, startSession, useCustomEx } from '@/components/training'
import { deleteTemplate } from '@/lib/workouts'
import { useKey } from '@/lib/hooks'
import { ExerciseLibrary } from '@/components/exercise-library'
import { store } from '@/lib/store'
import { useStoreVersion } from '@/lib/hooks'
import { go, getDay, useRoute, useToday } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { K, addDays, fmtDate, mealV, weekStart, type WorkoutLog, type GymCheckin } from '@/lib/model'
import { reviewV } from '@/lib/logic'
import { EXERCISES, TK, fmtSet, sessionStats, sessionV, templateToWorkout, workoutById, type TrainingSession, type WorkoutTemplate } from '@/lib/training'
import { cn } from '@/lib/utils'

type Rec = { kind: 'session'; s: TrainingSession } | { kind: 'legacy'; w: WorkoutLog; g?: GymCheckin }
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

function allSessions(): TrainingSession[] {
  return store.keysWithPrefix('session:').map((k) => store.get<TrainingSession>(k)!).filter((s) => s && s.endedAt)
}
function recordsFor(date: string, sessions: TrainingSession[]): Rec[] {
  const ss = sessions.filter((s) => s.date === date).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const day = getDay(date)
  const legacy = (day?.workouts ?? []).filter((w) => !w.note?.startsWith('session:')).map((w) => ({ kind: 'legacy' as const, w, g: (day?.gym ?? []).find((g) => w.note === `checkin:${g.id}`) }))
  return [...ss.map((s) => ({ kind: 'session' as const, s })), ...legacy]
}

export default function Train() {
  useStoreVersion()
  const t = useToday()
  const r = useRoute()
  const [lib, setLib] = useState(false)
  const sessions = allSessions()
  const tpls = (useKey<WorkoutTemplate[]>(TK.templates) ?? []).slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const custom = useCustomEx()
  const sid = r.q.get('s'); const dsel = r.q.get('d')
  if (sid) { const s = store.get<TrainingSession>(K.session(sid)); return s ? <SessionDetail s={s} /> : <Back label="Session not found" /> }
  if (dsel) return <DayDetail date={dsel} sessions={sessions} />

  const days = Array.from({ length: 90 }, (_, i) => addDays(t, -i)).map((d) => ({ d, recs: recordsFor(d, sessions) })).filter((x) => x.recs.length)
  const ws = weekStart(t)
  const week = sessions.filter((s) => s.date >= ws)
  const weekMin = week.reduce((a, s) => a + (s.minutes || 0), 0)
  const verified = week.filter((s) => sessionV(s) === 'verified').length
  return (
    <div>
      <div className="mt-3 flex items-end justify-between">
        <h1 className="text-[30px] font-bold tracking-tight">Train</h1>
        <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setLib(true)} data-open-library><Fx name="workout" size={20} />Library</Button><Button size="sm" variant="train" onClick={() => openSheet({ kind: 'train' })}><Fx name="train" size={20} />Start</Button></div>
      </div>
      <ExerciseLibrary open={lib} onClose={() => setLib(false)} />
      {tpls.length > 0 && <>
        <SectionTitle sub="Saved from Build your own, or shared with you">Your workouts</SectionTitle>
        <div className="space-y-2" data-templates>
          {tpls.map((t) => (
            <Card key={t.id} className="p-3" data-template-row={t.name}>
              <div className="flex items-center gap-3">
              <div className="flex -space-x-3">{t.items.slice(0, 3).map((x) => <span key={x.id} className="grid h-10 w-10 place-items-center rounded-full bg-secondary ring-2 ring-card"><ExArt id={x.id} size={32} className="drop-shadow-none" /></span>)}{!t.items.length && <Fx name="train" size={40} />}</div>
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{t.name}</div><div className="text-[12px] text-muted-foreground">{t.place === 'gym' ? 'Gym' : 'Inside'} · {t.items.length} exercise{t.items.length === 1 ? '' : 's'}{t.imported ? ' · shared with you' : ''}</div></div>
              <button aria-label={`Delete ${t.name}`} className="grid h-8 w-8 place-items-center text-[18px] text-muted-foreground" onClick={() => { if (confirm(`Delete “${t.name}”?`)) void deleteTemplate(t.id) }}>×</button>
              </div>
              <div className="mt-2.5 flex gap-2">
              <ShareButton t={t} label className="flex-1" />
              <Button size="sm" variant="train" className="flex-1" onClick={async () => { await startSession(templateToWorkout(t), t.id, custom); go('training') }} data-start-template={t.name}>Start</Button>
              </div>
            </Card>
          ))}
        </div>
      </>}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Card className="p-3"><div className="text-[11.5px] text-muted-foreground">This week</div><div className="num text-[24px] font-bold text-[var(--train)]">{week.length}<span className="text-[13px] text-muted-foreground"> sessions</span></div></Card>
        <Card className="p-3"><div className="text-[11.5px] text-muted-foreground">Minutes</div><div className="num text-[24px] font-bold">{weekMin}</div></Card>
        <Card className="p-3"><div className="text-[11.5px] text-muted-foreground">Verified</div><div className="num text-[24px] font-bold text-[var(--fuel)]">{verified}<span className="text-[13px] text-muted-foreground">/{week.length}</span></div></Card>
      </div>
      {!days.length && (
        <Card className="mt-4 flex flex-col items-center py-8 text-center">
          <Char name="lift" size={120} />
          <div className="mt-2 text-[17px] font-bold">No training records yet</div>
          <div className="mt-1 max-w-xs text-[13px] text-muted-foreground">Start a session inside or at the gym. Every session lands here, day by day.</div>
          <Button className="mt-4" variant="train" onClick={() => openSheet({ kind: 'train' })}>Start training</Button>
        </Card>
      )}
      {days.map(({ d, recs }) => (
        <div key={d} data-day={d}>
          <SectionTitle action={<button onClick={() => go(`train?d=${d}`)} className="flex items-center text-[12.5px] font-medium text-[var(--train)]">Day <ChevronRight size={14} /></button>}>
            {d === t ? 'Today' : d === addDays(t, -1) ? 'Yesterday' : fmtDate(d, { weekday: 'long', day: 'numeric', month: 'short' })}
          </SectionTitle>
          <div className="space-y-2">{recs.map((x) => <RecCard key={x.kind === 'session' ? x.s.id : x.w.id} r={x} />)}</div>
        </div>
      ))}
    </div>
  )
}

function RecCard({ r }: { r: Rec }) {
  if (r.kind === 'legacy') {
    const v = r.g ? reviewV(r.g) : 'rejected'
    return (
      <Card className="flex items-center gap-3 p-3.5">
        <Fx name={r.w.kind === 'gym' ? 'atgym' : 'workout'} size={46} />
        <div className="min-w-0 flex-1"><div className="truncate font-semibold">{r.w.title}</div><div className="text-[12px] text-muted-foreground">{time(r.w.time)} · {r.w.minutes} min · logged before training mode</div></div>
        <VBadge state={v} compact />
      </Card>
    )
  }
  const s = r.s; const w = workoutById(s.workout); const st = sessionStats(s)
  return (
    <motion.div whileTap={{ scale: 0.985 }}>
      <Card onClick={() => go(`train?s=${s.id}`)} className="p-3.5">
        <div className="flex items-center gap-3" data-session={s.id}>
          <Fx name={(w?.icon ?? 'train') as FxName} size={52} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><span className="truncate text-[16px] font-bold">{s.title}</span></div>
            <div className="mt-0.5 text-[12px] text-muted-foreground">{time(s.startedAt)} · {s.minutes} min · {st.setsDone} sets{st.volume ? ` · ${st.volume.toLocaleString()} kg` : ''}</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><Chip tone={s.place === 'gym' ? 'train' : 'fuel'}>{s.place === 'gym' ? 'At the gym' : 'Inside'}</Chip><VBadge state={sessionV(s)} compact />{s.proof.photos.length > 0 && <Chip>📸 {s.proof.photos.length}</Chip>}{(s.foods?.length ?? 0) > 0 && <Chip>🍽 {s.foods!.length}</Chip>}</div>
          </div>
          <ChevronRight className="text-muted-foreground" size={18} />
        </div>
      </Card>
    </motion.div>
  )
}

function Back({ label, to = 'train' }: { label: string; to?: string }) {
  return <button onClick={() => go(to)} className="mt-2 flex items-center gap-1 text-[14px] font-medium text-[var(--train)]"><ChevronLeft size={18} />{label}</button>
}

function DayDetail({ date, sessions }: { date: string; sessions: TrainingSession[] }) {
  const recs = recordsFor(date, sessions)
  return (
    <div>
      <Back label="Records" />
      <h1 className="mt-2 text-[26px] font-bold tracking-tight">{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
      {!recs.length && <Card className="mt-3 text-center text-[13px] text-muted-foreground">No training on this day.</Card>}
      {recs.map((x) => x.kind === 'session' ? <div key={x.s.id} className="mt-4"><SessionBody s={x.s} /></div> : <div key={x.w.id} className="mt-3"><RecCard r={x} /></div>)}
    </div>
  )
}

function SessionDetail({ s }: { s: TrainingSession }) {
  return (<div><Back label="Records" /><div className="mt-2"><SessionBody s={s} /></div></div>)
}

function SessionBody({ s }: { s: TrainingSession }) {
  const w = workoutById(s.workout); const st = sessionStats(s); const v = sessionV(s)
  const meals = (getDay(s.date)?.meals ?? []).filter((m) => m.session === s.id || s.foods?.includes(m.id))
  return (
    <div data-detail={s.id}>
      <Card className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-25 blur-2xl" style={{ background: s.place === 'gym' ? 'var(--train)' : 'var(--fuel)' }} />
        <div className="relative flex items-center gap-3">
          <Fx name={(w?.icon ?? 'train') as FxName} size={64} />
          <div className="min-w-0 flex-1">
            <div className="text-[22px] font-extrabold leading-tight">{s.title}</div>
            <div className="text-[12.5px] text-muted-foreground">{fmtDate(s.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {time(s.startedAt)}{s.endedAt ? `–${time(s.endedAt)}` : ''}</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5"><Chip tone={s.place === 'gym' ? 'train' : 'fuel'}>{s.place === 'gym' ? 'At the gym' : 'Inside'}</Chip><VBadge state={v} /></div>
          </div>
        </div>
        <div className="relative mt-3 grid grid-cols-4 gap-1.5 text-center">
          {[['Min', s.minutes ?? '–'], ['Moves', `${st.exDone}/${st.exTotal}`], ['Sets', st.setsDone], [st.volume ? 'kg' : 'kcal', st.volume ? st.volume.toLocaleString() : `~${s.kcal ?? 0}`]].map(([l, x]) => (
            <div key={String(l)} className="rounded-2xl bg-secondary/70 py-2"><div className="num text-[17px] font-bold">{x}</div><div className="text-[10.5px] text-muted-foreground">{l}</div></div>))}
        </div>
        {(s.reviewNote || v === 'rejected') && <div className={cn('relative mt-3 rounded-2xl px-3 py-2 text-[12.5px]', v === 'rejected' ? 'bg-destructive/10 text-destructive' : 'bg-secondary text-muted-foreground')}>{s.reviewNote ? `Coach: ${s.reviewNote}` : 'No snap or note was added, so this session is Not verified.'}</div>}
      </Card>

      <SectionTitle sub={v === 'verified' ? 'Verified by your coach' : v === 'pending' ? 'Waiting for your coach' : 'Not verified'}>Proof</SectionTitle>
      <Card>
        {s.proof.photos.length ? <div className="flex gap-2 overflow-x-auto">{s.proof.photos.map((p) => <Thumb key={p} id={p} view={{ name: s.title, at: s.date, items: s.proof.photos.map((id) => ({ id, name: s.title, at: s.date })) }} className="h-24 w-24 shrink-0 rounded-2xl" />)}</div> : <div className="text-[13px] text-muted-foreground">No snaps.</div>}
        {s.proof.text?.trim() && <div className="mt-3 rounded-2xl bg-secondary/70 px-3 py-2 text-[13.5px]">“{s.proof.text.trim()}”</div>}
      </Card>

      <SectionTitle sub={`${st.setsDone} of ${st.setsTotal} sets ticked`}>Exercises</SectionTitle>
      <Card className="divide-y divide-border p-0">
        {s.exercises.map((e, i) => (
          <div key={e.id + i} className="flex gap-3 px-3.5 py-3">
            <ExArt id={e.id} size={56} className="drop-shadow-none" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><span className={cn('font-semibold', !e.done && 'text-muted-foreground')}>{e.name}</span>{e.done && <span className="text-[12px] font-bold text-[var(--fuel)]">✓</span>}</div>
              <div className="mt-1 flex flex-wrap gap-1">{e.sets.map((x, k) => <span key={k} className={cn('num rounded-lg px-1.5 py-0.5 text-[11.5px] font-semibold', x.done ? 'bg-[var(--fuel)]/14 text-foreground' : 'bg-secondary text-muted-foreground line-through')}>{fmtSet(e.kind, x)}</span>)}</div>
              {e.note && <div className="mt-1 text-[12px] text-muted-foreground">{e.note}</div>}
              {!EXERCISES[e.id] && <div className="text-[11px] text-muted-foreground">custom</div>}
            </div>
          </div>
        ))}
      </Card>

      {meals.length > 0 && (<>
        <SectionTitle sub="Logged during this session">Food</SectionTitle>
        <Card className="divide-y divide-border p-0">
          {meals.map((m) => (
            <div key={m.id} className="flex items-center gap-3 px-3.5 py-3">
              {m.photo ? <Thumb id={m.photo} view={{ name: m.title, at: m.time }} className="h-12 w-12 shrink-0 rounded-xl" /> : <Fx name="food" size={44} />}
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{m.title}</div><div className="text-[12px] text-muted-foreground">{time(m.time)}{m.kcal ? ` · ${m.kcal} kcal` : ''}</div></div>
              <VBadge state={mealV(m)} compact />
            </div>
          ))}
        </Card>
      </>)}
      {s.note && <Card className="mt-3 text-[13px]"><Dumbbell size={14} className="mr-1 inline" />{s.note}</Card>}
    </div>
  )
}
