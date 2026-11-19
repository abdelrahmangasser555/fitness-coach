// Notifications (#/notifications): everything that happened to me, newest first, with read/unread and mark-all-read.
import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, CheckCheck, Camera, MessageCircle, Image as ImageIcon, BookHeart, Hand, ThumbsUp, ThumbsDown, BellOff } from 'lucide-react'
import { Mascot } from '@/components/mascot'
import { KissIcon } from '@/components/currency'
import { Avatar } from '@/components/avatar'
import { PeerAvatar } from '@/components/peer-avatar'
import { go } from '@/lib/app'
import { cn } from '@/lib/utils'
import { usePeers } from '@/lib/peers'
import { useNotifications, markNotif, markAllNotifs, type NItem, type NKind } from '@/lib/notifs'
import { feedback } from '@/lib/feedback'

const BADGE: Record<NKind, [React.ReactNode, string]> = {
  coach: [<MessageCircle size={12} strokeWidth={2.6} />, 'var(--train)'], note: [<MessageCircle size={12} strokeWidth={2.6} />, 'var(--train)'],
  reaction: [<ThumbsUp size={12} strokeWidth={2.6} />, 'var(--gold)'], message: [<MessageCircle size={12} strokeWidth={2.6} />, 'var(--move)'],
  media: [<ImageIcon size={12} strokeWidth={2.6} />, 'var(--move)'], kiss: [<KissIcon size={13} />, '#ffffff'],
  nudge: [<Hand size={12} strokeWidth={2.6} />, 'var(--violet)'], memory: [<BookHeart size={12} strokeWidth={2.6} />, 'var(--fuel)'],
}
const dayLabel = (iso: string) => { const d = new Date(iso); const t = new Date(); const y = new Date(Date.now() - 86400_000)
  return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }) }
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }

function Who({ n }: { n: NItem }) {
  const peers = usePeers(); const peer = peers.find((p) => p.code === n.peer)
  const isCoach = n.kind === 'coach' || n.kind === 'note' || n.kind === 'reaction'
  return (
    <span className="relative shrink-0">
      {isCoach ? <span className="grid h-12 w-12 place-items-center overflow-hidden rounded-full bg-[#2bb59a]/25"><Mascot mood={n.mood || 'happy'} size={44} className="mt-1.5 drop-shadow-none" /></span>
        : peer?.share ? <PeerAvatar s={peer.share} size={48} showTimer={false} /> : <Avatar sex={peer?.sex} size={48} />}
      <span className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full text-white ring-2 ring-background" style={{ background: BADGE[n.kind][1] }}>{n.kind === 'reaction' && n.title.startsWith('dis') ? <ThumbsDown size={12} strokeWidth={2.6} /> : BADGE[n.kind][0]}</span>
    </span>
  )
}

export default function Notifications() {
  const { items, unread } = useNotifications(); const [tab, setTab] = useState<'all' | 'coach' | 'people'>('all')
  const shown = items.filter((n) => tab === 'all' || (tab === 'coach' ? ['coach', 'note', 'reaction'].includes(n.kind) : !['coach', 'note', 'reaction'].includes(n.kind)))
  const groups = useMemo(() => { const g: [string, NItem[]][] = []; for (const n of shown) { const l = dayLabel(n.at); const last = g[g.length - 1]; if (last && last[0] === l) last[1].push(n); else g.push([l, [n]]) } return g }, [shown])
  const open = (n: NItem) => { void markNotif(n.id); go(n.url) }
  return (
    <div data-notifications>
      <div className="mt-2 flex items-center gap-2">
        <button onClick={() => (history.length > 1 ? history.back() : go('today'))} className="grid h-9 w-9 place-items-center rounded-full bg-secondary" aria-label="Back"><ArrowLeft size={18} /></button>
        <h1 className="flex-1 text-[26px] font-bold tracking-tight">Notifications</h1>
        <button disabled={!unread} onClick={() => { void markAllNotifs(); feedback('success') }} data-mark-all className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-2 text-[12.5px] font-semibold disabled:opacity-40"><CheckCheck size={15} />Mark all read</button>
      </div>
      <div className="mt-4 flex gap-1.5">
        {([['all', 'All'], ['coach', 'Coach'], ['people', 'Partner & family']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition', tab === k ? 'bg-foreground text-background' : 'bg-secondary text-muted-foreground')}>{l}</button>))}
        {unread > 0 && <span className="num ml-auto self-center text-[12.5px] font-semibold text-[var(--move)]" data-unread-count>{unread} unread</span>}
      </div>
      {!shown.length && <div className="mt-16 flex flex-col items-center text-center text-muted-foreground"><BellOff size={40} /><div className="mt-3 font-semibold text-foreground">All quiet</div><div className="mt-1 max-w-[260px] text-[13px]">Coach messages, kisses, nudges and memories show up here.</div></div>}
      {groups.map(([label, list]) => (
        <section key={label} className="mt-5">
          <div className="mb-1.5 px-1 text-[12.5px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className="overflow-hidden rounded-[22px] bg-card ring-1 ring-border">
            {list.map((n, i) => (
              <motion.button key={n.id} layout onClick={() => open(n)} data-notif-item={n.kind} data-unread={n.unread ? 'true' : undefined}
                className={cn('flex w-full items-center gap-3 px-3.5 py-3 text-left transition', i > 0 && 'border-t border-border', n.unread && 'bg-[var(--move)]/[0.06]')}>
                <Who n={n} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] leading-snug"><b>{n.who}</b> <span className={n.unread ? 'text-foreground' : 'text-muted-foreground'}>{n.title}</span></span>
                  {n.text && <span className="mt-0.5 block truncate text-[13px] text-muted-foreground" dir="auto">{n.text}</span>}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1.5"><span className="text-[11.5px] text-muted-foreground">{ago(n.at)}</span>{n.unread && <span className="h-2.5 w-2.5 rounded-full bg-[var(--move)]" />}</span>
              </motion.button>))}
          </div>
        </section>))}
    </div>
  )
}
