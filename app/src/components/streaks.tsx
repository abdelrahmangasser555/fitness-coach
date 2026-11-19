// Duolingo-style streaks: flame counters, week strip, month calendar and milestone celebrations.
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Fx } from './fx'
import { Char } from './char'
import { Button, Card } from './ui'
import { cn } from '@/lib/utils'
import { go } from '@/lib/app'
import { addDays, type CalState } from '@/lib/logic'
import { markMilestone, newMilestone, type streaksNow } from '@/lib/live'
import { enqueuePopup, releasePopup } from '@/lib/popup'

type S = ReturnType<typeof streaksNow>

function Counter({ value, label, sub, state, onClick, pending }: { value: number; label: string; sub: string; state: 'hot' | 'risk' | 'frozen' | 'cold' | 'done'; onClick?: () => void; pending?: boolean }) {
  const cold = state === 'cold'
  return (
    <motion.button whileTap={{ scale: 0.95 }} onClick={onClick} className="relative flex min-w-0 flex-1 flex-col items-center rounded-[20px] px-1 pb-2.5 pt-2">
      <div className="relative h-[54px] w-[54px]">
        <motion.div animate={state === 'risk' ? { scale: [1, 1.12, 1], rotate: [0, -4, 4, 0] } : state === 'hot' || state === 'done' ? { scale: [1, 1.05, 1] } : undefined} transition={{ repeat: Infinity, duration: state === 'risk' ? 0.9 : 2.4 }}>
          <Fx name="flame" size={54} style={cold ? { filter: 'grayscale(1) opacity(.45)' } : state === 'frozen' ? { filter: 'saturate(.55) brightness(.95)' } : undefined} />
        </motion.div>
        {state === 'done' && <span className="absolute -bottom-0.5 -right-1"><Fx name={pending ? 'hourglass' : 'verified'} size={22} /></span>}
        {state === 'frozen' && <span className="absolute -bottom-1 -right-2"><Fx name="freeze" size={26} /></span>}
        {state === 'risk' && <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-[var(--move)] text-[12px] font-black text-white">!</span>}
      </div>
      <div className={cn('num mt-1 text-[26px] font-extrabold leading-none', cold ? 'text-muted-foreground' : state === 'frozen' ? 'text-[#6ec6ff]' : 'text-[var(--gold)]')}>{value}</div>
      <div className="mt-0.5 text-[11.5px] font-semibold">{label}</div>
      <div className={cn('mt-0.5 line-clamp-2 text-center text-[10.5px] leading-tight', state === 'risk' ? 'font-semibold text-[var(--move)]' : 'text-muted-foreground')}>{sub}</div>
    </motion.button>
  )
}

export function StreakPanel({ s }: { s: S }) {
  const g = s.gym, f = s.food, n = s.snap
  const gState = g.doneToday ? 'done' : g.atRisk ? 'risk' : g.alive ? 'frozen' : g.pending ? 'hot' : 'cold'
  const gSub = g.doneToday ? (g.pending ? 'Checked in · pending review' : 'Trained today') : g.atRisk ? 'Train today or it breaks' : g.alive ? `Rest is fine · ${g.daysLeft} day${g.daysLeft === 1 ? '' : 's'} left` : g.pending ? `${g.pending} pending review` : 'Start training to light it'
  const nState = n.doneToday ? 'done' : n.atRisk ? 'risk' : n.alive ? 'hot' : 'cold'
  const nSub = n.doneToday ? (n.pending ? `Today's snap pending` : 'Snapped today') : n.atRisk ? 'Snap today to keep it' : 'One photo a day'
  const fState = f.atRisk ? 'risk' : f.weeks ? 'hot' : 'cold'
  const fSub = f.atRisk ? 'Over target this week' : f.current?.status === 'current' && f.current.ratio ? `This week ${Math.round((f.current.ratio || 0) * 100)}% of target` : 'Weeks on target'
  const today = Object.keys(g.cal).sort().slice(-1)[0]
  const week = Array.from({ length: 7 }, (_, k) => addDays(Object.keys(g.cal).sort().slice(-1)[0] ?? new Date().toISOString().slice(0, 10), k - 6))
  return (
    <Card className="mt-3 overflow-hidden p-0">
      <div className="flex items-center justify-between px-4 pt-3.5">
        <div className="text-[15px] font-semibold">Your streaks</div>
        <button onClick={() => go('streaks')} className="flex items-center gap-1 text-[12.5px] font-semibold text-[var(--gold)]"><Fx name="calendar" size={20} /> Calendar <ChevronRight size={14} /></button>
      </div>
      <div className="flex px-1.5 pt-1">
        <Counter value={g.days} label="Gym days" sub={gSub} state={gState} pending={g.cal[today] === 'pending'} onClick={() => go('streaks')} />
        <Counter value={f.weeks} label="Food weeks" sub={fSub} state={fState} onClick={() => go('streaks')} />
        <Counter value={n.days} label="Snap days" sub={nSub} state={nState} pending={n.cal[today] === 'pending'} onClick={() => go('streaks')} />
      </div>
      <div className="mx-3 mb-3 grid grid-cols-7 gap-1 rounded-2xl bg-secondary/70 px-2 py-2">
        {week.map((d) => <DayDot key={d} d={d} st={g.cal[d]} today={k(d) === k(week[6])} />)}
      </div>
    </Card>
  )
}
const k = (d: string) => d
const DOWL = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
function DayDot({ d, st, today, big }: { d: string; st?: CalState; today?: boolean; big?: boolean }) {
  const sz = big ? 30 : 24
  const inner = st === 'verified' ? <Fx name="flame" size={sz} /> : st === 'pending' ? <Fx name="hourglass" size={sz - 4} /> : st === 'rest' ? <Fx name="freeze" size={sz - 4} style={{ opacity: 0.85 }} /> : st === 'rejected' ? <span className="text-[12px] text-destructive">✕</span> : <span className={cn('block rounded-full', big ? 'h-2 w-2' : 'h-1.5 w-1.5', st === 'missed' ? 'bg-foreground/25' : 'bg-foreground/10')} />
  return (
    <div className="flex flex-col items-center gap-0.5">
      {!big && <span className={cn('text-[10px] font-semibold', today ? 'text-foreground' : 'text-muted-foreground')}>{DOWL[new Date(d + 'T12:00:00Z').getUTCDay()]}</span>}
      <div className={cn('grid place-items-center rounded-full', today && 'ring-2 ring-[var(--gold)]/70')} style={{ width: sz + 6, height: sz + 6 }}>{inner}</div>
      {big && <span className={cn('num text-[10.5px]', today ? 'font-bold text-foreground' : 'text-muted-foreground')}>{+d.slice(8)}</span>}
    </div>
  )
}

export function MonthCalendar({ cal, title, today }: { cal: Record<string, CalState>; title: string; today: string }) {
  const [ym, setYm] = useState(today.slice(0, 7))
  const first = `${ym}-01`
  const lead = new Date(first + 'T12:00:00Z').getUTCDay() // Sunday-first like most phone calendars
  const days: string[] = []
  for (let d = first; d.slice(0, 7) === ym; d = addDays(d, 1)) days.push(d)
  const shift = (n: number) => { const d = new Date(first + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); setYm(d.toISOString().slice(0, 7)) }
  const count = days.filter((d) => cal[d] === 'verified').length
  return (
    <Card>
      <div className="flex items-center justify-between">
        <button onClick={() => shift(-1)} className="grid h-8 w-8 place-items-center rounded-full bg-secondary"><ChevronLeft size={16} /></button>
        <div className="text-center"><div className="text-[15px] font-semibold">{new Date(first + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</div><div className="text-[11.5px] text-muted-foreground">{title} · {count} verified</div></div>
        <button onClick={() => shift(1)} disabled={ym >= today.slice(0, 7)} className="grid h-8 w-8 place-items-center rounded-full bg-secondary disabled:opacity-30"><ChevronRight size={16} /></button>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-y-1.5 text-center text-[10.5px] font-semibold text-muted-foreground">{DOWL.map((x, i) => <span key={i}>{x}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-y-1.5">
        {Array.from({ length: lead }, (_, i) => <span key={'l' + i} />)}
        {days.map((d) => <DayDot key={d} d={d} st={d > today ? 'future' : cal[d]} today={d === today} big />)}
      </div>
    </Card>
  )
}

export function Legend() {
  return (
    <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
      <span className="flex items-center gap-1"><Fx name="flame" size={16} /> Verified</span>
      <span className="flex items-center gap-1"><Fx name="hourglass" size={16} /> Pending review</span>
      <span className="flex items-center gap-1"><Fx name="freeze" size={16} /> Rest (streak safe)</span>
      <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-foreground/25" /> Missed</span>
    </div>
  )
}

const MS_COPY = { gym: (n: number) => [`${n}-day gym streak!`, 'You kept showing up. That is exactly how the lower belly goes.'], snap: (n: number) => [`${n} days of snaps!`, 'Your timelapse is getting good. Same spot, same light, keep going.'], food: (n: number) => [`${n} week${n > 1 ? 's' : ''} on target!`, 'Eating to plan, even with pizza nights in between. Mashallah.'] }
export function MilestoneCelebration({ s }: { s: S }) {
  const [m, setM] = useState<{ kind: 'gym' | 'snap' | 'food'; n: number } | null>(null)
  useEffect(() => {
    const t = setTimeout(() => { const n = newMilestone(s); if (n) enqueuePopup(() => setM(n)) }, 900)
    return () => clearTimeout(t)
  }, [s.gym.days, s.snap.days, s.food.weeks])
  const close = () => { if (m) markMilestone(m.kind, m.n); setM(null); releasePopup() }
  const [t, b] = m ? MS_COPY[m.kind](m.n) : ['', '']
  return (
    <AnimatePresence>
      {m && (
        <div className="fixed inset-0 z-[70] grid place-items-center px-6">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
          <motion.div initial={{ scale: 0.7, opacity: 0, y: 30 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.8, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
            className="relative w-full max-w-sm overflow-hidden rounded-[30px] bg-popover p-6 text-center ring-1 ring-border">
            {Array.from({ length: 18 }, (_, i) => (
              <motion.span key={i} className="absolute h-2.5 w-1.5 rounded-sm" style={{ left: `${(i * 37) % 100}%`, top: -10, background: ['var(--move)', 'var(--fuel)', 'var(--train)', 'var(--gold)', 'var(--violet)'][i % 5] }}
                animate={{ y: [0, 420], rotate: [0, 360 * (i % 2 ? 1 : -1)] }} transition={{ duration: 2.2 + (i % 5) * 0.3, repeat: Infinity, delay: (i % 6) * 0.25 }} />
            ))}
            <div className="relative mx-auto flex items-end justify-center">
              <Char name="celebrate" size={150} />
              <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.3, type: 'spring' }} className="absolute -right-1 top-2"><Fx name={m.kind === 'food' ? 'medal' : 'flame'} size={64} /></motion.div>
            </div>
            <div className="num mt-3 text-[40px] font-black leading-none text-[var(--gold)]">{m.n}</div>
            <div className="mt-1 text-[20px] font-bold">{t}</div>
            <p className="mt-1 text-[13.5px] text-muted-foreground">{b}</p>
            <Button size="lg" variant="move" className="mt-5 w-full" onClick={close}>Keep it going</Button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
