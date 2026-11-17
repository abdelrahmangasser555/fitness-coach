// Streak details: gym month calendar (Duolingo-style), snap calendar, food weeks and badges.
import { ArrowLeft } from 'lucide-react'
import { motion } from 'framer-motion'
import { Card, SectionTitle } from '@/components/ui'
import { Fx } from '@/components/fx'
import { MonthCalendar, Legend, StreakPanel } from '@/components/streaks'
import { go, useProfile, useToday } from '@/lib/app'
import { useStreaks } from '@/lib/live'
import { MILESTONES, GYM_GAP } from '@/lib/logic'
import { fmtDate } from '@/lib/model'
import { cn } from '@/lib/utils'

export default function Streaks() {
  const p = useProfile()!
  const t = useToday()
  const s = useStreaks(p)
  const badges = [
    ...MILESTONES.gym.slice(0, 6).map((n) => ({ k: `g${n}`, fx: 'flame' as const, t: `${n}-day gym`, on: s.gym.best >= n })),
    ...MILESTONES.snap.slice(0, 4).map((n) => ({ k: `s${n}`, fx: 'photo' as const, t: `${n} snaps`, on: s.snap.best >= n })),
    ...MILESTONES.food.slice(0, 4).map((n) => ({ k: `f${n}`, fx: 'medal' as const, t: `${n} wk on target`, on: s.food.best >= n })),
  ]
  return (
    <div className="pt-2">
      <div className="flex items-center gap-2"><button onClick={() => go('today')} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><ArrowLeft size={18} /></button><Fx name="calendar" size={34} /><h1 className="text-[24px] font-bold tracking-tight">Streaks</h1></div>
      <StreakPanel s={s} />
      <SectionTitle sub={`Never ${GYM_GAP} days in a row without a verified session. Best: ${s.gym.best} days`}>Gym calendar</SectionTitle>
      <MonthCalendar cal={s.gym.cal} title="Gym sessions" today={t} />
      <Legend />
      <SectionTitle sub={`A verified photo every day. Best: ${s.snap.best} days`}>Daily snaps</SectionTitle>
      <MonthCalendar cal={s.snap.cal} title="Snaps" today={t} />
      <SectionTitle sub="A week passes when its logged days average within 5% of your calorie target">Food weeks</SectionTitle>
      <Card className="space-y-2">
        {s.food.history.slice().reverse().map((w) => (
          <div key={w.start} className="flex items-center gap-3">
            <Fx name={w.status === 'ok' ? 'medal' : w.status === 'pending' || w.status === 'current' ? 'hourglass' : w.status === 'over' ? 'flame' : 'freeze'} size={30} style={w.status === 'over' ? { filter: 'grayscale(1) opacity(.5)' } : undefined} />
            <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold">Week of {fmtDate(w.start)}</div><div className="text-[12px] text-muted-foreground">{w.logged} day{w.logged === 1 ? '' : 's'} logged{w.logged ? ` · ${Math.round(w.ratio * 100)}% of target` : ''}</div></div>
            <span className={cn('rounded-full px-2.5 py-1 text-[11.5px] font-semibold', w.status === 'ok' ? 'bg-[var(--fuel)]/15 text-[color-mix(in_oklab,var(--fuel)_75%,var(--foreground))]' : w.status === 'over' ? 'bg-destructive/15 text-destructive' : 'bg-secondary text-muted-foreground')}>{{ ok: 'On target', over: 'Over', nodata: 'Not enough logs', pending: 'Pending review', current: 'In progress' }[w.status]}</span>
          </div>
        ))}
      </Card>
      <SectionTitle sub="Earned once, kept forever">Badges</SectionTitle>
      <div className="grid grid-cols-4 gap-2">
        {badges.map((b, i) => (
          <motion.div key={b.k} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.03 }} className={cn('flex flex-col items-center gap-1 rounded-[20px] bg-card py-3 text-center ring-1 ring-border', !b.on && 'opacity-45')}>
            <Fx name={b.fx} size={40} style={b.on ? undefined : { filter: 'grayscale(1)' }} /><span className="px-1 text-[10.5px] font-semibold leading-tight">{b.t}</span>
          </motion.div>
        ))}
      </div>
    </div>
  )
}
