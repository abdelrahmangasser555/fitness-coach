// Couples & family UI: side-by-side board, head-to-head dominance bars, weekly crown, family avatar wheel, member cards.
import { useEffect, useState } from 'react'
import { useBoards } from '@/lib/boards'
import { sharePoints } from '@/lib/points'
import { PeriodMeta } from './points-system'
import { Pts } from './currency'
import { SpaceTools } from './space-tools'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronRight, Check, X } from 'lucide-react'
import { Card, Button, Chip } from './ui'
import { Fx, type FxName } from './fx'
import { Avatar } from './avatar'
import { PeerAvatar, CoachBadge } from './peer-avatar'
import { openSheet } from '@/lib/sheets'
import { charSrc } from './char'
import { cn } from '@/lib/utils'
import { go, toast } from '@/lib/app'
import { locOn } from '@/lib/live'
import { acceptRequest, declineRequest, myCodeSync, type Req, type Share } from '@/lib/together'
import { canonCode } from '@/lib/crypto'
import { today } from '@/lib/model'
import { spaceBlobUrl, spaceSync } from '@/lib/spaces'
import { openViewer } from '@/lib/viewer'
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
  const board = useBoards().find((b) => b.kind === 'couple')
  const wm = board?.rows.find((r) => r.me)?.pts ?? undefined, wp = board?.rows.find((r) => !r.me)?.pts ?? sharePoints(partner) ?? undefined
  const leader = wm == null || wp == null || wm === wp ? null : wm > wp ? 'me' : 'p'
  const side = (s: Share, isMe: boolean) => {
    const crown = leader === (isMe ? 'me' : 'p')
    const f = s.food
    return (
      <div className={cn('flex min-w-0 flex-1 flex-col items-center text-center', isMe ? 'pr-1' : 'pl-1')}>
        <div className="relative">
          <AnimatePresence>{crown && <motion.div initial={{ y: -10, opacity: 0, rotate: -20 }} animate={{ y: 0, opacity: 1, rotate: isMe ? -14 : 14 }} exit={{ opacity: 0 }} className="absolute -top-6 left-1/2 z-10 -translate-x-1/2"><Fx name="crown" size={38} /></motion.div>}</AnimatePresence>
          {isMe ? <button onClick={() => go('settings')} className="relative block" aria-label="Profile and settings" data-me-avatar><ShareAvatar s={s} local={{ id: myAvatar, sex: s.sex }} size={74} ring="var(--move)" /><CoachBadge /></button>
            : <button onClick={() => openSheet({ kind: 'person', code: s.code, ctx: { kind: 'couple', code: s.code } })} data-open-person={s.name} className="block" aria-label={`Open ${s.name}`}><PeerAvatar s={s} size={74} ring="var(--violet)" /></button>}
          {locOn() && s.location?.now && <span className="absolute -bottom-1 -right-1 rounded-full bg-card p-0.5 ring-1 ring-border"><Fx name={LOC[s.location.now][0]} size={22} /></span>}
        </div>
        <div className="mt-1.5 max-w-full truncate text-[15px] font-bold">{isMe ? 'You' : first(s.name)}</div>
        {locOn() && <div className="text-[11px] text-muted-foreground">{s.location?.now ? `${LOC[s.location.now][1]} · ${hm(s.location.since)}` : isMe ? '' : 'location private'}</div>}
        <div className="mt-2 w-full">
          {f ? (<>
            <div className="num text-[17px] font-extrabold leading-none">{f.kcal.toLocaleString()}<span className="text-[11px] font-medium text-muted-foreground"> / {f.target.toLocaleString()}</span></div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-secondary"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, (f.kcal / Math.max(1, f.target)) * 100)}%` }} className="h-full rounded-full" style={{ background: f.kcal > f.target * 1.05 ? 'var(--gold)' : isMe ? 'var(--move)' : 'var(--violet)' }} /></div>
            <div className="mt-1 text-[10.5px] text-muted-foreground">{s.date && s.date !== today() ? `kcal on ${new Date(`${s.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short' })}` : 'kcal today'} · {f.protein}/{f.proteinTarget} g protein</div>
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
        {leader ? <><Fx name="crown" size={18} /><b className="text-foreground">{leader === 'me' ? 'You lead' : `${first(partner.name)} leads`}</b>{board && <> · <PeriodMeta cfg={board.cfg} /></>} · <Pts value={wm} size={14} numClass="text-[12px]" /> vs <Pts value={wp} size={14} numClass="text-[12px]" /></> : wm != null && wp != null ? <>Neck and neck{board && <> · <PeriodMeta cfg={board.cfg} /></>} · <Pts value={wm} size={14} numClass="text-[12px]" /> each</> : <>Points show once you both open the app</>}
      </div>
    </Card>
  )
}

/** Dominance bar: each side takes its share of the total, so whoever is ahead literally owns more of the bar. */
function Dominance({ l, r, label, unit, fx, lockR, partner }: { l?: number; r?: number; label: string; unit: string; fx: FxName; lockR?: boolean; partner: string }) {
  const known = l != null && r != null && !lockR
  const sum = (l ?? 0) + (r ?? 0)
  const mine = !known ? 50 : sum ? (l! / sum) * 100 : 50
  const shown = Math.max(14, Math.min(86, mine)) // the trailing side keeps a sliver so its number stays visible
  const lead = !known || l === r ? null : l! > r! ? 'me' : 'p'
  return (
    <div className="py-2.5" data-dominance={label} data-share={Math.round(mine)} data-lead={lead ?? 'tie'}>
      <div className="flex items-center gap-2">
        <Fx name={fx} size={26} />
        <span className="flex-1 text-[13.5px] font-semibold">{label}</span>
        <span className="text-[11.5px] text-muted-foreground">{!known ? '' : lead ? <><b className="text-foreground">{lead === 'me' ? 'You' : first(partner)}</b> dominate{lead === 'me' ? '' : 's'} · +{Math.abs(l! - r!)} {unit}</> : sum ? 'Even' : 'Both at 0'}</span>
      </div>
      <div className="mt-2 flex h-9 w-full overflow-hidden rounded-2xl bg-secondary">
        {lockR ? (<>
          <div className="flex items-center px-3 text-[18px] font-extrabold text-white" style={{ width: '50%', background: 'var(--move)' }}>{l ?? '–'}</div>
          <div className="flex flex-1 items-center justify-end gap-1 px-3 text-muted-foreground"><Fx name="lock" size={20} /></div>
        </>) : (<>
          <motion.div className="relative flex items-center gap-1 px-3" initial={{ width: '50%' }} animate={{ width: `${shown}%` }} transition={{ type: 'spring', stiffness: 90, damping: 16 }}
            style={{ background: 'var(--move)', opacity: lead === 'p' ? 0.45 : 1 }}>
            <span className="num text-[18px] font-extrabold text-white">{l ?? '–'}</span>
            {lead === 'me' && <Fx name="crown" size={20} className="ml-auto" />}
          </motion.div>
          <motion.div className="relative flex flex-1 items-center justify-end gap-1 px-3" style={{ background: 'var(--violet)', opacity: lead === 'me' ? 0.45 : 1 }}>
            {lead === 'p' && <Fx name="crown" size={20} className="mr-auto" />}
            <span className="num text-[18px] font-extrabold text-white">{r ?? '–'}</span>
          </motion.div>
        </>)}
      </div>
      {known && sum > 0 && <div className="mt-1 flex justify-between text-[10.5px] text-muted-foreground"><span>You {Math.round(mine)}%</span><span>{first(partner)} {100 - Math.round(mine)}%</span></div>}
    </div>
  )
}

/** Per-streak dominance bars plus both gym weeks. */
export function HeadToHead({ me, partner }: { me: Share; partner: Share }) {
  const ps = partner.streaks; const lock = !ps
  const board = useBoards().find((b) => b.kind === 'couple')
  const pm = board?.rows.find((r) => r.me)?.pts ?? undefined, pp = board?.rows.find((r) => !r.me)?.pts ?? sharePoints(partner) ?? undefined
  return (
    <Card className="mt-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><Fx name="crown" size={34} /><div><div className="text-[15px] font-semibold">Head-to-head</div><div className="text-[11.5px] text-muted-foreground">Verified streaks only · whoever leads takes more of the bar</div></div></div>
        <button onClick={() => go('streaks')} className="flex items-center gap-0.5 text-[12px] font-semibold text-[var(--gold)]">Calendar<ChevronRight size={14} /></button>
      </div>
      <div className="mt-1 divide-y divide-border">
        <Dominance label="Gym streak" unit="days" fx="workout" l={me.streaks?.gym.days} r={ps?.gym.days} lockR={lock} partner={partner.name} />
        <Dominance label="Daily snaps" unit="days" fx="photo" l={me.streaks?.snap.days} r={ps?.snap.days} lockR={lock} partner={partner.name} />
        <Dominance label="Food on target" unit="wk" fx="medal" l={me.streaks?.food.weeks} r={ps?.food.weeks} lockR={lock} partner={partner.name} />
        <Dominance label="Points" unit="pts" fx="crown" l={pm} r={pp} lockR={pp == null} partner={partner.name} />
        {board && <div className="pb-1 text-center text-[11.5px] text-muted-foreground"><PeriodMeta cfg={board.cfg} /></div>}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <WeekStrip s={me} who="You" color="var(--move)" />
        {partner.gym ? <WeekStrip s={partner} who={first(partner.name)} color="var(--violet)" /> : <div className="grid place-items-center rounded-2xl bg-secondary/60"><Locked what="Gym days" compact /></div>}
      </div>
      {board ? <SpaceTools board={board} compact className="mt-3" /> : <p className="mt-2 text-center text-[11px] text-muted-foreground">Points follow the system you two set</p>}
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
          <PartnerSnap s={s} />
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
        {(['streaks', 'gym', 'food', 'location', 'snaps', 'weight'] as const).filter((k) => !s.shares[k] && (k !== 'location' || locOn())).map((k) => <Locked key={k} what={k[0].toUpperCase() + k.slice(1)} compact />)}
        {Object.values(s.shares).every(Boolean) && <span className="text-[12px] text-muted-foreground">{n} shares everything with you 💞</span>}
        <span className="w-full text-[11px] text-muted-foreground">Updated {hm(s.at)}</span>
      </Card>
    </div>
  )
}

function PartnerSnap({ s }: { s: Share }) {
  const [full, setFull] = useState<string>()
  const key = s.snaps?.hd?.chunks?.[0]
  useEffect(() => {
    const hd = s.snaps?.hd; const me = myCodeSync()
    if (!hd || !me) return
    let live = true
    const sp = spaceSync('circle', 'COUPLE' + [canonCode(me), canonCode(s.code)].sort().join(''))
    if (!sp) return
    void spaceBlobUrl(sp, hd.chunks).then((u) => { if (live) setFull(u) }).catch(() => {})
    return () => { live = false }
  }, [s.code, key])
  const src = full || s.snaps?.thumb
  if (!src) return <Fx name="photo" size={48} />
  return <button type="button" data-partner-snap aria-label={`${first(s.name)}’s snap`} onClick={(e) => openViewer([{ full: src, thumb: s.snaps?.thumb, name: s.name, at: s.snaps?.last }], 0, e.currentTarget.getBoundingClientRect())}><img src={src} className="h-28 w-20 rounded-xl object-cover" alt="" /></button>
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
