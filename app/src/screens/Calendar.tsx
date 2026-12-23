import { useEffect, useState } from 'react'
// Detailed calendar (More → Detailed calendar, #/calendar?d=YYYY-MM-DD): month grid with per-day markers,
// and a full timeline for the chosen day (where you were, snaps, food, training, weight, coach notes).
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react'
import { Card, Chip, SectionTitle } from '@/components/ui'
import { Fx, type FxName } from '@/components/fx'
import { Thumb } from '@/components/sheets'
import { VBadge } from '@/components/badges'
import { store } from '@/lib/store'
import { useStoreVersion } from '@/lib/hooks'
import { go, getDay, money, useRoute, useToday } from '@/lib/app'
import { locOn } from '@/lib/live'
import { K, addDays, dow, fmtDate, mealV, type BlobMeta, type BodyDay, type BodyScan, type CoachNote, type DayPlan, type Expense, type LocDay } from '@/lib/model'
import { reviewV, snapDayState } from '@/lib/logic'
import { sessionStats, sessionV, type TrainingSession } from '@/lib/training'
import { cn } from '@/lib/utils'

const hm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const LOC: Record<string, { t: string; fx: FxName; c: string }> = { home: { t: 'Home', fx: 'home', c: 'var(--fuel)' }, office: { t: 'Office', fx: 'office', c: 'var(--train)' }, out: { t: 'Out', fx: 'out', c: 'var(--gold)' } }
const WD = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'] // Egyptian week

function sessionsOn(d: string) { return store.keysWithPrefix('session:').map((k) => store.get<TrainingSession>(k)!).filter((s) => s && s.date === d) }
function dayInfo(d: string) {
  const day = getDay(d); const body = store.get<BodyDay>(K.body(d)); const loc = store.get<LocDay>(K.loc(d))
  const ss = sessionsOn(d)
  const trained = ss.length > 0 || (day?.workouts ?? []).length > 0 || (day?.gym ?? []).length > 0
  const ev = loc?.events ?? []; const main = ev.length ? ev.reduce((a, e) => ({ ...a, [e.state]: (a[e.state] || 0) + 1 }), {} as Record<string, number>) : null
  const where = !locOn() ? undefined : main ? Object.entries(main).sort((a, b) => b[1] - a[1])[0][0] : day?.location
  return { meals: (day?.meals ?? []).length, snap: !!body?.photos?.length, trained, where, weight: body?.weightKg }
}

type Item = { at: string; key: string; node: React.ReactNode }

export default function Calendar() {
  useStoreVersion()
  const t = useToday(); const r = useRoute()
  const sel = r.q.get('d') || t
  const [month, setMonth] = useState(sel.slice(0, 7))
  useEffect(() => { void store.loadDate(sel) }, [sel])
  useEffect(() => {
    const firstOfMonth = `${month}-01`
    if (firstOfMonth < store.historyWindowStart) {
      void store.loadOlderHistory(store.historyWindowStart, 35)
    }
  }, [month])
  const pick = (d: string) => { history.replaceState(null, '', `#/calendar?d=${d}`); window.dispatchEvent(new HashChangeEvent('hashchange')) }
  const first = `${month}-01`; const lead = (dow(first) + 1) % 7
  const nDays = new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: nDays }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  const shift = (n: number) => { const d = new Date(first + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); setMonth(d.toISOString().slice(0, 7)) }
  return (
    <div data-calendar>
      <div className="mt-2 flex items-center gap-2">
        <button aria-label="Back" onClick={() => go('more')} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><ArrowLeft size={18} /></button>
        <Fx name="calendar" size={40} /><h1 className="text-[26px] font-bold tracking-tight">Detailed calendar</h1>
      </div>
      <Card className="mt-4">
        <div className="flex items-center justify-between">
          <button aria-label="Previous month" onClick={() => shift(-1)} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><ChevronLeft size={18} /></button>
          <div className="font-semibold">{fmtDate(first, { month: 'long', year: 'numeric' })}</div>
          <button aria-label="Next month" onClick={() => shift(1)} disabled={month >= t.slice(0, 7)} className="grid h-9 w-9 place-items-center rounded-full bg-secondary disabled:opacity-30"><ChevronRight size={18} /></button>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground">{WD.map((w) => <div key={w}>{w}</div>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={'x' + i} />
            const info = d <= t ? dayInfo(d) : null; const L = info?.where ? LOC[info.where] : null
            return (
              <button key={d} data-cal-day={d} disabled={d > t} onClick={() => pick(d)}
                className={cn('relative flex aspect-square flex-col items-center justify-center rounded-2xl text-[14px] font-semibold transition-colors disabled:opacity-25', d === sel ? 'bg-foreground text-background' : 'bg-secondary/60 hover:bg-secondary', d === t && d !== sel && 'ring-2 ring-[var(--train)]')}>
                {L && <span className="absolute left-1 top-1 h-1.5 w-1.5 rounded-full" style={{ background: L.c }} />}
                <span className="num">{+d.slice(8)}</span>
                {info && <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {info.trained && <i className="h-1.5 w-1.5 rounded-full bg-[var(--train)]" />}
                  {info.meals > 0 && <i className="h-1.5 w-1.5 rounded-full bg-[var(--fuel)]" />}
                  {info.snap && <i className="h-1.5 w-1.5 rounded-full bg-[var(--gold)]" />}
                </span>}
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[var(--train)]" />Training</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[var(--fuel)]" />Food</span>
          <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[var(--gold)]" />Snap</span>
          <span>· corner dot: where you mostly were</span>
        </div>
      </Card>
      <DayTimeline date={sel} today={t} />
    </div>
  )
}

function DayTimeline({ date, today }: { date: string; today: string }) {
  const day = getDay(date); const body = store.get<BodyDay>(K.body(date)); const loc = store.get<LocDay>(K.loc(date))
  const plan = store.get<DayPlan>(K.plan(date)); const notes = (store.get<CoachNote[]>(K.notes) ?? []).filter((n) => n.date === date)
  const scans = (store.get<BodyScan[]>(K.scans) ?? []).filter((s) => s.date === date)
  const exps = (store.get<Expense[]>(K.exp(date.slice(0, 7))) ?? []).filter((e) => e.date === date)
  const ss = sessionsOn(date)
  const meals = day?.meals ?? []
  const kcal = meals.reduce((a, m) => a + (m.kcal || 0), 0), protein = meals.reduce((a, m) => a + (m.protein || 0), 0)
  const spend = meals.reduce((a, m) => a + (m.cost || 0), 0) + exps.reduce((a, e) => a + e.amount, 0)
  const items: Item[] = []
  const ev = locOn() ? [...(loc?.events ?? [])].sort((a, b) => a.at.localeCompare(b.at)) : []
  ev.forEach((e, i) => { const L = LOC[e.state]; const next = ev[i + 1]
    items.push({ at: e.at, key: 'l' + i, node: <Row fx={L.fx} time={hm(e.at)} tone={L.c} title={<>{e.state === 'out' ? 'Went out' : `At ${L.t.toLowerCase()}`}{e.auto && <Chip className="ml-2">auto</Chip>}</>} sub={next ? `until ${hm(next.at)}` : date === today ? 'still here' : 'last update of the day'} /> }) })
  if (locOn() && !ev.length && day?.location) items.push({ at: date + 'T00:00:00Z', key: 'l0', node: <Row fx={LOC[day.location].fx} time="—" tone={LOC[day.location].c} title={`${LOC[day.location].t} day`} sub="No timeline recorded" /> })
  for (const m of meals) items.push({ at: m.time, key: 'm' + m.id, node: (
    <Row fx="food" time={hm(m.time)} tone="var(--fuel)" title={<span className="flex items-center gap-2">{m.title || 'Meal'}<VBadge state={mealV(m)} compact /></span>}
      sub={[m.kcal ? `${Math.round(m.kcal)} kcal` : m.status === 'pending' ? 'Coach is counting…' : null, m.protein ? `${Math.round(m.protein)} g protein` : null, m.source, m.cost ? money(m.cost) : null].filter(Boolean).join(' · ')}
      img={m.photo} extra={m.coachNote ? <div className="mt-1 text-[12.5px] text-muted-foreground">“{m.coachNote}”</div> : m.photoRemoved ? <div className="mt-1 text-[12px] text-muted-foreground">Photo removed by your coach</div> : null} data-tl="meal" />) })
  for (const s of ss) { const st = sessionStats(s)
    items.push({ at: s.startedAt, key: 's' + s.id, node: (
      <button className="w-full text-left" onClick={() => go(`train?s=${s.id}`)}>
        <Row fx={s.place === 'gym' ? 'atgym' : 'inside'} time={hm(s.startedAt)} tone="var(--train)" title={<span className="flex items-center gap-2">{s.title}{s.endedAt ? <VBadge state={sessionV(s)} compact /> : <Chip tone="train" blink>live</Chip>}</span>}
          sub={[s.endedAt ? `until ${hm(s.endedAt)}` : null, s.minutes ? `${s.minutes} min` : null, `${st.setsDone}/${st.setsTotal} sets`, s.kcal ? `~${s.kcal} kcal` : null].filter(Boolean).join(' · ')}
          photos={s.proof?.photos} extra={s.proof?.text ? <div className="mt-1 text-[12.5px] text-muted-foreground">“{s.proof.text}”</div> : null} data-tl="session" />
      </button>) }) }
  for (const w of (day?.workouts ?? []).filter((w) => !w.note?.startsWith('session:'))) items.push({ at: w.time, key: 'w' + w.id, node: <Row fx="workout" time={hm(w.time)} tone="var(--train)" title={w.title} sub={`${w.minutes} min${w.kcal ? ` · ~${w.kcal} kcal` : ''}`} /> })
  for (const g of (day?.gym ?? []).filter((g) => !g.session)) items.push({ at: g.at, key: 'g' + g.id, node: <Row fx="gymcam" time={hm(g.at)} tone="var(--train)" title={<span className="flex items-center gap-2">Gym check-in<VBadge state={reviewV(g)} compact /></span>} img={g.photo} /> })
  if (body?.photos?.length) { const metas = body.photos.map((id) => store.get<BlobMeta>(K.blob(id))); const at = metas.map((m) => m?.createdAt).filter(Boolean).sort()[0] || date + 'T08:00:00Z'
    const st = snapDayState(body)
    items.push({ at, key: 'snap', node: <Row fx="photo" time={hm(at)} tone="var(--gold)" title={<span className="flex items-center gap-2">Daily snap{st !== 'none' && <VBadge state={st} compact />}</span>} sub={[`${body.photos.length} photo${body.photos.length > 1 ? 's' : ''}`, metas.map((m) => m?.pose).filter(Boolean).join(', ')].filter(Boolean).join(' · ')} photos={body.photos} data-tl="snap" /> }) }
  for (const s of scans) items.push({ at: date + 'T09:00:00Z', key: 'sc' + s.id, node: <Row fx="bodyscan" time="—" tone="var(--violet)" title="Body scan" sub={[s.weightKg && `${s.weightKg} kg`, s.bodyFatPct && `${s.bodyFatPct}% fat`, s.muscleKg && `${s.muscleKg} kg muscle`].filter(Boolean).join(' · ')} img={s.photo} /> })
  items.sort((a, b) => a.at.localeCompare(b.at))
  const empty = !items.length && !notes.length && !body?.weightKg
  return (
    <div data-day-timeline={date}>
      <SectionTitle sub={date === today ? 'Today so far' : undefined}>{fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</SectionTitle>
      <div className="grid grid-cols-4 gap-2">
        <Mini label="Eaten" value={kcal ? `${Math.round(kcal)}` : '—'} unit={kcal ? 'kcal' : ''} />
        <Mini label="Protein" value={protein ? `${Math.round(protein)}` : '—'} unit={protein ? 'g' : ''} />
        <Mini label="Weight" value={body?.weightKg ? `${body.weightKg}` : '—'} unit={body?.weightKg ? 'kg' : ''} />
        <Mini label="Spent" value={spend ? `${Math.round(spend)}` : '—'} unit={spend ? 'EGP' : ''} />
      </div>
      {empty ? <Card className="mt-2 text-center text-[13.5px] text-muted-foreground">Nothing logged on this day.</Card> : (
        <Card className="mt-2">
          <div className="relative space-y-3 before:absolute before:bottom-2 before:left-[21px] before:top-2 before:w-px before:bg-border">
            {items.map((x) => <div key={x.key} className="relative">{x.node}</div>)}
            {!items.length && <div className="text-[13px] text-muted-foreground">No timeline entries.</div>}
          </div>
        </Card>
      )}
      {exps.length > 0 && <Card className="mt-2"><div className="text-[12px] font-medium text-muted-foreground">Expenses</div>{exps.map((e) => <div key={e.id} className="mt-1 flex justify-between text-[14px]"><span className="capitalize">{e.note || e.cat}</span><span className="num">{money(e.amount)}</span></div>)}</Card>}
      {plan && <Card className="mt-2"><div className="flex items-center gap-2 text-[12px] font-medium text-muted-foreground"><Fx name="today" size={20} />Plan for the day{plan.by === 'coach' ? ' · from your coach' : ''}</div>
        {plan.meals.map((m, i) => <div key={i} className="mt-1 text-[13.5px]"><b className="capitalize">{m.slot}</b> · {m.title}{m.kcal ? <span className="text-muted-foreground"> · {m.kcal} kcal</span> : null}</div>)}
        {plan.workout && <div className="mt-1 text-[13.5px]"><b>Training</b> · {plan.workout.title}</div>}
        {plan.note && <div className="mt-1 text-[12.5px] text-muted-foreground">{plan.note}</div>}</Card>}
      {notes.map((n) => <Card key={n.id} className="mt-2" data-tl="note"><div className="flex items-center gap-2"><Fx name="app" size={22} /><Chip tone={n.kind === 'win' ? 'fuel' : n.kind === 'warn' ? 'gold' : n.kind === 'plan' ? 'train' : 'violet'}>{n.kind ?? 'tip'}</Chip><span className="font-semibold">{n.title}</span></div><div className="mt-1 whitespace-pre-line text-[13.5px] text-muted-foreground">{n.body}</div></Card>)}
      <div className="mt-3 flex justify-between text-[13px]">
        <button className="font-semibold text-muted-foreground" onClick={() => { history.replaceState(null, '', `#/calendar?d=${addDays(date, -1)}`); window.dispatchEvent(new HashChangeEvent('hashchange')) }}>← {fmtDate(addDays(date, -1), { weekday: 'short', day: 'numeric' })}</button>
        {date < today && <button className="font-semibold text-muted-foreground" onClick={() => { history.replaceState(null, '', `#/calendar?d=${addDays(date, 1)}`); window.dispatchEvent(new HashChangeEvent('hashchange')) }}>{fmtDate(addDays(date, 1), { weekday: 'short', day: 'numeric' })} →</button>}
      </div>
    </div>
  )
}

function Mini({ label, value, unit }: { label: string; value: string; unit: string }) {
  return <Card className="p-2.5"><div className="text-[11px] text-muted-foreground">{label}</div><div className="num text-[18px] font-bold leading-tight">{value}<span className="ml-0.5 text-[11px] font-medium text-muted-foreground">{unit}</span></div></Card>
}

function Row({ fx, time, title, sub, tone, img, photos, extra, ...rest }: { fx: FxName; time: string; title: React.ReactNode; sub?: string; tone: string; img?: string; photos?: string[]; extra?: React.ReactNode; 'data-tl'?: string }) {
  const pics = photos?.length ? photos : img ? [img] : []
  return (
    <div className="flex gap-3" {...rest}>
      <div className="relative z-[1] grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-popover" style={{ boxShadow: `inset 0 0 0 1.5px ${tone}` }}><Fx name={fx} size={30} /></div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2"><span className="num text-[12px] font-semibold" style={{ color: tone }}>{time}</span><span className="min-w-0 truncate font-semibold">{title}</span></div>
        {sub && <div className="text-[12.5px] text-muted-foreground">{sub}</div>}
        {extra}
        {pics.length > 0 && <div className="mt-1.5 flex gap-1.5 overflow-x-auto">{pics.map((p) => <Thumb key={p} id={p} view={{ name: typeof title === 'string' ? title : undefined, items: pics.map((id) => ({ id, name: typeof title === 'string' ? title : undefined })) }} className="h-16 w-16 shrink-0 rounded-xl" />)}</div>}
      </div>
    </div>
  )
}
