// Gym mode (placeholder): opened only after a gym check-in photo. Gasser will spec the full experience later,
// so this screen is self-contained: swap this file without touching the check-in or streak logic.
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Square } from 'lucide-react'
import { Button, Card } from '@/components/ui'
import { Fx } from '@/components/fx'
import { Char } from '@/components/char'
import { Thumb } from '@/components/sheets'
import { VBadge } from '@/components/badges'
import { useStoreVersion } from '@/lib/hooks'
import { go, toast, updateDay, useProfile, useRoute } from '@/lib/app'
import { store } from '@/lib/store'
import { K, addDays, sessionFor, today, uid, type DayLog, type WorkoutLog } from '@/lib/model'
import { reviewV } from '@/lib/logic'
import { cn } from '@/lib/utils'

function findCheckin(id: string | null) {
  for (let i = 0; i < 3; i++) {
    const d = addDays(today(), -i); const day = store.get<DayLog>(K.day(d))
    const c = (day?.gym ?? []).find((x) => !id || x.id === id)
    if (c && (id || !c.endedAt)) return { c, date: d }
  }
  return null
}

export default function GymMode() {
  useStoreVersion()
  const route = useRoute()
  const p = useProfile()!
  const hit = findCheckin(route.q.get('c'))
  const [, tick] = useState(0)
  const [done, setDone] = useState<string[]>([])
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t) }, [])
  if (!hit) return (
    <Card className="mt-6 flex flex-col items-center py-8 text-center"><Char name="lift" size={140} /><div className="mt-3 text-[17px] font-semibold">No active session</div><p className="mt-1 text-[13px] text-muted-foreground">Tap Start training on Today and take your check-in photo first.</p><Button className="mt-4" variant="train" onClick={() => go('today')}>Back to Today</Button></Card>
  )
  const { c, date } = hit
  const opts = sessionFor(p, date, 'home')
  const session = [opts.main, opts.alt].find((x) => x.kind === 'gym') ?? sessionFor(p, date, store.get<DayLog>(K.day(date))?.location).main
  const end = c.endedAt ? new Date(c.endedAt).getTime() : Date.now()
  const el = Math.max(0, Math.floor((end - new Date(c.at).getTime()) / 1000))
  const finish = async () => {
    const minutes = Math.max(1, Math.round(el / 60))
    const w: WorkoutLog = { id: uid(), time: new Date().toISOString(), kind: 'gym', title: session.kind === 'gym' ? session.title : 'Gym session', minutes, kcal: Math.round((session.kcal / session.minutes) * minutes), done, note: `checkin:${c.id}` }
    await updateDay(date, (d) => ({ ...d, workouts: [...d.workouts, w], gym: (d.gym || []).map((x) => (x.id === c.id ? { ...x, endedAt: new Date().toISOString(), minutes } : x)) }))
    toast(`Session logged: ${minutes} min 🔥`); go('today')
  }
  return (
    <div className="pt-2">
      <div className="flex items-center justify-between"><h1 className="text-[28px] font-bold tracking-tight">Gym mode</h1><VBadge state={reviewV(c)} /></div>
      <Card className="relative mt-3 overflow-hidden bg-gradient-to-br from-[var(--train)]/18 to-transparent">
        <div className="flex items-center gap-4">
          <div className="relative"><Thumb id={c.photo} className="h-24 w-20 rounded-2xl" /><span className="absolute -bottom-2 -right-2"><Fx name="gymcam" size={30} /></span></div>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{c.endedAt ? 'Finished' : 'Training for'}</div>
            <motion.div className="num text-[48px] font-black leading-none" animate={c.endedAt ? undefined : { opacity: [1, 0.85, 1] }} transition={{ repeat: Infinity, duration: 2 }}>{String(Math.floor(el / 3600)).padStart(1, '0')}:{String(Math.floor((el % 3600) / 60)).padStart(2, '0')}:{String(el % 60).padStart(2, '0')}</motion.div>
            <div className="mt-1 text-[12.5px] text-muted-foreground">Checked in {new Date(c.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
          </div>
        </div>
      </Card>
      <div className="mt-4 px-1 text-[15px] font-semibold">{session.title}</div>
      <div className="mt-2 space-y-2">
        {session.blocks.map((b) => { const on = done.includes(b.name); return (
          <button key={b.name} onClick={() => setDone(on ? done.filter((x) => x !== b.name) : [...done, b.name])} className={cn('flex w-full items-center gap-3 rounded-2xl p-3.5 text-left ring-1 transition', on ? 'bg-[var(--train)]/12 ring-[var(--train)]/40' : 'bg-card ring-border')}>
            <div className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full ring-2', on ? 'bg-[var(--train)] text-black ring-transparent' : 'ring-border')}>{on && <Check size={15} strokeWidth={3} />}</div>
            <div className="min-w-0 flex-1"><div className={cn('font-semibold', on && 'line-through opacity-60')}>{b.name}</div><div className="text-[13px] text-muted-foreground">{b.detail}</div></div>
          </button>) })}
      </div>
      {!c.endedAt
        ? <Button size="lg" variant="move" className="mt-5 w-full" onClick={finish}><Square size={16} fill="currentColor" /> End session</Button>
        : <Button size="lg" variant="secondary" className="mt-5 w-full" onClick={() => go('today')}>Done</Button>}
      <p className="mt-3 text-center text-[12px] text-muted-foreground">A fuller gym mode is on the way, insha Allah.</p>
    </div>
  )
}
