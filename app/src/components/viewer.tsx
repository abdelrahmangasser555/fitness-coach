// Full-screen photo viewer.
//
// Pinch-zoom used to blank the photo and freeze the page. Two things stacked:
// the image was CSS-scaled inside an overflow:hidden frame (WebKit drops that layer),
// and the gesture never cancelled the browser's own pinch-zoom — body is
// touch-action: manipulation, which still allows it, and React's touch listeners
// are passive so preventDefault never ran. The visual viewport zoomed on top of
// the CSS scale, the close button left the finger, and a large bitmap pushed the
// GPU texture over the limit. Zoom now lives on a layer that is not clipped,
// touchmove is non-passive, and same-origin bitmaps are capped before display.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, Download, Share2, X } from 'lucide-react'
import { useImage } from '@/lib/hooks'
import { feedback } from '@/lib/feedback'
import { bindViewer, closeViewer, type ViewImage, type ViewerState } from '@/lib/viewer'
import { fmtDate } from '@/lib/model'

const MAX_BITMAP = 1600

/** Same-origin images wider than MAX_BITMAP are redrawn smaller so a pinch cannot allocate a giant layer. */
function useCapped(src?: string) {
  const [out, setOut] = useState<string>()
  useEffect(() => {
    if (!src) { setOut(undefined); return }
    let live = true
    let revoke: string | undefined
    const finish = (u: string) => { if (live) setOut(u) }
    if (!src.startsWith('data:') && !src.startsWith('blob:')) { finish(src); return () => { live = false } }
    const img = new Image()
    img.onload = () => {
      const w = img.naturalWidth, h = img.naturalHeight
      if (!w || !h || Math.max(w, h) <= MAX_BITMAP) { finish(src); return }
      const s = MAX_BITMAP / Math.max(w, h)
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s))
      const ctx = c.getContext('2d')
      if (!ctx) { finish(src); return }
      ctx.drawImage(img, 0, 0, c.width, c.height)
      c.toBlob((b) => {
        if (!live) return
        if (!b) { finish(src); return }
        revoke = URL.createObjectURL(b)
        finish(revoke)
      }, 'image/jpeg', 0.86)
    }
    img.onerror = () => finish(src)
    img.src = src
    return () => { live = false; if (revoke) URL.revokeObjectURL(revoke) }
  }, [src])
  return out
}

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
  const shown = useCapped(src)
  const ph = item.thumb || thumb.url
  if (!shown && !ph) return <div className="shimmer h-[70%] w-[80%] rounded-3xl" />
  return (
    <>
      {ph && !shown && <img src={ph} alt="" className="max-h-full max-w-full object-contain opacity-80" draggable={false} />}
      {shown && <img src={shown} alt="" data-viewer-img draggable={false} className="max-h-full max-w-full object-contain" style={{ maxHeight: '100%', maxWidth: '100%' }} />}
    </>
  )
}

function urlOf(item: ViewImage, full?: string) { return item.full || full }

interface ZoomOpts { active: boolean; resetKey?: string | number; zoom?: boolean; canSwipe?: boolean; onDismiss?: () => void; onSwipe?: (dir: 1 | -1) => void }

/** Pinch, pan, double-tap and wheel zoom. Touch listeners are non-passive so the page itself never zooms. */
export function usePhotoZoom(rootRef: RefObject<HTMLElement | null>, opts: ZoomOpts) {
  const cb = useRef(opts)
  cb.current = opts
  useEffect(() => {
    const root = rootRef.current
    if (!root || !opts.active) return
    const target = () => root.querySelector('[data-zoom-target]') as HTMLElement | null
    const tf = { s: 1, x: 0, y: 0 }
    const paint = () => {
      const el = target()
      if (el) el.style.transform = `translate3d(${tf.x}px, ${tf.y}px, 0) scale(${tf.s})`
      root.dataset.scale = tf.s.toFixed(3)
    }
    paint()
    const prevBody = document.body.style.touchAction
    const prevHtml = document.documentElement.style.touchAction
    document.body.style.touchAction = 'none'
    document.documentElement.style.touchAction = 'none'
    let armed = false
    const arm = window.setTimeout(() => { armed = true }, 380)
    let pinch: { d: number; s: number } | null = null
    let origin = { x: 0, y: 0, sx: 0, sy: 0 }
    let lastTap = 0
    let moved = false
    const clamp = () => {
      if (tf.s <= 1.01) { tf.s = 1; tf.x = 0; tf.y = 0; return }
      const mx = ((tf.s - 1) * root.clientWidth) / 2
      const my = ((tf.s - 1) * root.clientHeight) / 2
      tf.x = Math.max(-mx, Math.min(mx, tf.x))
      tf.y = Math.max(-my, Math.min(my, tf.y))
    }
    const setScale = (ns: number, cx: number, cy: number) => {
      if (!cb.current.zoom) return
      ns = Math.min(4, Math.max(1, ns))
      const rect = root.getBoundingClientRect()
      const px = cx - (rect.left + rect.width / 2)
      const py = cy - (rect.top + rect.height / 2)
      const k = ns / (tf.s || 1)
      tf.x = (tf.x - px) * k + px
      tf.y = (tf.y - py) * k + py
      tf.s = ns
      if (tf.s <= 1.01) { tf.s = 1; tf.x = 0; tf.y = 0 } else clamp()
      paint()
    }
    const toggle = (cx: number, cy: number) => { setScale(tf.s > 1.05 ? 1 : 2.5, cx, cy); feedback('toggle') }
    const button = (t: EventTarget | null) => (t as HTMLElement | null)?.closest?.('button')
    const onTouchStart = (e: TouchEvent) => {
      if (button(e.target)) return
      e.preventDefault()
      if (e.touches.length >= 2) {
        const a = e.touches[0], b = e.touches[1]
        pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, s: tf.s }
        lastTap = 0
        return
      }
      const t = e.touches[0]
      origin = { x: t.clientX, y: t.clientY, sx: tf.x, sy: tf.y }
      moved = false
      const now = Date.now()
      if (now - lastTap < 280) { toggle(t.clientX, t.clientY); lastTap = 0 } else lastTap = now
    }
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault()
      if (e.touches.length >= 2 && pinch) {
        const a = e.touches[0], b = e.touches[1]
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1
        setScale(pinch.s * (d / pinch.d), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2)
        moved = true
        return
      }
      if (e.touches.length !== 1 || !cb.current.zoom) return
      const t = e.touches[0]
      const dx = t.clientX - origin.x, dy = t.clientY - origin.y
      if (Math.hypot(dx, dy) > 8) moved = true
      if (tf.s > 1.05) { tf.x = origin.sx + dx; tf.y = origin.sy + dy; clamp() } else { tf.x = dx; tf.y = dy }
      paint()
    }
    const settle = () => {
      // The opening tap can still be down. Ignore a dismiss from that, but keep a pinch the person already did.
      if (!armed) { if (tf.s <= 1.05) { tf.x = 0; tf.y = 0; tf.s = 1; paint() } return }
      if (tf.s > 1.05) { clamp(); paint(); return }
      const dx = tf.x, dy = tf.y
      tf.x = 0; tf.y = 0; tf.s = 1; paint()
      if (!moved) return
      if (dy > 110 && Math.abs(dx) < 100) { feedback('open'); cb.current.onDismiss?.(); return }
      if (cb.current.canSwipe && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.2) { feedback('toggle'); cb.current.onSwipe?.(dx < 0 ? 1 : -1) }
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length >= 2) return
      if (e.touches.length === 1) { pinch = null; const t = e.touches[0]; origin = { x: t.clientX, y: t.clientY, sx: tf.x, sy: tf.y }; return }
      pinch = null
      settle()
    }
    let mouse: { x: number; y: number; sx: number; sy: number } | null = null
    const onPtrDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || button(e.target)) return
      mouse = { x: e.clientX, y: e.clientY, sx: tf.x, sy: tf.y }
      moved = false
      try { root.setPointerCapture(e.pointerId) } catch { /* already gone */ }
    }
    const onPtrMove = (e: PointerEvent) => {
      if (!mouse || e.pointerType !== 'mouse' || !cb.current.zoom) return
      const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y
      if (Math.hypot(dx, dy) > 8) moved = true
      if (tf.s > 1.05) { tf.x = mouse.sx + dx; tf.y = mouse.sy + dy; clamp() } else { tf.x = dx; tf.y = dy }
      paint()
    }
    const onPtrUp = (e: PointerEvent) => { if (e.pointerType !== 'mouse' || !mouse) return; mouse = null; settle() }
    const onWheel = (e: WheelEvent) => {
      if (button(e.target)) return
      e.preventDefault()
      setScale(tf.s * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX, e.clientY)
    }
    const onDbl = (e: MouseEvent) => { if (button(e.target)) return; e.preventDefault(); toggle(e.clientX, e.clientY) }
    const onGesture = (e: Event) => { e.preventDefault() }
    const optsL = { passive: false } as const
    root.addEventListener('touchstart', onTouchStart, optsL)
    root.addEventListener('touchmove', onTouchMove, optsL)
    root.addEventListener('touchend', onTouchEnd, optsL)
    root.addEventListener('touchcancel', onTouchEnd, optsL)
    root.addEventListener('pointerdown', onPtrDown)
    root.addEventListener('pointermove', onPtrMove)
    root.addEventListener('pointerup', onPtrUp)
    root.addEventListener('pointercancel', onPtrUp)
    root.addEventListener('wheel', onWheel, optsL)
    root.addEventListener('dblclick', onDbl)
    root.addEventListener('gesturestart', onGesture)
    root.addEventListener('gesturechange', onGesture)
    document.addEventListener('gesturestart', onGesture)
    document.addEventListener('gesturechange', onGesture)
    return () => {
      window.clearTimeout(arm)
      document.body.style.touchAction = prevBody
      document.documentElement.style.touchAction = prevHtml
      root.removeEventListener('touchstart', onTouchStart)
      root.removeEventListener('touchmove', onTouchMove)
      root.removeEventListener('touchend', onTouchEnd)
      root.removeEventListener('touchcancel', onTouchEnd)
      root.removeEventListener('pointerdown', onPtrDown)
      root.removeEventListener('pointermove', onPtrMove)
      root.removeEventListener('pointerup', onPtrUp)
      root.removeEventListener('pointercancel', onPtrUp)
      root.removeEventListener('wheel', onWheel)
      root.removeEventListener('dblclick', onDbl)
      root.removeEventListener('gesturestart', onGesture)
      root.removeEventListener('gesturechange', onGesture)
      document.removeEventListener('gesturestart', onGesture)
      document.removeEventListener('gesturechange', onGesture)
    }
    // callbacks are read from a ref; resetKey restarts the gesture so a new photo opens at 1×
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.active, opts.resetKey])
}

function Viewer({ state, onClose, onIndex }: { state: ViewerState; onClose: () => void; onIndex: (i: number) => void }) {
  const item = state.items[state.index]
  const full = useImage(item?.id, 'full')
  const rootRef = useRef<HTMLDivElement>(null)
  const close = () => { closeViewer(); onClose() }
  usePhotoZoom(rootRef, {
    active: true,
    resetKey: state.index,
    zoom: !state.compare,
    canSwipe: !state.compare && state.items.length > 1,
    onDismiss: close,
    onSwipe: (dir) => { const next = state.index + dir; if (next >= 0 && next < state.items.length) onIndex(next) },
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowRight') onIndex(Math.min(state.items.length - 1, state.index + 1))
      if (e.key === 'ArrowLeft') onIndex(Math.max(0, state.index - 1))
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [state.index, state.items.length])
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
  return (
    <motion.div className="fixed inset-0 z-[80]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <div ref={rootRef} data-viewer data-lightbox data-scale="1.000" className="absolute inset-0 text-white" role="dialog" aria-label="Photo" style={{ background: '#000', touchAction: 'none' }}>
      <div data-zoom-target className="flex h-full w-full items-center justify-center" style={{ transformOrigin: 'center center' }}>
        {state.compare && state.items.length >= 2 ? <Compare a={state.items[0]} b={state.items[1]} /> : item && <Frame item={item} />}
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-2 bg-gradient-to-b from-black/80 to-transparent px-3 pb-6 pt-[max(10px,env(safe-area-inset-top))]">
        <button aria-label="Back" onClick={close} className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-white/15"><ChevronLeft size={22} /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">{item?.name || 'Photo'}</div>
          <div className="truncate text-[12px] text-white/70">{when}{state.items.length > 1 && !state.compare ? ` · ${state.index + 1} of ${state.items.length}` : ''}</div>
        </div>
        <button aria-label="Save photo" onClick={save} className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-white/15"><Download size={18} /></button>
        <button aria-label="Share photo" onClick={() => void share()} className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-white/15"><Share2 size={18} /></button>
        <button aria-label="Close" onClick={close} className="pointer-events-auto grid h-10 w-10 place-items-center rounded-full bg-white/15"><X size={18} /></button>
      </div>
    </div>
    </motion.div>
  )
}

function Compare({ a, b }: { a: ViewImage; b: ViewImage }) {
  const A = useImage(a.id, 'full'); const B = useImage(b.id, 'full')
  const [x, setX] = useState(50)
  const ref = useRef<HTMLDivElement>(null)
  const ua = useCapped(a.full || A.url); const ub = useCapped(b.full || B.url)
  const move = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    setX(Math.max(2, Math.min(98, ((e.clientX - r.left) / r.width) * 100)))
  }
  return (
    <div ref={ref} data-viewer-compare className="relative h-[78%] w-[92%] max-w-md overflow-hidden rounded-2xl bg-neutral-900" onPointerDown={(e) => { e.stopPropagation(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); move(e) }} onPointerMove={(e) => e.buttons && move(e)}>
      {(b.thumb && !ub) && <img src={b.thumb} className="absolute inset-0 h-full w-full object-cover opacity-60" alt="" />}
      {ub && <img src={ub} className="absolute inset-0 h-full w-full object-cover" alt="" draggable={false} />}
      {ua && <img src={ua} className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} alt="" draggable={false} />}
      <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${x}%` }}><div className="absolute left-1/2 top-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black">↔</div></div>
      <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold">{a.name || 'Before'}</span>
      <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold">{b.name || 'After'}</span>
    </div>
  )
}
