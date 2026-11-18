// Drawer for a partner or family member: what they share, live training, and Chat / Kiss / Nudge.
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MessageCircle, Camera, Heart } from 'lucide-react'
import { Sheet, Chip } from './ui'
import { Fx, type FxName } from './fx'
import { PeerAvatar, trainingOf, useNow } from './peer-avatar'
import { go, toast } from '@/lib/app'
import { coachLabel } from '@/lib/utils'
import { sendKiss, sendNudge, usePeer, useThread } from '@/lib/peers'

const LOC: Record<string, [FxName, string]> = { home: ['home', 'At home'], office: ['office', 'At the office'], out: ['out', 'Out'] }
const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '')

export function PersonSheet({ code, onClose }: { code: string | null; onClose: () => void }) {
  const peer = usePeer(code); const th = useThread(code); const s = peer?.share
  const [burst, setBurst] = useState(0); const [busy, setBusy] = useState<string | null>(null)
  const tr = trainingOf(s); const now = useNow(tr ? 1000 : 60_000)
  const first = (peer?.name || 'them').split(' ')[0]
  const act = async (k: 'kiss' | 'nudge') => {
    if (!peer || busy) return; setBusy(k)
    try { if (k === 'kiss') { await sendKiss(peer.code); setBurst((b) => b + 1); toast(`Kiss sent to ${first} 💋`) } else { await sendNudge(peer.code); toast(`${first} got a nudge to snap 📸`) } }
    catch (e) { toast((e as Error).message) } finally { setBusy(null) }
  }
  const st = s?.streaks
  return (
    <Sheet open={!!code && !!peer} onClose={onClose} title={<span className="flex items-center gap-2"><Fx name="link" size={24} />{peer?.couple ? 'Your partner' : 'Family'}</span>}>
      {peer && <div className="relative pb-2" data-person-sheet={peer.name}>
        <div className="pointer-events-none absolute -top-10 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full opacity-30 blur-3xl" style={{ background: peer.couple ? 'var(--move)' : 'var(--violet)' }} />
        <div className="relative flex flex-col items-center text-center">
          <PeerAvatar s={s} size={108} ring={peer.couple ? 'var(--move)' : 'var(--violet)'} />
          <AnimatePresence>{burst > 0 && [...Array(9)].map((_, i) => <motion.span key={`${burst}-${i}`} className="pointer-events-none absolute top-10 text-[22px]" initial={{ opacity: 1, y: 0, x: 0, scale: 0.6 }} animate={{ opacity: 0, y: -120 - Math.random() * 60, x: (i - 4) * 18, scale: 1.3 }} exit={{ opacity: 0 }} transition={{ duration: 1.4 }}>💗</motion.span>)}</AnimatePresence>
          <div className="mt-3 text-[24px] font-bold leading-tight">{peer.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><Fx name="app" size={16} />{coachLabel(s?.coachName)}</div>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {tr ? <Chip tone="train"><span data-person-training className="flex items-center gap-1"><Fx name={tr.place === 'gym' ? 'atgym' : 'inside'} size={16} />Training now{tr.title ? ` · ${tr.title}` : ''} · {Math.floor((now - Date.parse(tr.since)) / 60000)} min</span></Chip> : null}
            {s?.location?.now && <Chip><span className="flex items-center gap-1"><Fx name={LOC[s.location.now][0]} size={16} />{LOC[s.location.now][1]} since {hm(s.location.since)}</span></Chip>}
          </div>
        </div>
        <div className="relative mt-4 grid grid-cols-4 gap-2 text-center">
          {([['flame', st?.gym.days, 'Gym days'], ['photo', st?.snap.days, 'Snap days'], ['crown', st?.week.score, 'Week pts'], ['food', s?.food ? `${Math.round((s.food.kcal / Math.max(1, s.food.target)) * 100)}%` : undefined, 'Fuel']] as [FxName, number | string | undefined, string][]).map(([fx, v, l]) => (
            <div key={l} className="rounded-2xl bg-secondary/60 px-1 py-2"><Fx name={fx} size={28} style={v == null ? { filter: 'grayscale(1) opacity(.45)' } : undefined} /><div className="num text-[17px] font-extrabold">{v ?? '—'}</div><div className="text-[10.5px] text-muted-foreground">{v == null ? 'private' : l}</div></div>))}
        </div>
        <div className={`relative mt-4 grid gap-2 ${peer.couple ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <motion.button whileTap={{ scale: 0.95 }} data-person-chat onClick={() => { onClose(); go(`dm?c=${encodeURIComponent(peer.code)}`) }} className="relative flex flex-col items-center gap-1 rounded-[22px] bg-gradient-to-b from-[var(--move)] to-[var(--move-2)] py-3 font-bold text-white shadow-[0_8px_24px_-10px_var(--move)]">
            <MessageCircle size={22} />Chat{th.unread > 0 && <span className="num absolute right-2 top-2 rounded-full bg-white px-1.5 text-[11px] font-extrabold text-[var(--move)]">{th.unread}</span>}
          </motion.button>
          {peer.couple && <motion.button whileTap={{ scale: 0.9 }} data-person-kiss disabled={busy === 'kiss'} onClick={() => act('kiss')} className="flex flex-col items-center gap-1 rounded-[22px] bg-gradient-to-b from-[#ff5a8a] to-[#ff2f6d] py-3 font-bold text-white shadow-[0_8px_24px_-10px_#ff2f6d]">
            <motion.span animate={{ scale: [1, 1.18, 1] }} transition={{ repeat: Infinity, duration: 1.2 }}><Heart size={22} fill="currentColor" /></motion.span>Send a kiss
          </motion.button>}
          <motion.button whileTap={{ scale: 0.95 }} data-person-nudge disabled={busy === 'nudge'} onClick={() => act('nudge')} className="flex flex-col items-center gap-1 rounded-[22px] bg-secondary py-3 font-bold ring-1 ring-border">
            <Camera size={22} />Nudge to snap
          </motion.button>
        </div>
        <p className="relative mt-3 text-center text-[11px] text-muted-foreground">Arrives in their app within ~30 s while it’s open, otherwise as a notification on the coach’s next check (every 15 min). Updated {hm(s?.at)}.</p>
      </div>}
    </Sheet>
  )
}
