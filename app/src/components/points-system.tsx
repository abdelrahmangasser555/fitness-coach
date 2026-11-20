// The points system drawer: one charge wheel per scoring item. Drag around a wheel (or scroll, or −/+) to charge it
// from 0 to its max; the fuller it is the brighter it glows. Tap the icon in the middle to read what it pays for.
// Used when creating a partner link, family or group, and from "Edit points system" afterwards.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronRight, Info, Lock, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { Button, Sheet } from './ui'
import { Fx, type FxName } from './fx'
import { PointsIcon, Pts } from './currency'
import { cn } from '@/lib/utils'
import { feedback } from '@/lib/feedback'
import { PERIODS, POINT_GROUPS, POINT_ITEMS, daysLeftLabel, defaultPoints, normalizePoints, periodWindow, type PointItem, type PointKey, type PointsConfig } from '@/lib/points'
import { today } from '@/lib/model'

/** A Sheet rendered at <body>, so it can open on top of another sheet (sheets are transformed, which traps `fixed`). */
export function Drawer(p: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; tall?: boolean }) {
  return createPortal(<Sheet {...p} />, document.body)
}

const R = 40, C = 2 * Math.PI * R
/** One charge wheel. `value` 0…item.max. Drag the arc or the knob; − and + stay. */
export function PointsWheel({ item, value, onChange, onInfo, size = 96, readOnly }: { item: PointItem; value: number; onChange?: (v: number) => void; onInfo?: () => void; size?: number; readOnly?: boolean }) {
  const f = item.max ? value / item.max : 0
  const box = useRef<HTMLDivElement>(null)
  const last = useRef(f)
  const drag = useRef(false)
  const held = useRef(value)
  const [dragging, setDragging] = useState(false)
  useEffect(() => { held.current = value; if (!drag.current) last.current = f }, [value, f])
  // A finger on the wheel must not scroll the drawer. React's touch listeners are passive, so this one is native.
  useEffect(() => {
    const el = box.current; if (!el) return
    const block = (e: TouchEvent) => { if (!readOnly) e.preventDefault() }
    el.addEventListener('touchmove', block, { passive: false })
    return () => el.removeEventListener('touchmove', block)
  }, [readOnly])
  const set = (v: number) => {
    const n = Math.max(0, Math.min(item.max, Math.round(v)))
    if (n === held.current) return
    held.current = n
    onChange?.(n)
    feedback(n === 0 || n === item.max ? 'toggle' : 'tap')
  }
  const fromEvent = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect(); const x = e.clientX - (r.left + r.width / 2); const y = e.clientY - (r.top + r.height / 2)
    return { dist: Math.hypot(x, y) / (r.width / 2), frac: ((Math.atan2(x, -y) / (2 * Math.PI)) + 1) % 1 }
  }
  const apply = (frac: number) => {
    // don't wrap across the top: full stays full, empty stays empty
    let fr = frac
    if (last.current > 0.75 && fr < 0.25) fr = 1
    else if (last.current < 0.25 && fr > 0.75) fr = 0
    last.current = fr; set(fr * item.max)
  }
  const ang = f * 2 * Math.PI - Math.PI / 2
  const kx = 50 + R * Math.cos(ang), ky = 50 + R * Math.sin(ang)
  const gid = `pw-${item.key}`
  return (
    <div ref={box} className="relative select-none" style={{ width: size, height: size, touchAction: 'none' }} data-wheel={item.key} data-value={value} data-wheel-ro={readOnly ? '1' : '0'}>
      {/* halo grows with the charge */}
      <motion.div aria-hidden className="pointer-events-none absolute inset-[6%] rounded-full" animate={{ opacity: f > 0 ? 0.25 + f * 0.6 : 0, scale: f >= 1 ? [1, 1.08, 1] : 1 }} transition={f >= 1 ? { repeat: Infinity, duration: 1.6 } : { duration: 0.3 }} style={{ boxShadow: `0 0 ${8 + f * 26}px ${2 + f * 8}px ${item.color}` }} />
      <svg viewBox="0 0 100 100" className={cn('absolute inset-0 h-full w-full', !readOnly && 'cursor-grab active:cursor-grabbing')}
        onPointerDown={(e) => {
          if (readOnly || (e.target as HTMLElement).closest('button')) return
          const { dist, frac } = fromEvent(e); if (dist < 0.42) return
          e.preventDefault(); e.stopPropagation()
          drag.current = true; setDragging(true); (e.currentTarget as Element).setPointerCapture(e.pointerId); last.current = f; apply(frac)
        }}
        onPointerMove={(e) => { if (drag.current) { e.preventDefault(); e.stopPropagation(); apply(fromEvent(e).frac) } }}
        onPointerUp={() => { drag.current = false; setDragging(false) }} onPointerCancel={() => { drag.current = false; setDragging(false) }}
        onWheel={(e) => { if (readOnly) return; e.preventDefault(); e.stopPropagation(); set(value + (e.deltaY < 0 ? 1 : -1)) }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={item.color} stopOpacity={0.55 + f * 0.45} /><stop offset="1" stopColor={item.color} /></linearGradient>
        </defs>
        <circle cx="50" cy="50" r="48" fill="transparent" />
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--secondary)" strokeWidth="10" />
        {Array.from({ length: Math.min(item.max, 20) }, (_, i) => { const a = (i / Math.min(item.max, 20)) * 2 * Math.PI - Math.PI / 2; return <line key={i} x1={50 + 34 * Math.cos(a)} y1={50 + 34 * Math.sin(a)} x2={50 + 31.5 * Math.cos(a)} y2={50 + 31.5 * Math.sin(a)} stroke="currentColor" strokeOpacity=".18" strokeWidth="1.2" strokeLinecap="round" /> })}
        <motion.circle cx="50" cy="50" r={R} fill="none" stroke={`url(#${gid})`} strokeWidth="14" strokeLinecap="round" transform="rotate(-90 50 50)"
          strokeDasharray={C} animate={{ strokeDashoffset: C * (1 - f) }} transition={dragging ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 30 }} style={{ opacity: f > 0 ? 1 : 0 }} />
        {!readOnly && <circle cx={kx} cy={ky} r="7.5" fill="#fff" stroke={f > 0 ? item.color : 'var(--muted-foreground)'} strokeWidth="2.5" style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.45))' }} />}
      </svg>
      <button type="button" onClick={onInfo} onPointerDown={(e) => e.stopPropagation()} data-wheel-info={item.key} aria-label={`What ${item.title} pays for`}
        className="absolute left-1/2 top-1/2 z-10 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-popover/80 transition active:scale-90" style={{ width: size * 0.5, height: size * 0.5 }}>
        <Fx name={item.fx as FxName} size={size * 0.38} style={{ filter: value ? undefined : 'grayscale(1)', opacity: value ? 1 : 0.55 }} />
      </button>
    </div>
  )
}

/** The length of the competition, and how long is left of each choice from today. */
export function PeriodMeta({ cfg, className }: { cfg: PointsConfig; className?: string }) {
  const w = periodWindow(today(), cfg)
  return <span data-points-period={w.period} data-days-left={w.daysLeft} data-period-start={w.start} data-period-end={w.end} className={className}>{PERIODS.find((p) => p.id === w.period)?.label} · {daysLeftLabel(w.daysLeft)}</span>
}
function PeriodPicker({ cfg, onChange, readOnly }: { cfg: PointsConfig; onChange: (c: PointsConfig) => void; readOnly?: boolean }) {
  const t = today()
  return (
    <div className="mt-3 grid grid-cols-4 gap-1.5" data-period-picker={readOnly ? 'view' : 'edit'}>
      {PERIODS.map((p) => {
        const w = periodWindow(t, { period: p.id, anchor: cfg.anchor })
        const on = cfg.period === p.id
        return (
          <button key={p.id} type="button" disabled={readOnly} data-period-option={p.id} data-days-left={w.daysLeft} aria-pressed={on}
            onClick={() => onChange({ ...cfg, period: p.id })}
            className={cn('rounded-2xl px-1 py-2 text-center transition', on ? 'bg-foreground text-background' : 'bg-secondary', readOnly && !on && 'opacity-60')}>
            <div className="text-[11.5px] font-bold leading-tight">{p.label}</div>
            <div className={cn('mt-0.5 text-[10px] font-semibold leading-tight', on ? 'opacity-75' : 'text-muted-foreground')}>{daysLeftLabel(w.daysLeft)}</div>
          </button>
        )
      })}
    </div>
  )
}

function WheelCard({ item, value, onChange, readOnly, extra }: { item: PointItem; value: number; onChange: (v: number) => void; readOnly?: boolean; extra?: ReactNode }) {
  const [info, setInfo] = useState(false)
  const f = value / item.max
  return (
    <div className="relative isolate overflow-hidden rounded-[24px] bg-secondary/55 p-3 ring-1 transition-colors" style={{ boxShadow: f ? `inset 0 0 0 1px color-mix(in oklab, ${item.color} ${Math.round(20 + f * 50)}%, transparent)` : undefined }} data-point-item={item.key}>
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0"><div className="truncate text-[13.5px] font-bold leading-tight">{item.title}</div><div className="text-[11px] text-muted-foreground">{value ? (f >= 1 ? 'Fully charged' : f >= 0.5 ? 'Charged' : 'Low charge') : 'Off'}</div></div>
        <button onClick={() => setInfo(true)} className="-mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground" aria-label="Info"><Info size={14} /></button>
      </div>
      <div className="mt-1 flex justify-center"><PointsWheel item={item} value={value} onChange={onChange} onInfo={() => setInfo(true)} readOnly={readOnly} /></div>
      <div className="mt-1.5 flex items-center justify-between gap-1">
        {!readOnly && <button data-wheel-minus={item.key} onClick={() => onChange(Math.max(0, value - 1))} className="grid h-8 w-8 place-items-center rounded-full bg-background/60 active:scale-90" aria-label="Less"><Minus size={15} /></button>}
        <div className="flex flex-1 items-center justify-center"><Pts value={value} size={17} numClass="text-[18px]" className={cn(!value && 'opacity-50')} /></div>
        {!readOnly && <button data-wheel-plus={item.key} onClick={() => onChange(Math.min(item.max, value + 1))} className="grid h-8 w-8 place-items-center rounded-full bg-background/60 active:scale-90" aria-label="More"><Plus size={15} /></button>}
      </div>
      {extra}
      <AnimatePresence>
        {info && (
          <motion.button type="button" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} onClick={() => setInfo(false)} data-wheel-desc={item.key}
            className="absolute inset-0 z-10 flex flex-col rounded-[24px] bg-popover/95 p-3 text-left backdrop-blur" style={{ boxShadow: `inset 0 0 0 1.5px ${item.color}` }}>
            <div className="flex items-center gap-2"><Fx name={item.fx as FxName} size={30} /><b className="flex-1 text-[13.5px] leading-tight">{item.title}</b><X size={14} className="text-muted-foreground" /></div>
            <p className="mt-2 text-[12px] leading-snug text-muted-foreground">{item.desc}</p>
            <div className="mt-auto pt-2 text-[11px] font-semibold" style={{ color: item.color }}>Up to {item.max} pts · now {value}</div>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The whole system, every section. Controlled. */
export function PointsEditor({ value, onChange, readOnly }: { value: PointsConfig; onChange: (c: PointsConfig) => void; readOnly?: boolean }) {
  const set = (k: PointKey, n: number) => onChange({ ...value, values: { ...value.values, [k]: n } })
  return (
    <div data-points-editor>
      {POINT_GROUPS.map((g) => (
        <section key={g.id} className="mt-4 first:mt-1" data-points-group={g.id}>
          <div className="mb-2 px-1"><div className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground">{g.title}</div>{g.note && <div className="text-[11.5px] text-muted-foreground">{g.note}</div>}</div>
          <div className="grid grid-cols-2 gap-2">
            {POINT_ITEMS.filter((i) => i.group === g.id).map((it) => (
              <WheelCard key={it.key} item={it} value={value.values[it.key]} onChange={(n) => set(it.key, n)} readOnly={readOnly}
                extra={it.key === 'streak3' ? (
                  <div className="mt-2 flex rounded-full bg-background/60 p-0.5 text-[11px] font-semibold" data-streak3-mode={value.streak3Outside ? 'outside' : 'any'}>
                    {([[false, 'Any training'], [true, 'Outside only']] as const).map(([o, l]) => (
                      <button key={l} disabled={readOnly} onClick={() => onChange({ ...value, streak3Outside: o })} className={cn('flex-1 rounded-full py-1 transition', value.streak3Outside === o ? 'bg-foreground text-background' : 'text-muted-foreground')}>{l}</button>))}
                  </div>) : null} />))}
          </div>
        </section>
      ))}
    </div>
  )
}

/** Rough weekly ceiling, so people see what a perfect week is worth under these values. */
export function perfectWeek(c: PointsConfig) {
  const v = c.values
  return v.eatDay * 7 + v.eatWeek + v.trainOut * 7 + v.streak3 * 2 + v.streakWeek + v.snapDay * 7
}

/** The drawer. `onSave` returns a promise; read-only when `canEdit` is false. */
export function PointsDrawer({ open, onClose, initial, onSave, title, canEdit = true, lockNote, saveLabel = 'Save points' }: { open: boolean; onClose: () => void; initial?: PointsConfig; onSave?: (c: PointsConfig) => Promise<unknown> | void; title?: string; canEdit?: boolean; lockNote?: string; saveLabel?: string }) {
  const [cfg, setCfg] = useState<PointsConfig>(normalizePoints(initial))
  const [busy, setBusy] = useState(false)
  const [askReset, setAskReset] = useState(false)
  useEffect(() => { if (open) { setCfg(normalizePoints(initial)); setAskReset(false) } }, [open])
  const win = periodWindow(today(), cfg)
  const resetNow = async () => {
    const next = { ...cfg, anchor: today() }
    setCfg(next); setAskReset(false)
    if (!onSave) return
    setBusy(true)
    try { await onSave(next); feedback('success') } catch (e) { feedback('error'); alert((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Drawer open={open} onClose={onClose} tall title={<span className="flex items-center gap-2"><PointsIcon size={22} />Points system</span>}>
      <div className="pb-28" data-points-drawer={canEdit ? 'edit' : 'view'}>
        <div className="relative overflow-hidden rounded-[24px] p-4 text-black" style={{ background: 'linear-gradient(135deg,#fff1b0,#f5b81e 55%,#e08a00)' }}>
          <div className="absolute -right-6 -top-6 opacity-30"><PointsIcon size={120} /></div>
          <div className="text-[12px] font-bold uppercase tracking-wider opacity-70">{title || 'This space'}</div>
          <div className="mt-0.5 text-[20px] font-black leading-tight">Charge what counts</div>
          <div className="mt-1 max-w-[16rem] text-[12.5px] font-medium opacity-80">Drag a wheel’s arc to set its points. Empty it to switch an item off. Tap the icon to see what it pays for.</div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/15 px-2.5 py-1 text-[12px] font-bold" data-perfect-week>A perfect week ≈ {perfectWeek(cfg)} pts</span>
            <span className="inline-flex items-center rounded-full bg-black/80 px-2.5 py-1 text-[12px] font-bold text-[#ffd966]"><PeriodMeta cfg={cfg} /></span>
          </div>
        </div>
        <PeriodPicker cfg={cfg} onChange={setCfg} readOnly={!canEdit} />
        <p className="mt-2 px-1 text-[11.5px] text-muted-foreground">{periodWindow(today(), cfg).period === 'week' && !cfg.anchor ? 'Saturday to Friday.' : `${new Date(win.start + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} → ${new Date(win.end + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.`} Points add up until then, then the total starts again. Earlier days stay in the log.</p>
        {!canEdit && <div className="mt-3 flex items-center gap-2 rounded-2xl bg-secondary px-3 py-2 text-[12.5px]" data-points-locked><Lock size={14} />{lockNote || 'Only admins can change these points.'}</div>}
        <PointsEditor value={cfg} onChange={setCfg} readOnly={!canEdit} />
      </div>
      {canEdit && (
        <div className="pointer-events-none sticky bottom-0 z-30 -mx-5 mt-[-6.5rem] bg-gradient-to-t from-popover via-popover to-transparent px-5 pb-1 pt-6">
          {askReset && (
            <div className="pointer-events-auto mb-2 rounded-2xl bg-secondary p-3 text-[13px]" data-reset-confirm>
              <p className="font-semibold">Start a new period from today?</p>
              <p className="mt-1 text-[12px] text-muted-foreground">The total goes back to zero. Points already earned stay in the log.</p>
              <div className="mt-2 flex gap-2">
                <Button variant="secondary" className="flex-1" data-reset-cancel onClick={() => setAskReset(false)}>Cancel</Button>
                <Button variant="fuel" className="flex-1" disabled={busy} data-reset-confirm-yes onClick={() => void resetNow()}>{busy ? 'Starting…' : 'Reset now'}</Button>
              </div>
            </div>
          )}
          <div className="pointer-events-auto flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setCfg({ ...defaultPoints(), period: cfg.period, ...(cfg.anchor ? { anchor: cfg.anchor } : {}) })} data-points-reset><RotateCcw size={15} /> Defaults</Button>
            <Button variant="secondary" className="flex-1" data-points-reset-period onClick={() => setAskReset(true)}>Reset now</Button>
          </div>
          <Button className="pointer-events-auto mt-2 w-full" variant="fuel" disabled={busy} data-points-save onClick={async () => { setBusy(true); try { await onSave?.(cfg); feedback('success'); onClose() } catch (e) { feedback('error'); alert((e as Error).message) } finally { setBusy(false) } }}>{busy ? 'Saving…' : saveLabel}</Button>
        </div>
      )}
    </Drawer>
  )
}

/** Compact preview row: tiny wheels for every item. Opens the drawer. */
export function PointsPreview({ cfg, onOpen, label = 'Points system', sub, canEdit = true }: { cfg: PointsConfig; onOpen: () => void; label?: string; sub?: string; canEdit?: boolean }) {
  return (
    <button type="button" onClick={onOpen} data-points-preview className="mt-3 flex w-full items-center gap-3 rounded-[22px] bg-secondary/60 p-3 text-left ring-1 ring-border active:scale-[0.99]">
      <PointsIcon size={34} />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-bold">{label}</div>
        <div className="text-[11.5px] text-muted-foreground">{sub ?? `${canEdit ? 'Tap to edit' : 'Tap to view'} · perfect week ≈ ${perfectWeek(cfg)} pts`}</div>
        <div className="text-[11px] font-semibold text-foreground/80"><PeriodMeta cfg={cfg} /></div>
        <div className="mt-1.5 flex gap-1">
          {POINT_ITEMS.map((it) => { const f = cfg.values[it.key] / it.max; return (
            <span key={it.key} className="relative grid h-6 w-6 place-items-center" title={`${it.title}: ${cfg.values[it.key]}`}>
              <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90"><circle cx="12" cy="12" r="10" fill="none" stroke="var(--secondary)" strokeWidth="3" /><circle cx="12" cy="12" r="10" fill="none" stroke={it.color} strokeWidth="3" strokeLinecap="round" strokeDasharray={62.8} strokeDashoffset={62.8 * (1 - f)} opacity={f ? 1 : 0} /></svg>
              <Fx name={it.fx as FxName} size={13} style={{ filter: f ? undefined : 'grayscale(1)', opacity: f ? 1 : 0.5 }} />
            </span>) })}
        </div>
      </div>
      {canEdit ? <ChevronRight size={18} className="text-muted-foreground" /> : <Lock size={15} className="text-muted-foreground" />}
    </button>
  )
}
