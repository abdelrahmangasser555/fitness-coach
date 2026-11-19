// Full-screen image viewer: zoom open, pinch and double-tap, pan, swipe between a set, swipe down to close.
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, Download, Share2, X } from 'lucide-react'
import { useImage } from '@/lib/hooks'
import { feedback } from '@/lib/feedback'
import { bindViewer, closeViewer, type ViewImage, type ViewerState } from '@/lib/viewer'
import { fmtDate } from '@/lib/model'

export function ViewerHost() {
  const [st, setSt] = useState<ViewerState | null>(null)
  useEffect(() => bindViewer(setSt), [])
  return (
    <AnimatePresence>
      {st && <Viewer key="viewer" state={st} onClose={() => setSt(null)} onIndex={(i) => setSt({ ...st, index: i, origin: undefined })} />}
    </AnimatePresence>
  )
}

function Frame({ item }: { item: ViewImage }) {
  const full = useImage(item.id, 'full')
  const thumb = useImage(item.thumb ? undefined : item.id, 'thumb')
  const [extra, setExtra] = useState<string>()
  useEffect(() => { let live = true; if (!item.full && !item.id && item.resolve) void item.resolve().then((u) => { if (live && u) setExtra(u) }); return () => { live = false } }, [item.full, item.id, item.thumb])
  const src = item.full || extra || full.url
  const ph = item.thumb || thumb.url
  if (!src && !ph) return <div className="shimmer h-[70%] w-[80%] rounded-3xl" />
  return (
    <>
      {ph && !src && <img src={ph} alt="" className="max-h-full max-w-full scale-105 object-contain opacity-70 blur-md" draggable={false} />}
      {src && <img src={src} alt="" className="max-h-full max-w-full object-contain" draggable={false} />}
    </>
  )
}

function urlOf(item: ViewImage, full?: string) { return item.full || full }

function Viewer({ state, onClose, onIndex }: { state: ViewerState; onClose: () => void; onIndex: (i: number) => void }) {
  const item = state.items[state.index]
  const full = useImage(item?.id, 'full')
  const [tf, setTf] = useState({ s: 1, x: 0, y: 0 })
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; s: number } | null>(null)
  const drag = useRef({ x: 0, y: 0 })
  const lastTap = useRef(0)
  const armed = useRef(false)
  useEffect(() => { const t = setTimeout(() => { armed.current = true }, 400); return () => clearTimeout(t) }, [])
  useEffect(() => { setTf({ s: 1, x: 0, y: 0 }) }, [state.index])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') onIndex(Math.min(state.items.length - 1, state.index + 1))
      if (e.key === 'ArrowLeft') onIndex(Math.max(0, state.index - 1))
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [state.index, state.items.length])

  const down = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()]
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: tf.s }
    } else drag.current = { x: e.clientX, y: e.clientY }
    const now = Date.now()
    if (now - lastTap.current < 280 && pts.current.size === 1) {
      setTf((t) => (t.s > 1.05 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }))
      feedback('toggle')
      lastTap.current = 0
    } else lastTap.current = now
  }
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pts.current.size >= 2 && pinch.current) {
      const [a, b] = [...pts.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1
      setTf((t) => ({ ...t, s: Math.min(4, Math.max(1, pinch.current!.s * (d / pinch.current!.d))) }))
      return
    }
    if (tf.s > 1.05) { setTf((t) => ({ ...t, x: t.x + e.movementX, y: t.y + e.movementY })); return }
    setTf((t) => ({ ...t, x: e.clientX - drag.current.x, y: e.clientY - drag.current.y }))
  }
  const up = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId)
    if (pts.current.size < 2) pinch.current = null
    if (!armed.current) { setTf({ s: 1, x: 0, y: 0 }); return }
    if (tf.s > 1.05) return
    const dx = tf.x, dy = tf.y
    if (dy > 110 && Math.abs(dx) < 90) { feedback('open'); onClose(); return }
    if (!state.compare && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      const next = state.index + (dx < 0 ? 1 : -1)
      if (next >= 0 && next < state.items.length) { feedback('toggle'); onIndex(next); return }
    }
    setTf({ s: 1, x: 0, y: 0 })
  }
  const share = async () => {
    const src = urlOf(item, full.url); if (!src) return
    try {
      const blob = await (await fetch(src)).blob()
      const file = new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' })
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: item.name || 'Photo' }); return }
    } catch { /* download instead */ }
    const a = document.createElement('a'); a.href = src; a.download = 'photo.jpg'; a.click()
  }
  const save = () => { const src = urlOf(item, full.url); if (!src) return; const a = document.createElement('a'); a.href = src; a.download = 'photo.jpg'; a.target = '_blank'; a.click() }
  const when = item?.at && /^\d{4}-\d{2}-\d{2}/.test(item.at) ? fmtDate(item.at.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' }) : item?.at
  const o = state.origin
  return (
    <motion.div data-viewer data-lightbox className="fixed inset-0 z-[80] touch-none text-white" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label="Photo" style={{ backgroundColor: `rgba(0,0,0,${tf.s > 1.05 ? 1 : Math.max(0.2, 1 - Math.max(0, tf.y) / 320)})` }}>
      <motion.div className="absolute overflow-hidden"
        initial={o ? { left: o.left, top: o.top, width: o.width, height: o.height, borderRadius: 18 } : { left: 0, top: 0, right: 0, bottom: 0, opacity: 0.4 }}
        animate={{ left: 0, top: 0, width: '100%', height: '100%', borderRadius: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 340, damping: 34 }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="flex h-full w-full items-center justify-center" style={{ transform: `translate(${tf.x}px, ${tf.y}px) scale(${tf.s})` }}>
          {state.compare && state.items.length >= 2 ? <Compare a={state.items[0]} b={state.items[1]} /> : item && <Frame item={item} />}
        </div>
      </motion.div>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-black/80 px-3 pb-3 pt-[max(10px,env(safe-area-inset-top))]">
        <button aria-label="Back" onClick={() => { closeViewer(); onClose() }} className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-white/15"><ChevronLeft size={22} /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">{item?.name || 'Photo'}</div>
          <div className="truncate text-[12px] text-white/70">{when}{state.items.length > 1 && !state.compare ? ` · ${state.index + 1} of ${state.items.length}` : ''}</div>
        </div>
        <button aria-label="Save photo" onClick={save} className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-white/15"><Download size={18} /></button>
        <button aria-label="Share photo" onClick={() => void share()} className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-white/15"><Share2 size={18} /></button>
        <button aria-label="Close" onClick={() => { closeViewer(); onClose() }} className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-white/15"><X size={18} /></button>
      </div>
    </motion.div>
  )
}

function Compare({ a, b }: { a: ViewImage; b: ViewImage }) {
  const A = useImage(a.id, 'full'); const B = useImage(b.id, 'full')
  const [x, setX] = useState(50)
  const ref = useRef<HTMLDivElement>(null)
  const ua = a.full || A.url; const ub = b.full || B.url
  const move = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    setX(Math.max(2, Math.min(98, ((e.clientX - r.left) / r.width) * 100)))
  }
  return (
    <div ref={ref} data-viewer-compare className="relative h-[78%] w-[92%] max-w-md overflow-hidden rounded-2xl bg-neutral-900" onPointerDown={(e) => { e.stopPropagation(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); move(e) }} onPointerMove={(e) => e.buttons && move(e)}>
      {(b.thumb && !ub) && <img src={b.thumb} className="absolute inset-0 h-full w-full object-cover opacity-60 blur-sm" alt="" />}
      {ub && <img src={ub} className="absolute inset-0 h-full w-full object-cover" alt="" draggable={false} />}
      {ua && <img src={ua} className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} alt="" draggable={false} />}
      <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${x}%` }}><div className="absolute left-1/2 top-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black">↔</div></div>
      <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold">{a.name || 'Before'}</span>
      <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold">{b.name || 'After'}</span>
    </div>
  )
}
