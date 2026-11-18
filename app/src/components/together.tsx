// Couples & family UI: side-by-side board, head-to-head tug-of-war, weekly crown, family avatar wheel, member cards.
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronRight, Check, X } from 'lucide-react'
import { Card, Button, Chip } from './ui'
import { Fx, type FxName } from './fx'
import { Avatar } from './avatar'
import { PeerAvatar, CoachBadge } from './peer-avatar'
import { openSheet } from '@/lib/sheets'
import { charSrc } from './char'
import { cn, coachLabel } from '@/lib/utils'
import { go, toast } from '@/lib/app'
import { acceptRequest, declineRequest, type Req, type Share } from '@/lib/together'
import { addDays } from '@/lib/logic'

const LOC: Record<string, [FxName, string]> = { home: ['home', 'at home'], office: ['office', 'at the office'], out: ['out', 'out'] }
const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '')
const first = (n?: string) => (n || '').split(' ')[0] || 'Partner'

export function ShareAvatar({ s, size = 56, ring, local }: { s?: Pick<Share, 'avatar' | 'sex'>; size?: number; ring?: string; local?: { id?: string; sex?: 'male' | 'female' } }) {
  if (local) return <Avatar id={local.id} sex={local.sex} size={size} ring={ring} />
  return (
    <div className="relative shrink-0 overflow-hidden rounded-full bg-secondary" style={{ width: size, height: size, boxShadow: ring ? `0 0 0 2.5px ${ring}` : undefined }}>
      <img src={s?.avatar || charSrc('wave', s?.sex)} className={s?.avatar ? 'h-full w-full object-cover' : 'h-[150%] w-full object-cover object-top'} alt="" />
    </div>
  )
}
export function Locked({ what, compact }: { what: string; compact?: boolean }) {
  return <div className={cn('flex items-center gap-1.5 text-muted-foreground', compact ? 'text-[11px]' : 'text-[12.5px]')}><Fx name="lock" size={compact ? 16 : 22} />{what} private</div>
}

/** Me (left) vs partner (right): avatars, VS badge, weekly crown, today's fuel and live location. */
export function CoupleBoard({ me, partner, myAvatar }: { me: Share; partner: Share; myAvatar?: string }) {
  const wm = me.streaks?.week.score, wp = partner.streaks?.week.score
  const leader = wm == null || wp == null || wm === wp ? null : wm > wp ? 'me' : 'p'
  const side = (s: Share, isMe: boolean) => {
    const crown = leader === (isMe ? 'me' : 'p')
    const f = s.food
    return (
      <div className={cn('flex min-w-0 flex-1 flex-col items-center text-center', isMe ? 'pr-1' : 'pl-1')}>
        <div className="relative">
          <AnimatePresence>{crown && <motion.div initial={{ y: -10, opacity: 0, rotate: -20 }} animate={{ y: 0, opacity: 1, rotate: isMe ? -14 : 14 }} exit={{ opacity: 0 }} className="absolute -top-6 left-1/2 z-10 -translate-x-1/2"><Fx name="crown" size={38} /></motion.div>}</AnimatePresence>
          {isMe ? <button onClick={() => go('settings')} className="relative block" aria-label="Profile and settings" data-me-avatar><ShareAvatar s={s} local={{ id: myAvatar, sex: s.sex }} size={74} ring="var(--move)" /><CoachBadge /></button>
            : <button onClick={() => openSheet({ kind: 'person', code: s.code })} data-open-person={s.name} className="block" aria-label={`Open ${s.name}`}><PeerAvatar s={s} size={74} ring="var(--violet)" /></button>}
          {s.location?.now && <span className="absolute -bottom-1 -right-1 rounded-full bg-card p-0.5 ring-1 ring-border"><Fx name={LOC[s.location.now][0]} size={22} /></span>}
        </div>
        <div className="mt-1.5 max-w-full truncate text-[15px] font-bold">{isMe ? 'You' : first(s.name)}</div>
        <div className="text-[11px] text-muted-foreground">{s.location?.now ? `${LOC[s.location.now][1]} · ${hm(s.location.since)}` : isMe ? '' : 'location private'}</div>
        <div className="mt-2 w-full">
          {f ? (<>
            <div className="num text-[17px] font-extrabold leading-none">{f.kcal.toLocaleString()}<span className="text-[11px] font-medium text-muted-foreground"> / {f.target.toLocaleString()}</span></div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-secondary"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, (f.kcal / Math.max(1, f.target)) * 100)}%` }} className="h-full rounded-full" style={{ background: f.kcal > f.target * 1.05 ? 'var(--gold)' : isMe ? 'var(--move)' : 'var(--violet)' }} /></div>
            <div className="mt-1 text-[10.5px] text-muted-foreground">kcal today · {f.protein}/{f.proteinTarget} g protein</div>
          </>) : <div className="flex justify-center"><Locked what="Food" compact /></div>}
        </div>
      </div>
    )
  }
  return (
    <Card className="relative mt-1 overflow-hidden pt-7">
      <div className="pointer-events-none absolute -left-16 -top-16 h-44 w-44 rounded-full opacity-25 blur-3xl" style={{ background: 'var(--move)' }} />
      <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full opacity-25 blur-3xl" style={{ background: 'var(--violet)' }} />
      <div className="relative flex items-start">
        {side(me, true)}
        <motion.div className="mt-3 shrink-0" animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 2.4 }}><Fx name="vs" size={52} /></motion.div>
        {side(partner, false)}
      </div>
      <div className="relative mt-3 flex items-center justify-center gap-1.5 text-[12px] text-muted-foreground">
        {leader ? <><Fx name="crown" size={18} /><b className="text-foreground">{leader === 'me' ? 'You lead' : `${first(partner.name)} leads`}</b> this week · {wm} vs {wp} pts</> : wm != null && wp != null ? <>Neck and neck this week · {wm} pts each</> : <>Weekly scores need streaks shared</>}
      </div>
    </Card>
  )
}

function Tug({ l, r, label, unit, fx, lockR, partner }: { l?: number; r?: number; label: string; unit: string; fx: FxName; lockR?: boolean; partner: string }) {
  const known = l != null && r != null && !lockR
  const sum = (l ?? 0) + (r ?? 0)
  const diff = known && sum ? ((l! - r!) / sum) : 0
  const knot = 50 - diff * 42 // the leader pulls the knot to their side
  const lead = !known || l === r ? null : l! > r! ? 'You' : first(partner)
  return (
    <div className="py-2.5">
      <div className="flex items-center gap-2">
        <Fx name={fx} size={26} />
        <span className="flex-1 text-[13.5px] font-semibold">{label}</span>
        <span className="text-[11.5px] text-muted-foreground">{!known ? '' : lead ? `${lead} +${Math.abs(l! - r!)} ${unit}` : 'Tied'}</span>
      </div>
      <div className="mt-2 flex items-center gap-2.5">
        <span className="num w-9 text-right text-[20px] font-extrabold" style={{ color: 'var(--move)' }}>{l ?? '–'}</span>
        <div className="relative h-4 flex-1">
          <div className="absolute inset-y-1 left-0 right-0 overflow-hidden rounded-full bg-secondary">
            {known && <>
              <motion.div className="absolute inset-y-0 left-0 rounded-l-full" style={{ background: 'linear-gradient(90deg, var(--move), var(--move-2))' }} initial={{ width: '50%' }} animate={{ width: `${knot}%` }} transition={{ type: 'spring', stiffness: 60, damping: 12 }} />
              <motion.div className="absolute inset-y-0 right-0 rounded-r-full" style={{ background: 'linear-gradient(270deg, var(--violet), color-mix(in oklab, var(--violet) 60%, white))' }} initial={{ width: '50%' }} animate={{ width: `${100 - knot}%` }} transition={{ type: 'spring', stiffness: 60, damping: 12 }} />
            </>}
          </div>
          <div className="absolute inset-y-0 left-1/2 w-px bg-foreground/30" />
          {known && <motion.div className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,.4)] ring-[3px] ring-[#e8423f]" initial={{ left: '50%' }} animate={{ left: `${knot}%` }} transition={{ type: 'spring', stiffness: 60, damping: 12 }} />}
        </div>
        {lockR ? <span className="w-9"><Fx name="lock" size={22} /></span> : <span className="num w-9 text-[20px] font-extrabold" style={{ color: 'var(--violet)' }}>{r ?? '–'}</span>}
      </div>
    </div>
  )
}

/** Per-streak tug-of-war plus the weekly score bar. */
export function HeadToHead({ me, partner }: { me: Share; partner: Share }) {
  const ps = partner.streaks; const lock = !ps
  return (
    <Card className="mt-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><Fx name="rope" size={34} /><div><div className="text-[15px] font-semibold">Head-to-head</div><div className="text-[11.5px] text-muted-foreground">Verified streaks only · pull the knot your way</div></div></div>
        <button onClick={() => go('streaks')} className="flex items-center gap-0.5 text-[12px] font-semibold text-[var(--gold)]">Calendar<ChevronRight size={14} /></button>
      </div>
      <div className="mt-1 divide-y divide-border">
        <Tug label="Gym streak" unit="days" fx="workout" l={me.streaks?.gym.days} r={ps?.gym.days} lockR={lock} partner={partner.name} />
        <Tug label="Daily snaps" unit="days" fx="photo" l={me.streaks?.snap.days} r={ps?.snap.days} lockR={lock} partner={partner.name} />
        <Tug label="Food on target" unit="wk" fx="medal" l={me.streaks?.food.weeks} r={ps?.food.weeks} lockR={lock} partner={partner.name} />
        <Tug label="This week’s points" unit="pts" fx="crown" l={me.streaks?.week.score} r={ps?.week.score} lockR={lock} partner={partner.name} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <WeekStrip s={me} who="You" color="var(--move)" />
        {partner.gym ? <WeekStrip s={partner} who={first(partner.name)} color="var(--violet)" /> : <div className="grid place-items-center rounded-2xl bg-secondary/60"><Locked what="Gym days" compact /></div>}
      </div>
      <p className="mt-2 text-center text-[11px] text-muted-foreground">Points: 3 per verified gym day, 1 per verified snap, 1 per day on calorie target (Sat → Fri)</p>
    </Card>
  )
}
const DOWL = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
export function WeekStrip({ s, who, color }: { s: Share; who: string; color: string }) {
  const cal = s.gym?.cal ?? ''; const last = cal.slice(-7)
  return (
    <div className="rounded-2xl bg-secondary/60 px-2 py-2">
      <div className="mb-1 flex items-center justify-between px-1 text-[11px]"><b style={{ color }}>{who}</b><span className="text-muted-foreground">{s.gym?.week ?? 0} gym this week</span></div>
      <div className="grid grid-cols-7 gap-0.5">
        {[...last].map((c, i) => { const d = addDays(s.date, i - 6); return (
          <div key={i} className="flex flex-col items-center"><span className="text-[9px] text-muted-foreground">{DOWL[new Date(d + 'T12:00:00Z').getUTCDay()]}</span>
            <div className="grid h-6 w-6 place-items-center">{c === 'v' ? <Fx name="flame" size={20} /> : c === 'p' ? <Fx name="hourglass" size={16} /> : c === 'r' ? <Fx name="freeze" size={16} /> : <span className={cn('h-1.5 w-1.5 rounded-full', c === 'x' ? 'bg-foreground/30' : 'bg-foreground/10')} />}</div></div>) })}
      </div>
    </div>
  )
}

/** Partner / family member details that they chose to share. */
export function SharedDetails({ s, color = 'var(--violet)' }: { s: Share; color?: string }) {
  const n = first(s.name)
  return (
    <div className="space-y-3">
      {s.snaps ? (
        <Card className="flex items-center gap-3">
          {s.snaps.thumb ? <img src={s.snaps.thumb} className="h-20 w-16 rounded-xl object-cover" alt="" /> : <Fx name="photo" size={48} />}
          <div className="min-w-0 flex-1"><div className="font-semibold">{n}’s latest snap</div><div className="text-[12.5px] text-muted-foreground">{s.snaps.last ? new Date(s.snaps.last + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'None yet'} · {s.snaps.count} snaps total</div>
            {s.weight?.change != null && <Chip tone={s.weight.change <= 0 ? 'fuel' : 'gold'} className="mt-1">{s.weight.change > 0 ? '+' : ''}{s.weight.change} kg since start</Chip>}</div>
        </Card>
      ) : null}
      {!s.snaps && s.weight?.change != null && <Card className="flex items-center gap-3"><Fx name="progress" size={40} /><div><div className="font-semibold">{s.weight.change > 0 ? '+' : ''}{s.weight.change} kg since start</div><div className="text-[12.5px] text-muted-foreground">{n} is at {s.weight.now} kg</div></div></Card>}
      {s.food && s.food.meals.length > 0 && (
        <Card className="p-0">
          <div className="px-4 pt-3 text-[13px] font-semibold">{n}’s meals today</div>
          <div className="divide-y divide-border">
            {s.food.meals.map((m, i) => <div key={i} className="flex items-center gap-2 px-4 py-2.5 text-[13.5px]"><span className="w-16 shrink-0 text-[11px] uppercase text-muted-foreground">{m.s}</span><span className="min-w-0 flex-1 truncate">{m.t}</span>{m.k != null && <span className="num text-[12px] font-semibold" style={{ color }}>{m.k}{m.v !== 'verified' ? '?' : ''}</span>}{m.v === 'pending' && <Fx name="hourglass" size={16} />}</div>)}
          </div>
        </Card>
      )}
      <Card className="flex flex-wrap gap-x-4 gap-y-1.5">
        {(['streaks', 'gym', 'food', 'location', 'snaps', 'weight'] as const).filter((k) => !s.shares[k]).map((k) => <Locked key={k} what={k[0].toUpperCase() + k.slice(1)} compact />)}
        {Object.values(s.shares).every(Boolean) && <span className="text-[12px] text-muted-foreground">{n} shares everything with you 💞</span>}
        <span className="w-full text-[11px] text-muted-foreground">Updated {hm(s.at)}</span>
      </Card>
    </div>
  )
}

export function RequestBanner({ requests }: { requests: Req[] }) {
  const [busy, setBusy] = useState(false)
  if (!requests.length) return null
  const r = requests[0]
  return (
    <Card className="mt-3 flex items-center gap-3 bg-gradient-to-r from-[var(--violet)]/20 to-transparent">
      <Fx name="link" size={46} />
      <div className="min-w-0 flex-1"><div className="font-semibold">{r.name} wants to link as your partner</div><div className="text-[12.5px] text-muted-foreground">You choose what they can see</div></div>
      <div className="flex gap-1.5">
        <button aria-label="Decline" onClick={async () => { await declineRequest(r); toast('Request declined') }} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><X size={16} /></button>
        <button aria-label="Accept" disabled={busy} onClick={async () => { setBusy(true); const x = await acceptRequest(r); toast(x.msg); setBusy(false) }} className="grid h-9 w-9 place-items-center rounded-full bg-[var(--fuel)] text-black"><Check size={16} strokeWidth={3} /></button>
      </div>
    </Card>
  )
}

/** Family: a horizontal avatar wheel (scroll-snap). The centred member is selected. */
export function FamilyWheel({ name, members, me, selected, onSelect, myAvatar }: { name: string; members: Share[]; me: string | null; selected: string | null; onSelect: (c: string) => void; myAvatar?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const sel = selected ?? me
  const scrollTo = (code: string, smooth = true) => { const el = ref.current?.querySelector<HTMLElement>(`[data-code="${code}"]`); if (el && ref.current) ref.current.scrollTo({ left: el.offsetLeft - ref.current.clientWidth / 2 + el.clientWidth / 2, behavior: smooth ? 'smooth' : 'auto' }) }
  useEffect(() => { if (sel) scrollTo(sel, false) }, [members.length])
  const onScroll = useMemo(() => { let t: number | undefined; return () => { clearTimeout(t); t = window.setTimeout(() => {
    const box = ref.current; if (!box) return; const mid = box.scrollLeft + box.clientWidth / 2
    let best: string | null = null, bd = 1e9
    box.querySelectorAll<HTMLElement>('[data-code]').forEach((el) => { const c = el.offsetLeft + el.clientWidth / 2; if (Math.abs(c - mid) < bd) { bd = Math.abs(c - mid); best = el.dataset.code! } })
    if (best && best !== sel) onSelect(best)
  }, 120) } }, [sel, onSelect])
  return (
    <div className="-mx-4 mb-1">
      <div className="flex items-center justify-between px-4"><div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground"><Fx name="today" size={18} />{name}</div><button onClick={() => go('together')} className="text-[12px] font-semibold text-[var(--gold)]">Manage</button></div>
      <div ref={ref} onScroll={onScroll} className="no-scrollbar flex snap-x snap-mandatory items-end gap-2 overflow-x-auto px-[calc(50%-44px)] pb-2 pt-3">
        {members.map((m) => { const on = m.code === sel; const isMe = m.code === me; return (
          <button key={m.code} data-code={m.code} onClick={() => { if (on && !isMe) openSheet({ kind: 'person', code: m.code }); else if (on && isMe) go('settings'); onSelect(m.code); scrollTo(m.code) }} className="flex w-[88px] shrink-0 snap-center flex-col items-center">
            <motion.div animate={{ scale: on ? 1 : 0.72, opacity: on ? 1 : 0.6 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }} className="relative">
              {isMe ? <><ShareAvatar s={m} local={{ id: myAvatar, sex: m.sex }} size={76} ring={on ? 'var(--gold)' : undefined} /><CoachBadge /></> : <PeerAvatar s={m} size={76} ring={on ? 'var(--gold)' : undefined} />}
              {m.streaks && <span className="num absolute -bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-card px-1.5 text-[11px] font-bold ring-1 ring-border"><Fx name="flame" size={14} />{m.streaks.gym.days}</span>}
            </motion.div>
            <span className={cn('mt-2 max-w-full truncate text-[12px]', on ? 'font-bold' : 'text-muted-foreground')}>{isMe ? 'You' : first(m.name)}</span>
          </button>) })}
      </div>
    </div>
  )
}

export function MemberCard({ s }: { s: Share }) {
  const st = s.streaks
  return (
    <div>
      <Card className="relative overflow-hidden text-center">
        <div className="pointer-events-none absolute -top-16 left-1/2 h-40 w-64 -translate-x-1/2 rounded-full opacity-30 blur-3xl" style={{ background: 'var(--violet)' }} />
        <div className="relative flex flex-col items-center">
          <button onClick={() => openSheet({ kind: 'person', code: s.code })} data-open-person={s.name} aria-label={`Open ${s.name}`}><PeerAvatar s={s} size={88} ring="var(--violet)" /></button>
          <div className="mt-2 text-[22px] font-bold">{s.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><Fx name="app" size={18} />{coachLabel(s.coachName)}</div>
          <div className="mt-3 flex gap-2"><Button size="sm" variant="move" onClick={() => go(`dm?c=${encodeURIComponent(s.code)}`)} data-member-chat>Chat</Button><Button size="sm" variant="secondary" onClick={() => openSheet({ kind: 'person', code: s.code })}>Profile & nudge</Button></div>
          {s.location?.now && <Chip className="mt-2"><span className="flex items-center gap-1"><Fx name={LOC[s.location.now][0]} size={16} />{LOC[s.location.now][1]} since {hm(s.location.since)}</span></Chip>}
        </div>
        {st ? (
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {([['Gym days', st.gym.days, st.gym.atRisk], ['Snap days', st.snap.days, false], ['Food weeks', st.food.weeks, st.food.atRisk]] as [string, number, boolean][]).map(([l, v, risk]) => (
              <div key={l} className="rounded-2xl bg-secondary/60 py-2.5"><Fx name="flame" size={36} style={v ? undefined : { filter: 'grayscale(1) opacity(.45)' }} /><div className="num text-[22px] font-extrabold text-[var(--gold)]">{v}</div><div className="text-[11px] text-muted-foreground">{l}{risk ? ' · at risk' : ''}</div></div>
            ))}
            <div className="col-span-3 text-[12px] text-muted-foreground"><Fx name="crown" size={16} className="inline align-[-3px]" /> {st.week.score} pts this week · {st.week.gym} gym · {st.week.snap} snaps · {st.week.food} food days</div>
          </div>
        ) : <div className="relative mt-4 flex justify-center"><Locked what="Streaks" /></div>}
        {s.food && (
          <div className="relative mt-3 text-left">
            <div className="flex justify-between text-[12px]"><span className="font-semibold">Fuel today</span><span className="num text-muted-foreground">{s.food.kcal.toLocaleString()} / {s.food.target.toLocaleString()} kcal</span></div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, (s.food.kcal / Math.max(1, s.food.target)) * 100)}%` }} className="h-full rounded-full bg-[var(--violet)]" /></div>
          </div>
        )}
      </Card>
      {s.gym && <div className="mt-3"><WeekStrip s={s} who={first(s.name)} color="var(--violet)" /></div>}
      <div className="mt-3"><SharedDetails s={s} /></div>
    </div>
  )
}

export function Toggle({ on, onChange, label, fx, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; fx: FxName; hint?: string }) {
  return (
    <button onClick={() => onChange(!on)} className="flex w-full items-center gap-3 py-2.5 text-left" role="switch" aria-checked={on}>
      <Fx name={fx} size={34} style={on ? undefined : { filter: 'grayscale(.8) opacity(.6)' }} />
      <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold">{label}</div>{hint && <div className="text-[11.5px] text-muted-foreground">{hint}</div>}</div>
      <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-[var(--fuel)]' : 'bg-secondary ring-1 ring-border')}>
        <motion.span className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow" animate={{ left: on ? 22 : 2 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} />
      </span>
    </button>
  )
}
export { Button }
