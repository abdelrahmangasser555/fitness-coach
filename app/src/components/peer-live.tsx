// Live partner/family events while the app is open: kiss overlay, nudge and message toasts.
import { KissIcon } from '@/components/currency'
import { feedback } from '@/lib/feedback'
import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { parseHash, toast, go } from '@/lib/app'
import { dmSpace, onIncoming, rememberPeers, usePeers } from '@/lib/peers'
import { scan } from '@/lib/together'

export function PeerLive() {
  const peers = usePeers(); rememberPeers(peers)
  const codes = peers.map((p) => p.code).join(',')
  useEffect(() => { if (!codes) return; void Promise.all(peers.map((p) => dmSpace(p.code))).then(() => scan()).catch(() => {}) }, [codes])
  const [kiss, setKiss] = useState<string | null>(null)
  useEffect(() => onIncoming((m, p) => {
    const h = parseHash(); const onChat = h.path === 'dm' && h.q.get('c') === p.code; const first = p.name.split(' ')[0]
    if (m.kind === 'kiss') { if (onChat) { feedback('kiss'); return } setKiss(first); feedback('kiss'); setTimeout(() => setKiss(null), 3400) }
    // inside that chat already: no banner (the message is right there); tapping a banner opens the chat
    const openChat = () => go(`dm?c=${encodeURIComponent(p.code)}`)
    if (m.kind === 'nudge') { feedback('nudge'); if (!onChat) toast(`${first} nudged you 👋 Your move!`, { onClick: openChat }) }
    else if (feedback('receive'), !onChat) toast(`${first}: ${m.text ?? (m.media ? (m.media.kind === 'voice' ? '🎤 Voice note' : m.media.kind === 'video' ? '🎬 Video' : '📷 Photo') : '')}`, { onClick: openChat })
  }), [])
  return (
    <AnimatePresence>{kiss && (
      <motion.div data-kiss-overlay className="fixed inset-0 z-[70] grid place-items-center bg-black/40 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => { setKiss(null); const p = peers.find((x) => x.name.split(' ')[0] === kiss); if (p) go(`dm?c=${encodeURIComponent(p.code)}`) }}>
        {[...Array(14)].map((_, i) => <motion.span key={i} className="pointer-events-none absolute text-[26px]" style={{ left: `${8 + ((i * 37) % 84)}%`, bottom: -40 }} initial={{ y: 0, opacity: 0 }} animate={{ y: -window.innerHeight - 80, opacity: [0, 1, 1, 0], rotate: (i % 2 ? 1 : -1) * 30 }} transition={{ duration: 2.6 + (i % 4) * 0.3, delay: (i % 5) * 0.12 }}>{i % 3 ? '💗' : <KissIcon size={30} />}</motion.span>)}
        <motion.div initial={{ scale: 0.3, rotate: -15 }} animate={{ scale: [0.3, 1.25, 1], rotate: 0 }} transition={{ duration: 0.7 }} className="flex flex-col items-center">
          <KissIcon size={132} glow />
          <span className="mt-3 rounded-full bg-white/95 px-4 py-2 text-[16px] font-bold text-[#ff2f6d] shadow-xl">{kiss} sent you a kiss</span>
        </motion.div>
      </motion.div>)}
    </AnimatePresence>
  )
}
