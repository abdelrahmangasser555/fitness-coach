// Shared chat layout (partner/family chat and Talk to coach), modelled on a modern mobile chat:
// back button, a pill with avatar + name, a menu on the right; composer with +, text and mic, kept above the keyboard.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, Menu, Plus, Mic, SendHorizontal, Trash2, Image as ImageIcon, Video, Camera, Play, Pause, X, Loader2 } from 'lucide-react'
import { fmtDur } from '@/lib/media'
import { spaceBlobUrl, type Space } from '@/lib/together'
import type { Media } from '@/lib/peers'
import { cn } from '@/lib/utils'
import { toast } from '@/lib/app'
import { usePhotoZoom } from '@/components/viewer'
import { VoiceRecorder } from '@/lib/media'

/** Height/offset of the visible viewport, so the composer sits right above the on-screen keyboard (iOS + Android). */
export function useVisualViewport() {
  const get = () => ({ h: window.visualViewport?.height ?? window.innerHeight, top: window.visualViewport?.offsetTop ?? 0 })
  const [v, setV] = useState(get)
  useEffect(() => {
    const vv = window.visualViewport; const f = () => setV(get())
    vv?.addEventListener('resize', f); vv?.addEventListener('scroll', f); window.addEventListener('resize', f)
    return () => { vv?.removeEventListener('resize', f); vv?.removeEventListener('scroll', f); window.removeEventListener('resize', f) }
  }, [])
  return v
}

export interface MenuItem { icon: ReactNode; label: string; sub?: string; onClick: () => void; tone?: string }
export function ChatShell({ onBack, avatar, title, subtitle, menu, menuExtra, children, composer, onPillClick }: { onBack: () => void; avatar: ReactNode; title: string; subtitle?: ReactNode; menu: MenuItem[]; menuExtra?: ReactNode; children: ReactNode; composer: ReactNode; onPillClick?: () => void }) {
  const vv = useVisualViewport(); const [open, setOpen] = useState(false)
  useEffect(() => { const b = document.body.style; const o = b.overflow; b.overflow = 'hidden'; return () => { b.overflow = o } }, [])
  return (
    <div data-chat className="fixed inset-x-0 z-40 flex flex-col bg-background" style={{ top: vv.top, height: vv.h }}>
      <header className="relative z-10 flex shrink-0 items-center gap-2 px-3 pb-2 pt-[max(10px,env(safe-area-inset-top))]">
        <button aria-label="Back" data-chat-back onClick={onBack} className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full ring-1 ring-border"><ChevronLeft size={22} /></button>
        <button data-chat-pill onClick={onPillClick} className="glass flex min-w-0 items-center gap-2 rounded-full py-1 pl-1 pr-4 ring-1 ring-border">
          <span className="shrink-0">{avatar}</span>
          <span className="min-w-0 text-left"><span className="block truncate text-[15px] font-bold leading-tight">{title}</span>{subtitle && <span className="block truncate text-[11.5px] leading-tight text-muted-foreground">{subtitle}</span>}</span>
        </button>
        <div className="flex-1" />
        <button aria-label="Menu" data-chat-menu onClick={() => setOpen(true)} className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full ring-1 ring-border"><Menu size={20} /></button>
      </header>
      {children}
      <div className="shrink-0 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-1.5" data-composer-wrap>{composer}</div>
      <AnimatePresence>{open && (<>
        <motion.div className="absolute inset-0 z-20 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} onClick={() => setOpen(false)} />
        <motion.aside data-chat-panel className="absolute bottom-0 right-0 top-0 z-30 flex w-[84%] max-w-sm flex-col bg-popover pt-[max(14px,env(safe-area-inset-top))] shadow-2xl" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%', pointerEvents: 'none' }} transition={{ type: 'spring', stiffness: 380, damping: 38 }}>
          <div className="flex items-center gap-3 px-4 pb-3"><span className="shrink-0">{avatar}</span><div className="min-w-0 flex-1"><div className="truncate text-[17px] font-bold">{title}</div>{subtitle && <div className="truncate text-[12px] text-muted-foreground">{subtitle}</div>}</div><button aria-label="Close menu" onClick={() => setOpen(false)} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><X size={16} /></button></div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
            {menu.map((m) => <button key={m.label} data-menu-item={m.label} onClick={() => { setOpen(false); m.onClick() }} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-secondary"><span className="grid h-11 w-11 shrink-0 place-items-center">{m.icon}</span><span className="min-w-0"><span className="block text-[15px] font-semibold" style={{ color: m.tone }}>{m.label}</span>{m.sub && <span className="block text-[12px] text-muted-foreground">{m.sub}</span>}</span></button>)}
            {menuExtra}
          </div>
        </motion.aside></>)}</AnimatePresence>
    </div>
  )
}

/** Scrollable message list that sticks to the bottom when new messages arrive. */
export function MessageList({ children, dep }: { children: ReactNode; dep: unknown }) {
  const ref = useRef<HTMLDivElement>(null); const stick = useRef(true)
  useLayoutEffect(() => { const el = ref.current; if (el && stick.current) el.scrollTop = el.scrollHeight }, [dep])
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight }); ro.observe(el); return () => ro.disconnect() }, [])
  return <div ref={ref} data-messages onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 [-webkit-overflow-scrolling:touch]">{children}</div>
}

export function DayDivider({ at }: { at: string }) {
  const d = new Date(at); const t = new Date(); const y = new Date(Date.now() - 86400_000)
  const label = d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  return <div className="my-3 flex justify-center"><span className="rounded-full bg-secondary/80 px-3 py-1 text-[11px] font-semibold text-muted-foreground">{label}</span></div>
}
export const timeOf = (at: string) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
/** Detects right-to-left text (Arabic) so bubbles align and wrap correctly. */
export const isRtl = (t?: string) => !!t && /[\u0600-\u06FF]/.test(t)

export function Bubble({ mine, children, at, tail, status, wide, reaction }: { mine: boolean; children: ReactNode; at?: string; tail?: boolean; status?: string; wide?: boolean; reaction?: 'like' | 'dislike' | null }) {
  return (
    <div className={cn('flex', mine ? 'justify-end' : 'justify-start', tail ? 'mt-2' : 'mt-0.5', reaction && 'mb-3')}>
      <div data-bubble={mine ? 'mine' : 'theirs'} className={cn('relative max-w-[80%] rounded-[22px] px-3.5 py-2 text-[15px] leading-snug shadow-sm', wide && 'max-w-[86%] p-1', mine ? 'rounded-br-md bg-gradient-to-br from-[var(--move)] to-[var(--move-2)] text-white' : 'rounded-bl-md bg-card text-foreground ring-1 ring-border')}>
        {children}
        {at && <div className={cn('mt-0.5 text-right text-[10px]', wide && 'px-2 pb-1', mine ? 'text-white/75' : 'text-muted-foreground')}>{timeOf(at)}{status ? ` · ${status}` : ''}</div>}
        {reaction && <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }} data-reaction={reaction} title={reaction === 'like' ? 'Your coach liked this' : 'Your coach disliked this'}
          className={cn('absolute -bottom-3 grid h-7 w-7 place-items-center rounded-full bg-card text-[15px] shadow-md ring-2 ring-background', mine ? '-left-2' : '-right-2')}>{reaction === 'like' ? '👍' : '👎'}</motion.span>}
      </div>
    </div>
  )
}

/** Lazy media (image / video / voice) from a shared space. */
export function MediaView({ sp, m, onOpen }: { sp?: Space; m: Media; onOpen?: (url: string, m: Media, origin: DOMRect) => void }) {
  const [url, setUrl] = useState<string>(); const [loading, setLoading] = useState(false)
  const load = async () => { if (url || !sp) return url; setLoading(true); try { const u = await spaceBlobUrl(sp, m.chunks, m.mime); setUrl(u); return u } catch (e) { toast((e as Error).message) } finally { setLoading(false) } }
  useEffect(() => { if (m.kind === 'image' && sp) void load() }, [sp?.id, m.chunks[0]])
  if (m.kind === 'image') return (
    <button data-media="image" onClick={(e) => url && onOpen?.(url, m, e.currentTarget.getBoundingClientRect())} className="block overflow-hidden rounded-[18px]" style={{ width: 230, aspectRatio: `${m.w || 4} / ${m.h || 3}`, maxHeight: 320 }}>
      <img src={url || m.thumb} className={cn('h-full w-full object-cover transition', !url && 'scale-105 blur-md')} alt="" />
    </button>)
  if (m.kind === 'video') return <VideoView m={m} url={url} load={load} loading={loading} />
  return <VoiceView m={m} url={url} load={load} loading={loading} />
}
function VideoView({ m, url, load, loading }: { m: Media; url?: string; load: () => Promise<string | undefined>; loading: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  return (
    <div data-media="video" className="relative overflow-hidden rounded-[18px] bg-black" style={{ width: 230, aspectRatio: `${m.w || 9} / ${m.h || 16}`, maxHeight: 340 }}>
      {url ? <video ref={ref} src={url} className="h-full w-full object-contain" controls playsInline autoPlay /> : (<button onClick={() => void load()} className="absolute inset-0">
        {m.thumb && <img src={m.thumb} className="h-full w-full object-cover opacity-80" alt="" />}
        <span className="absolute inset-0 grid place-items-center"><span className="grid h-14 w-14 place-items-center rounded-full bg-black/55 text-white backdrop-blur">{loading ? <Loader2 className="animate-spin" /> : <Play size={26} fill="currentColor" />}</span></span>
        <span className="num absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">{fmtDur(m.dur ?? 0)}</span>
      </button>)}
    </div>)
}
function VoiceView({ m, url, load, loading }: { m: Media; url?: string; load: () => Promise<string | undefined>; loading: boolean }) {
  const a = useRef<HTMLAudioElement | null>(null); const [playing, setPlaying] = useState(false); const [t, setT] = useState(0)
  const bars = useRef([...Array(28)].map((_, i) => 0.3 + Math.abs(Math.sin(i * 1.7 + (m.chunks[0]?.charCodeAt(2) ?? 3))) * 0.7)).current
  const toggle = async () => {
    const u = url || (await load()); if (!u) return
    if (!a.current) { a.current = new Audio(u); a.current.ontimeupdate = () => setT(a.current!.currentTime); a.current.onended = () => { setPlaying(false); setT(0) } }
    if (playing) { a.current.pause(); setPlaying(false) } else { await a.current.play().catch(() => toast('Can’t play this voice note here')); setPlaying(true) }
  }
  const frac = m.dur ? t / m.dur : 0
  return (
    <div data-media="voice" className="flex w-[220px] items-center gap-2 px-1 py-1">
      <button aria-label={playing ? 'Pause' : 'Play'} onClick={toggle} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/90 text-black">{loading ? <Loader2 size={18} className="animate-spin" /> : playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}</button>
      <div className="flex h-8 flex-1 items-center gap-[2px]">{bars.map((h, i) => <span key={i} className="flex-1 rounded-full" style={{ height: `${h * 100}%`, background: 'currentColor', opacity: i / bars.length <= frac ? 1 : 0.4 }} />)}</div>
      <span className="num w-9 shrink-0 text-right text-[11px] opacity-80">{fmtDur(playing ? t : m.dur ?? 0)}</span>
    </div>)
}

export function Lightbox({ url, onClose }: { url: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  usePhotoZoom(ref, { active: !!url, zoom: true, canSwipe: false, onDismiss: onClose })
  return <AnimatePresence>{url && (
    <motion.div className="fixed inset-0 z-[60]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div ref={ref} data-lightbox className="absolute inset-0 text-white" style={{ background: '#000', touchAction: 'none' }}>
        <div data-zoom-target className="flex h-full w-full items-center justify-center"><img src={url} className="max-h-full max-w-full object-contain" alt="" draggable={false} /></div>
        <button aria-label="Close" onClick={(e) => { e.stopPropagation(); onClose() }} className="absolute right-4 top-[max(16px,env(safe-area-inset-top))] z-10 grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white"><X /></button>
      </div>
    </motion.div>
  )}</AnimatePresence>
}

/** Composer: + (photo / video / camera), auto-growing text, mic (tap to record, or hold and release to send) or send. */
export function Composer({ onSend, onFile, onVoice, placeholder = 'Message', allowVideo = true, allowVoice = true, busy, above, focusKey, onType }: { onType?: (text: string) => void; onSend: (t: string) => Promise<void> | void; onFile?: (f: File, kind: 'image' | 'video') => void; onVoice?: (v: { bytes: Uint8Array; mime: string; dur: number }) => void; placeholder?: string; allowVideo?: boolean; allowVoice?: boolean; busy?: string | null; above?: ReactNode; focusKey?: string }) {
  const [text, setText] = useState(''); const [plus, setPlus] = useState(false); const ta = useRef<HTMLTextAreaElement>(null)
  const img = useRef<HTMLInputElement>(null); const vid = useRef<HTMLInputElement>(null); const cam = useRef<HTMLInputElement>(null)
  const rec = useRef<VoiceRecorder | null>(null); const [recording, setRecording] = useState<number | null>(null); const [now, setNow] = useState(Date.now()); const down = useRef(0)
  useEffect(() => { if (recording == null) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [recording])
  useEffect(() => { const el = ta.current; if (!el) return; el.style.height = 'auto'; el.style.height = Math.min(140, el.scrollHeight) + 'px' }, [text])
  // focus the text box when a reply is picked (focusKey changes)
  useEffect(() => { if (focusKey) ta.current?.focus() }, [focusKey])
  const send = async () => { const t = text.trim(); if (!t) return; setText(''); onType?.(''); await onSend(t); ta.current?.focus() }
  const startRec = async () => { try { rec.current = new VoiceRecorder(); await rec.current.start(); setRecording(Date.now()); setNow(Date.now()) } catch { toast('Allow the microphone to record a voice note'); rec.current = null } }
  const stopRec = async (sendIt: boolean) => { const r = rec.current; rec.current = null; setRecording(null); if (!r) return; if (!sendIt) { r.cancel(); return } const v = await r.stop(); if (v) onVoice?.(v); else toast('Too short, hold a little longer') }
  useEffect(() => { if (recording != null && now - recording > 120_000) void stopRec(true) }, [now])
  const pick = (k: 'image' | 'video') => (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile?.(f, f.type.startsWith('video/') ? 'video' : k) }
  if (recording != null) return (
    <div data-recording className="flex items-center gap-2 rounded-[28px] bg-card p-1.5 ring-1 ring-border">
      <button aria-label="Cancel recording" onClick={() => stopRec(false)} className="grid h-11 w-11 place-items-center rounded-full bg-secondary text-[var(--move)]"><Trash2 size={18} /></button>
      <span className="relative ml-1 flex h-3 w-3"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500/70" /><span className="relative inline-flex h-3 w-3 rounded-full bg-red-500" /></span>
      <span className="num flex-1 text-[15px] font-semibold">{fmtDur((now - recording) / 1000)}<span className="ml-2 text-[12px] font-normal text-muted-foreground">Recording…</span></span>
      <button aria-label="Send voice note" data-voice-send onClick={() => stopRec(true)} className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-[var(--move)] to-[var(--move-2)] text-white"><SendHorizontal size={18} /></button>
    </div>)
  return (
    <div className="relative">
      {busy && <div data-uploading className="mb-1.5 flex items-center gap-2 px-2 text-[12px] text-muted-foreground"><Loader2 size={13} className="animate-spin" />{busy}</div>}
      {above}
      <AnimatePresence>{plus && (<motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="absolute bottom-full left-0 mb-2 flex gap-2 rounded-[22px] bg-popover p-2 shadow-xl ring-1 ring-border" data-plus-menu>
        {([[<ImageIcon size={20} />, 'Photo', () => img.current?.click()], ...(allowVideo ? [[<Video size={20} />, 'Video', () => vid.current?.click()]] : []), [<Camera size={20} />, 'Camera', () => cam.current?.click()]] as [ReactNode, string, () => void][]).map(([ic, l, f]) => (
          <button key={l} onClick={() => { setPlus(false); f() }} className="flex w-16 flex-col items-center gap-1 rounded-2xl py-2 text-[11.5px] font-semibold hover:bg-secondary"><span className="grid h-10 w-10 place-items-center rounded-full bg-secondary">{ic}</span>{l}</button>))}
      </motion.div>)}</AnimatePresence>
      <input ref={img} type="file" accept={allowVideo ? 'image/*,video/*' : 'image/*'} className="hidden" onChange={pick('image')} data-file-input />
      <input ref={vid} type="file" accept="video/*" className="hidden" onChange={pick('video')} />
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick('image')} />
      <div className="flex items-end gap-1.5 rounded-[28px] bg-card p-1.5 ring-1 ring-border">
        {onFile && <button aria-label="Add photo or video" data-plus onClick={() => setPlus(!plus)} className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-full bg-secondary transition', plus && 'rotate-45')}><Plus size={22} /></button>}
        <textarea ref={ta} data-composer rows={1} value={text} dir="auto" onChange={(e) => { setText(e.target.value); onType?.(e.target.value) }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); void send() } }} placeholder={placeholder} className="max-h-[140px] min-h-[44px] flex-1 resize-none bg-transparent px-2 py-2.5 text-[16px] leading-snug outline-none placeholder:text-muted-foreground" />
        {text.trim() || !allowVoice || !onVoice
          ? <button aria-label="Send" data-send onClick={send} disabled={!text.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--move)] to-[var(--move-2)] text-white disabled:opacity-40"><SendHorizontal size={19} /></button>
          : <button aria-label="Record voice note" data-mic onPointerDown={() => { down.current = Date.now(); void startRec(); window.addEventListener('pointerup', () => { if (Date.now() - down.current > 450) void stopRec(true) }, { once: true }) }} className="grid h-11 w-11 shrink-0 touch-none place-items-center rounded-full bg-foreground text-background"><Mic size={20} /></button>}
      </div>
    </div>
  )
}

/** WhatsApp-style "typing" bubble: three dots bouncing in an incoming bubble. */
export function TypingBubble() {
  return (
    <div className="mt-1 flex justify-start" data-typing-bubble>
      <div className="flex items-center gap-1 rounded-[22px] rounded-bl-md bg-card px-4 py-3 shadow-sm">
        {[0, 1, 2].map((i) => <motion.span key={i} className="h-2 w-2 rounded-full bg-muted-foreground" animate={{ y: [0, -4, 0], opacity: [0.45, 1, 0.45] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />)}
      </div>
    </div>
  )
}
