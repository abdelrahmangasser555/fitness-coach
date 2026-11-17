import { ChevronRight, Clock, Flame } from 'lucide-react'
import { Card, Chip, SectionTitle } from '@/components/ui'
import { Char } from '@/components/char'
import { Fx } from '@/components/fx'
import { MinutesBars } from '@/components/charts'
import { useStoreVersion } from '@/lib/hooks'
import { getDay, getPlan, useDay, useProfile, useToday } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { DOW, GYM, QUICK, REST, addDays, dow, fmtDate, gymDays, gymWindow, sessionFor, weekStart, type Session } from '@/lib/model'
import { cn } from '@/lib/utils'

export default function Train() {
  useStoreVersion()
  const p = useProfile()!
  const t = useToday()
  const day = useDay(t)
  const ws = weekStart(t)
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i))
  const gd = gymDays(p)
  const { main, alt } = sessionFor(p, t, day?.location)
  const coach = getPlan(t)?.workout
  const hist = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13)).map((d) => ({ d, w: getDay(d)?.workouts ?? [] }))
  const chart = hist.map(({ d, w }) => ({ day: fmtDate(d, { day: 'numeric' }), minutes: w.reduce((a, x) => a + x.minutes, 0) }))
  const gymThisWeek = week.filter((d) => (getDay(d)?.workouts ?? []).some((w) => w.kind === 'gym')).length
  const totalMin = week.reduce((a, d) => a + (getDay(d)?.workouts ?? []).reduce((s, w) => s + w.minutes, 0), 0)
  const log = hist.flatMap(({ d, w }) => w.map((x) => ({ ...x, d }))).reverse().slice(0, 8)
  const coachSession: Session | null = coach && coach.kind !== 'rest' ? { id: 'coach', kind: coach.kind === 'walk' ? 'rest' : coach.kind, title: coach.title, subtitle: coach.note ?? 'Planned by your coach', minutes: coach.minutes, kcal: coach.minutes * 7, blocks: coach.blocks } : null
  const today = coachSession ?? main

  return (
    <div>
      <h1 className="mt-3 text-[30px] font-bold tracking-tight">Train</h1>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Card className="p-3"><div className="text-[11.5px] text-muted-foreground">Gym this week</div><div className="num text-[24px] font-bold text-[var(--train)]">{gymThisWeek}<span className="text-[13px] text-muted-foreground">/{p.gymDaysPerWeek ?? 3}</span></div></Card>
        <Card className="p-3"><div className="text-[11.5px] text-muted-foreground">Minutes</div><div className="num text-[24px] font-bold">{totalMin}</div></Card>
        <Card className="p-3"><div className="text-[11.5px] text-muted-foreground">Gym time</div><div className="num text-[14px] font-bold leading-[28px]">{gymWindow(p)}</div></Card>
      </div>

      <SectionTitle sub="Gym days fall on home days. Office days get a 20-min session.">Your week</SectionTitle>
      <div className="grid grid-cols-7 gap-1.5">
        {week.map((d) => { const isG = gd.includes(dow(d)); const done = (getDay(d)?.workouts?.length ?? 0) > 0; const isT = d === t; const kind = p.weekPattern?.[dow(d)]; return (
          <div key={d} className={cn('flex flex-col items-center gap-1 rounded-2xl py-2.5 ring-1', isT ? 'bg-primary text-primary-foreground ring-transparent' : 'bg-card ring-border')}>
            <span className="text-[10.5px] font-semibold uppercase opacity-70">{DOW[dow(d)]}</span>
            <div className={cn('grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold', done ? 'bg-[var(--train)] text-black' : isG ? 'ring-2 ring-[var(--train)]' : 'ring-1 ring-border')}>{done ? '✓' : isG ? 'G' : kind === 'off' ? '·' : '20'}</div>
            <span className="text-[9.5px] capitalize opacity-70">{kind}</span>
          </div>) })}
      </div>

      <SectionTitle sub={coachSession ? 'Planned by your coach' : 'Based on where you are today'}>Today</SectionTitle>
      <SessionCard s={today} big />
      {!coachSession && <div className="mt-2"><SessionCard s={alt} /></div>}

      <SectionTitle sub="17 years of gymnastics: we’re rebuilding, not starting">Gym library</SectionTitle>
      <div className="grid gap-2 md:grid-cols-2">{GYM.map((s) => <SessionCard key={s.id} s={s} />)}</div>
      <SectionTitle sub="No gym? 20 minutes wherever you are">Quick sessions</SectionTitle>
      <div className="grid gap-2 md:grid-cols-2">{[QUICK.home, QUICK.office, REST].map((s) => <SessionCard key={s.id} s={s} />)}</div>

      <SectionTitle sub="Last 14 days">Training minutes</SectionTitle>
      <Card className="px-2 pb-2"><MinutesBars data={chart} /></Card>
      {log.length > 0 && (<>
        <SectionTitle>History</SectionTitle>
        <Card className="divide-y divide-border p-0">
          {log.map((w) => (
            <div key={w.id} className="flex items-center gap-3 px-4 py-3">
              <Fx name="workout" size={36} />
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{w.title}</div><div className="text-[12px] text-muted-foreground">{fmtDate(w.d, { weekday: 'short', day: 'numeric', month: 'short' })} · {w.minutes} min{w.kcal ? ` · ~${w.kcal} kcal` : ''}</div></div>
              <Chip tone="train" className="capitalize">{w.kind}</Chip>
            </div>
          ))}
        </Card>
      </>)}
    </div>
  )
}

function SessionCard({ s, big }: { s: Session; big?: boolean }) {
  return (
    <Card onClick={() => openSheet({ kind: 'workout', session: s })} className={cn('relative overflow-hidden', big && 'p-5')}>
      {big && <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full opacity-25 blur-2xl" style={{ background: 'var(--train)' }} />}
      <div className="relative flex items-center gap-3">
        {big ? <Char name={s.kind === 'gym' ? 'lift' : 'office'} size={96} /> : <Fx name="workout" size={44} />}
        <div className="min-w-0 flex-1">
          <div className={cn('font-bold leading-tight', big ? 'text-[20px]' : 'text-[15.5px]')}>{s.title}</div>
          <div className="text-[12.5px] text-muted-foreground">{s.subtitle}</div>
          <div className="mt-1.5 flex gap-1.5"><Chip tone="train"><Clock size={11} />{s.minutes} min</Chip><Chip tone="move"><Flame size={11} />~{s.kcal}</Chip>{big && <Chip>{s.blocks.length} moves</Chip>}</div>
        </div>
        <ChevronRight className="text-muted-foreground" />
      </div>
    </Card>
  )
}
