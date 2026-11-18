// Partner / family avatar: sharp 512 px photo (decrypted from their card key), and a live training ring with a timer.
import { go } from '@/lib/app'
import { useNotifCount } from '@/lib/notifs'
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { charSrc } from './char'
import { Avatar } from './avatar'
import { Mascot } from './mascot'
import { cardSpace, spaceBlobUrl, type Share } from '@/lib/together'
import { useCoachUnread } from '@/lib/coachchat'
import { cn } from '@/lib/utils'

export function useHdAvatar(s?: Pick<Share, 'code' | 'avatarHd'>) {
  const [url, setUrl] = useState<string>()
  const key = s?.avatarHd?.chunks?.[0]
  useEffect(() => { let live = true; setUrl(undefined)
    if (s?.code && s.avatarHd?.chunks?.length) cardSpace(s.code).then((sp) => spaceBlobUrl(sp, s.avatarHd!.chunks)).then((u) => live && setUrl(u)).catch(() => {})
    return () => { live = false } }, [s?.code, key])
  return url
}
/** Training is live when the share says so and it is fresh (a share older than 4 h means the app stopped updating). */
export function trainingOf(s?: Share) {
  if (!s?.gym?.active || !s.gym.since) return null
  if (Date.now() - Date.parse(s.at) > 4 * 3600_000 || Date.now() - Date.parse(s.gym.since) > 5 * 3600_000) return null
  return { since: s.gym.since, title: s.gym.title, place: s.gym.place }
}
export function useNow(ms = 1000) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms]); return n }
const fmt = (sec: number) => { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}` }

export function PeerAvatar({ s, size = 56, ring, className, showTimer = true, flat }: { s?: Share; size?: number; ring?: string; className?: string; showTimer?: boolean; flat?: boolean }) {
  const hd = useHdAvatar(s); const tr = trainingOf(s); const now = useNow(tr ? 1000 : 60_000)
  const src = hd || s?.avatar
  const pad = tr ? Math.max(4, size * 0.09) : 0
  const sec = tr ? Math.max(0, Math.floor((now - Date.parse(tr.since)) / 1000)) : 0
  const frac = tr ? (sec % 3600) / 3600 : 0 // one lap per hour
  const R = size / 2 + pad - 2.5; const C = 2 * Math.PI * R
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size + pad * 2, height: size + pad * 2 }} data-peer-avatar data-training={tr ? 'on' : undefined}>
      {tr && <svg className="absolute inset-0 -rotate-90" width={size + pad * 2} height={size + pad * 2} aria-hidden>
        <defs><linearGradient id="trg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--train)" /><stop offset="1" stopColor="var(--train-2)" /></linearGradient></defs>
        <circle cx="50%" cy="50%" r={R} fill="none" stroke="currentColor" strokeOpacity={0.12} strokeWidth={4} />
        <motion.circle cx="50%" cy="50%" r={R} fill="none" stroke={flat ? "var(--train)" : "url(#trg)"} strokeWidth={4} strokeLinecap="round" strokeDasharray={C} animate={{ strokeDashoffset: C * (1 - Math.max(0.02, frac)) }} transition={{ duration: 0.8 }} />
      </svg>}
      {tr && <motion.span className="absolute inset-0 rounded-full" style={{ boxShadow: '0 0 0 2px var(--train)' }} animate={{ opacity: [0.5, 0, 0.5], scale: [1, 1.12, 1] }} transition={{ repeat: Infinity, duration: 2 }} />}
      <div className="absolute overflow-hidden rounded-full bg-secondary" style={{ inset: pad, boxShadow: ring && !tr ? `0 0 0 2.5px ${ring}` : undefined }}>
        <img src={src || charSrc('wave', s?.sex)} className={src ? 'h-full w-full object-cover' : 'h-[150%] w-full object-cover object-top'} alt="" draggable={false} />
      </div>
      {tr && showTimer && size >= 44 && (
        <span data-train-timer className={cn('num absolute left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-bold text-black shadow-lg ring-2 ring-background', flat ? 'bg-[var(--train)]' : 'bg-gradient-to-r from-[var(--train)] to-[var(--train-2)]')} style={{ bottom: -4, fontSize: Math.max(10, Math.min(13, size * 0.15)) }}>
          <span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-black/60" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-black" /></span>{fmt(sec)}
        </span>)}
    </div>
  )
}

/** Unread-notifications badge (count; with the coach mascot when the coach wrote). Tapping it opens Notifications. */
export function CoachBadge({ className }: { className?: string }) {
  const n = useNotifCount(); const coach = useCoachUnread(); if (!n) return null
  return <motion.span role="button" tabIndex={0} aria-label={`${n} unread notification${n > 1 ? 's' : ''}`} initial={{ scale: 0 }} animate={{ scale: 1 }} data-notif-badge={n} {...(coach ? { 'data-coach-badge': coach } : {})}
    onClick={(e) => { e.stopPropagation(); e.preventDefault(); go('notifications') }}
    className={cn('absolute -right-2 -top-2 z-10 flex cursor-pointer items-center rounded-full bg-[var(--move)] py-0.5 shadow-lg ring-2 ring-background', coach ? 'pl-0.5 pr-1.5' : 'px-2', className)}>
    {coach > 0 && <span className="grid h-5 w-5 place-items-center overflow-hidden rounded-full bg-white/90"><Mascot size={18} className="drop-shadow-none" /></span>}
    <span className={cn('num text-[11px] font-extrabold text-white', coach > 0 && 'ml-0.5')}>{n > 99 ? '99+' : n}</span></motion.span>
}
/** My own avatar: tap = Settings; the badge = unread notifications (tap = Notifications page). */
export function MeAvatar({ id, sex, size = 52, ring }: { id?: string; sex?: 'male' | 'female'; size?: number; ring?: string; onClick?: () => void }) {
  return (
    <span className="relative shrink-0">
      <button onClick={() => go('settings')} className="block" aria-label="Profile and settings" data-me-avatar><Avatar id={id} sex={sex} size={size} ring={ring} /></button>
      <CoachBadge />
    </span>
  )
}
