// Live location status: "I'm currently at…", one-tap changes stored as timestamped events, a mini timeline for today
// and the routine-learning indicator.
import { AnimatePresence, motion } from 'framer-motion'
import { Card, Segmented, Bar } from './ui'
import { Fx, type FxName } from './fx'
import { Char } from './char'
import { useKey } from '@/lib/hooks'
import { learning, setLocation, useLocDay } from '@/lib/live'
import { K, gymWindow, type Loc, type Profile } from '@/lib/model'
import { dow, minOfDay, type Patterns } from '@/lib/logic'
import { cn } from '@/lib/utils'

const LBL: Record<Loc, string> = { home: 'at home', office: 'at the office', out: 'out' }
const COL: Record<Loc, string> = { home: 'var(--fuel)', office: 'var(--violet)', out: 'var(--gold)' }
const t = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

export function LocationCard({ p, date, isGymDay }: { p: Profile; date: string; isGymDay: boolean }) {
  const ld = useLocDay(date)
  const ev = ld?.events ?? []
  const cur = ev[ev.length - 1]
  const loc = cur?.state
  const pats = useKey<Patterns>(K.patterns)
  const L = learning()
  const wd = pats?.ready ? pats.weekdays[dow(date)] : undefined
  const freeNext = wd?.freeHome.find((f) => +f.to.slice(0, 2) * 60 + +f.to.slice(3) > minOfDay(new Date().toISOString()))
  const hint = !loc ? 'Your workout and meals adapt to this.' : loc === 'home'
    ? (isGymDay ? `Gym day. ${wd?.gymWindow ? `You’re usually free ${wd.gymWindow.from}–${wd.gymWindow.to}.` : `Go at ${gymWindow(p)}, it’s 5 min away.`}` : 'Home day: 20-min burn between tasks.')
    : loc === 'office' ? '20-min desk session, gym can wait.' : 'Out: walk more, keep meals simple.'
  // timeline spans from the first event (or 06:00) to now
  const nowM = minOfDay(new Date().toISOString())
  const startM = Math.min(ev.length ? minOfDay(ev[0].at) : 6 * 60, nowM - 30)
  const span = Math.max(60, nowM - startM)
  const segs = ev.map((e, i) => { const a = minOfDay(e.at); const z = i + 1 < ev.length ? minOfDay(ev[i + 1].at) : nowM; return { s: e.state, l: ((a - startM) / span) * 100, w: (Math.max(z - a, 0) / span) * 100 } })
  return (
    <Card className="mt-3 overflow-hidden p-0">
      <div className="flex items-center gap-3 p-4 pb-3">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={loc ?? 'none'} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }} transition={{ duration: 0.18 }}>
            {loc ? <Char name={loc === 'home' ? 'home' : loc === 'office' ? 'desk' : 'out'} size={72} still /> : <Fx name="out" size={60} />}
          </motion.div>
        </AnimatePresence>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: loc ? COL[loc] : 'gray' }} /><span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: loc ? COL[loc] : 'gray' }} /></span>Live status</div>
          <div className="text-[18px] font-bold leading-tight">I’m currently {loc ? LBL[loc] : '…'}</div>
          <div className="text-[12.5px] text-muted-foreground">{cur ? `Since ${t(cur.at)}${cur.auto ? ' · day starts at home' : ''}` : ''}{cur ? ' · ' : ''}{hint}</div>
        </div>
      </div>
      <div className="px-4"><Segmented value={loc} onChange={(v) => setLocation(v as Loc, date)} options={[{ value: 'home', label: 'Home', icon: <Fx name="home" size={22} className="-my-1" /> }, { value: 'office', label: 'Office', icon: <Fx name="office" size={22} className="-my-1" /> }, { value: 'out', label: 'Out', icon: <Fx name="out" size={22} className="-my-1" /> }]} /></div>
      {ev.length > 0 && (
        <div className="px-4 pt-3">
          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-secondary">
            {segs.map((g, i) => <motion.div key={i} initial={{ width: 0 }} animate={{ width: `${g.w}%` }} className="absolute top-0 h-full" style={{ left: `${g.l}%`, background: COL[g.s] }} />)}
          </div>
          <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
            {ev.map((e, i) => (
              <span key={i} className="flex shrink-0 items-center gap-1 rounded-full bg-secondary py-0.5 pl-1 pr-2 text-[11.5px]"><Fx name={e.state as FxName} size={18} /><span className="num font-semibold">{t(e.at)}</span><span className="text-muted-foreground">{e.state === 'office' ? 'Office' : e.state === 'home' ? 'Home' : 'Out'}</span></span>
            ))}
          </div>
        </div>
      )}
      <div className={cn('mx-4 mb-4 mt-3 rounded-2xl px-3 py-2.5', L.ready ? 'bg-[var(--fuel)]/10' : 'bg-secondary/70')}>
        {L.ready ? (
          <div className="flex items-center gap-2 text-[12.5px]"><Fx name="verified" size={22} /><span><b>Routine learned.</b> <span className="text-muted-foreground">{freeNext ? `Usually free at home ${freeNext.from}–${freeNext.to} today. Reminders land then.` : 'Reminders follow your usual free time.'}</span></span></div>
        ) : (
          <>
            <div className="flex items-center justify-between text-[12.5px]"><span className="flex items-center gap-1.5 font-semibold"><Fx name="hourglass" size={20} />Learning your routine…</span><span className="num font-semibold">{L.n}/{L.needed} days</span></div>
            <Bar className="mt-2 h-1.5" value={L.n} max={L.needed} />
            <div className="mt-1.5 text-[11.5px] text-muted-foreground">Tap where you are as your day changes. After 7 days your reminders move to when you’re actually free.</div>
          </>
        )}
      </div>
    </Card>
  )
}
