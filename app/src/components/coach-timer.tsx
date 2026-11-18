// Tiny "coach next check" pill. The coach routine runs every 15 minutes and stamps `coach:lastRun`.
import { useEffect, useState } from 'react'
import { Fx } from './fx'
import { useKey } from '@/lib/hooks'
import { K } from '@/lib/model'
import { cn } from '@/lib/utils'

const STEP = 15 * 60_000
export function nextCoachRun(lastRun: string | undefined, now = Date.now()) {
  const at = lastRun ? new Date(lastRun).getTime() : NaN
  if (!Number.isFinite(at)) return Math.ceil(now / STEP) * STEP // unknown: assume quarter-hours
  return at + Math.max(1, Math.ceil((now - at) / STEP)) * STEP
}
export function CoachTimer({ className }: { className?: string }) {
  const lr = useKey<{ at: string }>(K.lastRun)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t) }, [])
  const left = Math.max(0, nextCoachRun(lr?.at, now) - now)
  const m = Math.ceil(left / 60_000)
  const recent = lr?.at && now - new Date(lr.at).getTime() < 90_000
  return (
    <span data-coach-timer title="Your coach checks new snaps, meals, sessions and messages every 15 minutes" className={cn('inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary/80 py-0.5 pl-1 pr-2 text-[10.5px] font-semibold text-muted-foreground', className)}>
      <Fx name="hourglass" size={14} />{recent ? 'Coach just checked' : m <= 1 ? 'Coach checking now' : `Coach available within ${m} min`}
    </span>
  )
}
