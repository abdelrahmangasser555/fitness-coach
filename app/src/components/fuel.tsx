// Fuel at a glance: the mini 3-ring next to my avatar on Today, the rings drawer it opens, and the week fuel budget
// ("filling containers") used in that drawer and as the week strip of the Food page.
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Info, Plus, Sparkles, UtensilsCrossed } from 'lucide-react'
import { Bar, Button } from '@/components/ui'
import { Rings } from '@/components/rings'
import { Char } from '@/components/char'
import { VBadge } from '@/components/badges'
import { Drawer } from '@/components/points-system'
import { useTodayWorkout } from '@/components/training'
import { useKey, useStoreVersion } from '@/lib/hooks'
import { getDay, getPlan, go, useDay, useProfile, useToday } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { K, addDays, adaptiveTarget, baseTargets, fmtDate, sumMacros, weekStart, type DayPlan } from '@/lib/model'
import { cn } from '@/lib/utils'

/** Today's three rings: fuel (kcal), protein, training minutes. */
export function useRingsData() {
  useStoreVersion()
  const p = useProfile()!; const date = useToday(); const day = useDay(date)
  const plan = useKey<DayPlan>(K.plan(date)); const tw = useTodayWorkout()
  const eaten = sumMacros(day?.meals ?? []); const adapt = adaptiveTarget(p, date, getDay, getPlan); const base = baseTargets(p)
  const tKcal = plan?.targets?.kcal ?? adapt.today; const tProt = plan?.targets?.protein ?? base.protein
  const trainMin = (day?.workouts ?? []).reduce((a, w) => a + w.minutes, 0); const tTrain = tw.workout.minutes || 20
  const pending = (day?.meals ?? []).filter((m) => m.status === 'pending').length
  const allDone = eaten.kcal > 0 && eaten.kcal <= tKcal * 1.05 && eaten.protein >= tProt * 0.9 && trainMin >= 20
  const rings = [
    { value: eaten.kcal, max: tKcal, from: 'var(--move)', to: 'var(--move-2)' },
    { value: eaten.protein, max: tProt, from: 'var(--fuel)', to: 'var(--fuel-2)' },
    { value: trainMin, max: tTrain, from: 'var(--train)', to: 'var(--train-2)' },
  ]
  return { p, date, eaten, adapt, base, tKcal, tProt, trainMin, tTrain, pending, allDone, rings, coachKcal: !!plan?.targets?.kcal }
}

/** The small rings beside my avatar. Tapping opens the full view. */
export function MiniRings({ size = 40 }: { size?: number }) {
  const r = useRingsData(); const [open, setOpen] = useState(false)
  const pct = Math.round(Math.min(1, r.eaten.kcal / Math.max(1, r.tKcal)) * 100)
  return (
    <>
      <motion.button type="button" whileTap={{ scale: 0.9 }} onClick={() => setOpen(true)} data-mini-rings={pct} aria-label={`Today: ${Math.round(r.eaten.kcal)} of ${r.tKcal} kcal, ${Math.round(r.eaten.protein)} of ${r.tProt} g protein, ${r.trainMin} of ${r.tTrain} min training`}
        className="relative grid shrink-0 place-items-center rounded-full bg-card/70 shadow-[0_6px_18px_-8px_rgba(0,0,0,.6)] ring-1 ring-border backdrop-blur" style={{ width: size + 6, height: size + 6 }}>
        <Rings size={size} stroke={Math.max(3.5, size / 10)} gap={1.5} rings={r.rings} />
      </motion.button>
      <RingsDrawer open={open} onClose={() => setOpen(false)} />
    </>
  )
}

function RingStat({ label, color, v, t, unit }: { label: string; color: string; v: number; t: number; unit: string }) {
  return (
    <div>
      <div className="text-[12px] font-semibold" style={{ color }}>{label}</div>
      <div className="num text-[20px] font-bold leading-tight">{Math.round(v).toLocaleString()}<span className="text-[13px] font-medium text-muted-foreground">/{Math.round(t).toLocaleString()} {unit}</span></div>
    </div>
  )
}

/** Big rings, what they mean today, this week's fuel budget, and the two food actions. */
export function RingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const r = useRingsData()
  return (
    <Drawer open={open} onClose={onClose} title="Today’s rings">
      <div className="pb-3" data-rings-drawer>
        <div className="flex items-center gap-5">
          <Rings size={156} stroke={16} rings={r.rings} />
          <div className="min-w-0 flex-1 space-y-3">
            <RingStat label="Fuel" color="var(--move)" v={r.eaten.kcal} t={r.tKcal} unit="kcal" />
            <RingStat label="Protein" color="var(--fuel)" v={r.eaten.protein} t={r.tProt} unit="g" />
            <RingStat label="Train" color="var(--train)" v={r.trainMin} t={r.tTrain} unit="min" />
          </div>
        </div>
        <div className="mt-3 space-y-2" data-rings-notes>
          {r.allDone && <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-[var(--move)]/15 to-[var(--train)]/10 p-2.5"><Char name="celebrate" size={56} /><div><div className="text-[14px] font-bold">All rings closed!</div><div className="text-[12px] text-muted-foreground">Fuel on target, protein hit, training done.</div></div></div>}
          {r.pending > 0 && <div className="flex items-center gap-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px]"><VBadge state="pending" compact /><span className="text-muted-foreground">{r.pending} meal{r.pending > 1 ? 's' : ''} waiting for your coach to verify</span></div>}
          {r.adapt.adj !== 0 && !r.coachKcal && <div className="flex items-start gap-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px] text-muted-foreground" data-adapt-note><Info size={14} className="mt-0.5 shrink-0" />{r.adapt.adj < 0 ? `${Math.abs(r.adapt.adj)} kcal lighter today to balance earlier in the week. No stress, it evens out.` : `+${r.adapt.adj} kcal today, you’ve been under. Fuel the training.`}</div>}
          {r.base.estimated && <button onClick={() => { onClose(); go('settings') }} className="flex w-full items-center gap-2 rounded-xl bg-[var(--gold)]/12 px-3 py-2 text-left text-[12.5px] text-[var(--gold)]"><Sparkles size={14} /> Add age, height & weight for exact targets <ChevronRight size={14} className="ml-auto" /></button>}
        </div>
        <div className="mt-4 rounded-[22px] bg-secondary/40 p-3 ring-1 ring-border">
          <WeekFuel anchor={r.date} selected={r.date} onSelect={(d) => { onClose(); go(d === r.date ? 'food' : `food?d=${d}`) }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="move" data-rings-add-food onClick={() => { onClose(); openSheet({ kind: 'food' }) }}><Plus size={16} /> Add food log</Button>
          <Button variant="secondary" data-rings-open-food onClick={() => { onClose(); go('food') }}><UtensilsCrossed size={16} /> <span className="whitespace-nowrap">Food page</span></Button>
        </div>
      </div>
    </Drawer>
  )
}

/** One week (Sat → Fri) of fuel: total against the adaptive budget, and a filling container per day. */
export function WeekFuel({ anchor, selected, onSelect }: { anchor: string; selected?: string; onSelect?: (date: string) => void }) {
  const p = useProfile()!; const t = useToday()
  const w = adaptiveTarget(p, anchor, getDay, getPlan)
  const isNow = w.days.some((d) => d.date === t)
  const daysIn = Math.max(0, w.days.findIndex((d) => d.date === t))
  const expected = isNow ? w.days.slice(0, daysIn + 1).reduce((a, d) => a + d.target, 0) : undefined
  const ws = w.days[0].date
  const label = isNow ? 'This week' : ws === weekStart(addDays(t, -7)) ? 'Last week' : `${fmtDate(ws, { day: 'numeric', month: 'short' })} – ${fmtDate(w.days[6].date, { day: 'numeric', month: 'short' })}`
  return (
    <div data-week-fuel={ws}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0"><div className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">{label} · fuel budget</div><div className="num text-[22px] font-bold leading-tight">{w.weekEaten.toLocaleString()}<span className="ml-1 text-[13px] font-medium text-muted-foreground">/ {w.weekTarget.toLocaleString()} kcal</span></div></div>
        <span className="shrink-0 text-[11.5px] text-muted-foreground">Sat → Fri</span>
      </div>
      <Bar className="mt-2.5 h-2.5" value={w.weekEaten} max={w.weekTarget} marker={expected} />
      <div className="mt-3 grid grid-cols-7 gap-1.5">
        {w.days.map((d) => {
          const pct = Math.min(1.25, d.eaten / Math.max(1, d.target)); const sel = d.date === selected; const fut = d.date > t; const isT = d.date === t
          return (
            <button key={d.date} type="button" disabled={fut || !onSelect} onClick={() => onSelect?.(d.date)} data-fuel-day={d.date} data-selected={sel || undefined} className={cn('flex flex-col items-center gap-1 rounded-xl pb-1 pt-0.5 transition', sel && 'bg-foreground/[0.06]', fut && 'opacity-45')}>
              <span className={cn('num h-3 text-[9.5px] font-bold leading-3', d.logged ? 'text-foreground/80' : 'text-transparent')}>{d.logged ? `${Math.round(d.eaten / 100) / 10}k` : '·'}</span>
              <div className={cn('relative h-[68px] w-[68%] overflow-hidden rounded-[9px] bg-secondary ring-1 ring-inset ring-foreground/[0.06]', sel && 'ring-2 ring-[var(--move)]')}>
                <motion.div initial={{ height: 0 }} animate={{ height: `${(pct / 1.25) * 100}%` }} transition={{ type: 'spring', stiffness: 160, damping: 22 }} className="absolute inset-x-0 bottom-0 rounded-t-[3px]" style={{ background: d.eaten > d.target * 1.05 ? 'linear-gradient(180deg, var(--gold), color-mix(in oklab, var(--gold) 70%, black))' : 'linear-gradient(180deg, var(--move), color-mix(in oklab, var(--move) 70%, black))' }} />
                <div className="absolute inset-x-0 border-t border-dashed border-foreground/35" style={{ bottom: `${(1 / 1.25) * 100}%` }} />
              </div>
              <span className={cn('text-[10.5px] font-semibold', isT || sel ? 'text-foreground' : 'text-muted-foreground')}>{fmtDate(d.date, { weekday: 'narrow' })}<span className="num ml-0.5 font-medium opacity-70">{fmtDate(d.date, { day: 'numeric' })}</span></span>
              <span className="num text-[9.5px] text-muted-foreground">{d.target}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Food page: swipe through weeks (back to the start, forward to this week); tap a day to open it. */
export function WeekFuelPager({ selected, onSelect }: { selected: string; onSelect: (date: string) => void }) {
  const p = useProfile()!; const t = useToday()
  const weeks = useMemo(() => {
    const now = weekStart(t); const first = weekStart(p.startDate && p.startDate < t ? p.startDate : t)
    const out: string[] = []; for (let w = now; w >= first && out.length < 52; w = addDays(w, -7)) out.unshift(w)
    if (!out.length) out.push(now)
    return out
  }, [t, p.startDate])
  const box = useRef<HTMLDivElement>(null)
  const want = Math.max(0, weeks.indexOf(weekStart(selected)))
  const [page, setPage] = useState(want)
  const scrollTo = (i: number, smooth = true) => { const el = box.current; if (el) el.scrollTo({ left: i * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' }) }
  useEffect(() => { scrollTo(want, false); setPage(want) }, [weeks.length])
  const onScroll = () => { const el = box.current; if (!el) return; const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (i !== page) setPage(i) }
  return (
    <div className="mt-3 rounded-[24px] bg-card p-3 ring-1 ring-border" data-week-pager={weeks[page] ?? ''}>
      <div ref={box} onScroll={onScroll} className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain">
        {weeks.map((w) => <div key={w} className="w-full shrink-0 snap-start snap-always px-0.5"><WeekFuel anchor={w} selected={selected} onSelect={onSelect} /></div>)}
      </div>
      {weeks.length > 1 && (
        <div className="mt-2 flex items-center justify-between">
          <button type="button" aria-label="Previous week" data-week-prev disabled={page <= 0} onClick={() => scrollTo(page - 1)} className="grid h-8 w-8 place-items-center rounded-full bg-secondary disabled:opacity-30"><ChevronLeft size={16} /></button>
          <div className="flex items-center gap-1">{weeks.slice(Math.max(0, weeks.length - 8)).map((w) => { const i = weeks.indexOf(w); return <span key={w} className={cn('h-1.5 rounded-full transition-all', i === page ? 'w-4 bg-foreground' : 'w-1.5 bg-foreground/25')} /> })}</div>
          <button type="button" aria-label="Next week" data-week-next disabled={page >= weeks.length - 1} onClick={() => scrollTo(page + 1)} className="grid h-8 w-8 place-items-center rounded-full bg-secondary disabled:opacity-30"><ChevronRight size={16} /></button>
        </div>
      )}
    </div>
  )
}
