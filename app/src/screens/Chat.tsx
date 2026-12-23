// Partner / family 1:1 chat (#/dm?c=<partner code>): text, photos, videos, voice notes, kisses and nudges.
// Round 8: long-press a message for emoji reactions, reply, copy or delete (own only); swipe a message right to
// reply; per-chat mute (no push, no in-app notification) and disappearing messages (Off / 1h / 12h / 1d / 1w).
import { feedback } from '@/lib/feedback'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion'
import { Images, Camera, UserRound, BookHeart, Bell, BellOff, Timer, Reply as ReplyIcon, Copy, Trash2, X, Ban, Check } from 'lucide-react'
import { ChatShell, MessageList, Bubble, DayDivider, MediaView, Composer, TypingBubble, isRtl, timeOf } from '@/components/chat'
import { KissIcon } from '@/components/currency'
import { openViewer } from '@/lib/viewer'
import { spaceBlobUrl } from '@/lib/spaces'
import { PeerAvatar, trainingOf, useNow } from '@/components/peer-avatar'
import { Sheet } from '@/components/ui'
import { Fx } from '@/components/fx'
import { useRoute, go, toast } from '@/lib/app'
import { useStoreVersion } from '@/lib/hooks'
import { locOn } from '@/lib/live'
import { openSheet } from '@/lib/sheets'
import { prepImage, prepVideo } from '@/lib/media'
import { scan, type Space } from '@/lib/together'
import { canonCode } from '@/lib/crypto'
import { cn } from '@/lib/utils'
import { DISAPPEAR, deleteMsg, disappearLabel, dmSpace, isMuted, markRead, react, sendKiss, sendMedia, sendMsg, sendNudge, setDisappear, setMuted, sweepExpired, useFastSync, usePeer, useThread, useTyping, useChatPresence, loadOlderDm, hasMoreDm, noteTyping, stopTyping, type Msg, type Reaction } from '@/lib/peers'

/** Quick reactions offered on long-press (WhatsApp-style). */
const QUICK_EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '💪']

export default function Chat() {
  useStoreVersion()
  const route = useRoute(); const code = route.q.get('c'); const peer = usePeer(code); const th = useThread(code)
  const [sp, setSp] = useState<Space>(); const [busy, setBusy] = useState<string | null>(null); const [media, setMedia] = useState(false)
  const [reply, setReply] = useState<Msg | null>(null); const [act, setAct] = useState<Msg | null>(null); const [timerOpen, setTimerOpen] = useState(false)
  // the message under the action sheet was deleted or ran out: close the sheet
  useEffect(() => { if (act && !th.msgs.some((x) => x.id === act.id && !x.deletedAt)) setAct(null) }, [th.msgs, act])
  useEffect(() => { if (reply && !th.msgs.some((x) => x.id === reply.id && !x.deletedAt)) setReply(null) }, [th.msgs, reply])
  const [flash, setFlash] = useState<string | null>(null)
  const openAlbum = (url: string, m: Msg['media'], origin: DOMRect) => {
    const imgs = th.msgs.filter((x) => x.media?.kind === 'image' && x.media)
    const items = imgs.map((x) => ({ full: x.media === m ? url : undefined, thumb: x.media!.thumb, name: x.from === th.me ? 'You' : x.name, at: x.at, resolve: () => sp && x.media ? spaceBlobUrl(sp, x.media.chunks, x.media.mime) : Promise.resolve(undefined) }))
    openViewer(items.length ? items : [{ full: url, name: peer?.name, at: '' }], Math.max(0, imgs.findIndex((x) => x.media === m)), origin)
  }
  useEffect(() => { if (code) void dmSpace(code).then((s) => { setSp(s); return scan() }) }, [code])
  useFastSync()
  useChatPresence(code); const typing = useTyping(code)
  // re-check every 30 s so disappearing messages leave on time, and remove my own that ran out
  const tick = useNow(30_000)
  useEffect(() => { if (code && th.disappear) void sweepExpired(code) }, [code, tick, th.disappear])
  useEffect(() => { if (code && th.unread && document.visibilityState === 'visible') void markRead(code).catch(() => {}) }, [th.unread, code])
  const s = peer?.share; const tr = trainingOf(s); const now = useNow(tr ? 1000 : 60_000)
  const first = (peer?.name || 'Chat').split(' ')[0]
  const muted = code ? isMuted(code) : false
  const back = () => (history.length > 1 ? history.back() : go('today'))
  const lastMine = [...th.msgs].reverse().find((m) => m.from === th.me && m.kind !== 'event')
  const run = async (label: string, f: () => Promise<unknown>) => { setBusy(label); try { await f(); feedback('send') } catch (e) { feedback('error'); toast((e as Error).message) } finally { setBusy(null) } }
  const withReply = () => { const r = reply; setReply(null); return { reply: r } }
  const onFile = (f: File, kind: 'image' | 'video') => code && run(kind === 'video' ? 'Preparing video…' : 'Sending photo…', async () => {
    if (kind === 'video') { const v = await prepVideo(f, (p) => setBusy(`Shrinking video… ${Math.round(p * 100)}%`)); await sendMedia(code, { kind: 'video', ...v }, undefined, (p) => setBusy(`Uploading video… ${Math.round(p * 100)}%`)) }
    else { const im = await prepImage(f); await sendMedia(code, { kind: 'image', ...im }, undefined, (p) => setBusy(`Sending photo… ${Math.round(p * 100)}%`)) }
  })
  const allMedia = useMemo(() => th.msgs.filter((m) => m.media && !m.deletedAt), [th.msgs])
  const subtitle = typing ? <span className="font-semibold text-[var(--fuel)]" data-typing>typing…</span>
    : tr ? <span className="font-semibold text-[var(--train)]">Training now · {Math.floor((now - Date.parse(tr.since)) / 60000)} min</span>
    : <span className="inline-flex items-center gap-1">{muted && <BellOff size={11} data-muted-badge />}{th.disappear > 0 && <Timer size={11} data-disappear-badge />}{locOn() && s?.location?.now ? `${s.location.now === 'home' ? 'At home' : s.location.now === 'office' ? 'At the office' : 'Out'}` : peer?.couple ? 'Your partner' : 'Family'}</span>
  const menu = code ? [
    { icon: <Images size={22} />, label: 'Media & files', sub: `${allMedia.length} photos, videos and voice notes`, onClick: () => setMedia(true) },
    { icon: <BookHeart size={22} />, label: 'Memories', sub: 'Your shared days, photos and moments', onClick: () => go(`memories?s=${encodeURIComponent('dm:' + code)}`) },
    { icon: <UserRound size={22} />, label: `${first}’s profile`, sub: 'Streaks, training and what they share', onClick: () => openSheet({ kind: 'person', code }) },
    { icon: muted ? <Bell size={22} /> : <BellOff size={22} />, label: muted ? 'Unmute' : 'Mute', sub: muted ? 'Muted: no notifications from this chat' : 'No push or in-app notifications from this chat', onClick: () => run('', async () => { await setMuted(code, !muted); toast(muted ? 'Chat unmuted' : `Muted. ${first} won’t notify you`) }) },
    { icon: <Timer size={22} />, label: 'Disappearing messages', sub: th.disappear ? `On · ${disappearLabel(th.disappear)}` : 'Off', onClick: () => setTimerOpen(true) },
    ...(peer?.couple ? [{ icon: <KissIcon size={26} />, label: 'Send a kiss', tone: '#ff3b77', onClick: () => run('Sending…', () => sendKiss(code)) }] : []),
    { icon: <Camera size={22} />, label: 'Nudge', onClick: () => run('Sending…', async () => { await sendNudge(code); toast(`${first} got a nudge 👋`) }) },
  ] : []
  const jump = (id: string) => { const el = document.querySelector(`[data-msg-id="${CSS.escape(id)}"]`); if (!el) { toast('That message is gone'); return } el.scrollIntoView({ block: 'center', behavior: 'smooth' }); setFlash(id); setTimeout(() => setFlash(null), 1200) }
  const replyBar = reply && (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mb-1.5 flex items-center gap-2 rounded-2xl bg-card px-3 py-2 ring-1 ring-border" data-reply-bar={reply.id}>
      <ReplyIcon size={16} className="shrink-0 text-[var(--move)]" />
      <div className="min-w-0 flex-1 border-l-[3px] border-[var(--move)] pl-2"><div className="text-[12px] font-bold text-[var(--move)]">{reply.from === th.me ? 'You' : reply.name}</div><div className="truncate text-[12.5px] text-muted-foreground">{snippet(reply)}</div></div>
      <button aria-label="Cancel reply" data-reply-cancel onClick={() => setReply(null)} className="grid h-7 w-7 place-items-center rounded-full bg-secondary"><X size={14} /></button>
    </motion.div>)
  return (
    <ChatShell onBack={back} onPillClick={() => code && openSheet({ kind: 'person', code })} avatar={<PeerAvatar s={s} size={36} showTimer={false} />} title={peer?.name ?? 'Chat'} subtitle={subtitle} menu={menu}
      composer={<Composer busy={busy} above={replyBar} onType={(t) => { if (code) noteTyping(code, t) }} focusKey={reply?.id} placeholder={`Message ${first}`} onSend={async (t) => { if (code) stopTyping(code); if (code) await run('', () => sendMsg(code, { kind: 'text', text: t }, withReply())) }} onFile={onFile} onVoice={(v) => code && run('Sending voice note…', () => sendMedia(code, { kind: 'voice', ...v }))} />}>
      <MessageList dep={th.msgs.length + (typing ? 0.5 : 0)}>
        {th.disappear > 0 && <div className="my-2 flex justify-center" data-disappear-note><button onClick={() => setTimerOpen(true)} className="flex items-center gap-1.5 rounded-full bg-secondary/80 px-3 py-1 text-[11.5px] text-muted-foreground"><Timer size={12} />New messages disappear after {disappearLabel(th.disappear)}. Memories stay.</button></div>}
        {!th.msgs.length && <div className="mt-16 flex flex-col items-center text-center text-muted-foreground"><Fx name="link" size={72} /><div className="mt-3 text-[16px] font-semibold text-foreground">Say hi to {first}</div><div className="mt-1 max-w-[260px] text-[13px]">Messages, photos and voice notes stay between the two of you.</div></div>}
        {th.msgs.map((m, i) => { const prev = th.msgs[i - 1]; const mine = m.from === th.me; const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString()
          return <div key={m.id} data-msg-id={m.id} className={cn('rounded-2xl transition-colors duration-500', flash === m.id && 'bg-[var(--move)]/15')}>{newDay && <DayDivider at={m.at} />}<Row m={m} me={th.me} mine={mine} tail={!prev || prev.from !== m.from || newDay || prev.kind === 'event'} sp={sp} onOpen={openAlbum} status={m === lastMine && !m.deletedAt ? (th.theirRead >= m.at ? 'Seen' : 'Sent') : undefined} drive={!!th.drive[m.id]} reactions={th.reactions[m.id]} onAction={() => { feedback('open'); setAct(m) }} onReply={() => { feedback('tap'); setReply(m) }} onJump={jump} /></div> })}
        {typing && <TypingBubble />}
      </MessageList>
      <ActionSheet m={act} mine={!!act && act.from === th.me} myReaction={act ? th.reactions[act.id]?.find((r) => canonCode(r.code) === canonCode(th.me))?.emoji : undefined} onClose={() => setAct(null)}
        onReact={(e) => { const m = act; setAct(null); if (m && code) void react(code, m.id, e).catch((x) => toast((x as Error).message)) }}
        onReply={() => { setReply(act); setAct(null) }}
        onCopy={() => { const t = act?.text; setAct(null); if (t) void navigator.clipboard?.writeText(t).then(() => toast('Copied'), () => toast('Couldn’t copy')) }}
        onDelete={() => { const m = act; setAct(null); if (m && code) void run('Deleting…', () => deleteMsg(code, m)) }} />
      <Sheet open={timerOpen} onClose={() => setTimerOpen(false)} title={<span className="flex items-center gap-2"><Timer size={20} />Disappearing messages</span>}>
        <div className="pb-4" data-disappear-sheet>
          <p className="text-[13px] text-muted-foreground">New messages from both of you vanish after the time you pick. Memories you save are kept. {th.disappearBy?.name && th.disappear ? `${th.disappearBy.by === th.me ? 'You' : th.disappearBy.name} turned it on.` : ''}</p>
          <div className="mt-3 divide-y divide-border overflow-hidden rounded-[22px] bg-secondary/50">
            {DISAPPEAR.map((d) => (
              <button key={d.sec} data-disappear={d.sec} onClick={() => { setTimerOpen(false); if (code && d.sec !== th.disappear) void run('', async () => { await setDisappear(code, d.sec); toast(d.sec ? `Messages now disappear after ${d.label}` : 'Disappearing messages off') }) }} className="flex w-full items-center justify-between px-4 py-3 text-left text-[15px] font-semibold">
                {d.label}{d.sec === th.disappear && <Check size={18} className="text-[var(--move)]" />}
              </button>))}
          </div>
        </div>
      </Sheet>
      <Sheet open={media} onClose={() => setMedia(false)} tall title={<span className="flex items-center gap-2"><Images size={20} />Media & files</span>}>
        <div className="grid grid-cols-3 gap-1.5 pb-4" data-media-grid>{allMedia.filter((m) => m.media!.kind !== 'voice').map((m) => <div key={m.id} className="aspect-square overflow-hidden rounded-xl bg-secondary [&_button]:!h-full [&_button]:!w-full"><MediaView sp={sp} m={m.media!} onOpen={openAlbum} /></div>)}</div>
        {allMedia.some((m) => m.media!.kind === 'voice') && <div className="space-y-2 pb-4"><div className="text-[12.5px] font-semibold text-muted-foreground">Voice notes</div>{allMedia.filter((m) => m.media!.kind === 'voice').map((m) => <div key={m.id} className="flex items-center gap-2 rounded-2xl bg-card px-2 ring-1 ring-border"><MediaView sp={sp} m={m.media!} /><span className="text-[11px] text-muted-foreground">{m.name} · {timeOf(m.at)}</span></div>)}</div>}
        {!allMedia.length && <div className="py-10 text-center text-[13px] text-muted-foreground">Photos, videos and voice notes you share show up here.</div>}
      </Sheet>
    </ChatShell>
  )
}

const snippet = (m: { kind: Msg['kind']; text?: string; media?: Msg['media'] | string }) => {
  const mk = typeof m.media === 'string' ? m.media : m.media?.kind
  if (m.kind === 'kiss') return 'Kiss'
  if (m.kind === 'nudge') return 'Nudge 👋'
  if (mk === 'voice') return '🎤 Voice note'
  if (mk === 'video') return `🎬 ${m.text || 'Video'}`
  if (mk === 'image') return `📷 ${m.text || 'Photo'}`
  return m.text || 'Message'
}

/** Long-press menu: emoji bar on top, then Reply / Copy / Delete (own only). */
function ActionSheet({ m, mine, myReaction, onClose, onReact, onReply, onCopy, onDelete }: { m: Msg | null; mine: boolean; myReaction?: string; onClose: () => void; onReact: (e: string | null) => void; onReply: () => void; onCopy: () => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false)
  // the long-press ends with a pointer-up + click right where the backdrop now is; ignore that first click
  const opened = useRef(0)
  useEffect(() => { setConfirm(false); opened.current = Date.now() }, [m?.id])
  useEffect(() => { if (!m) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [m, onClose])
  return (
    <AnimatePresence>{m && (
      <motion.div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/45 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} onClick={() => { if (Date.now() - opened.current > 450) onClose() }} data-msg-actions={m.id}>
        <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }} className="mx-3 mb-[max(14px,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
          {!m.deletedAt && m.kind !== 'event' && <div className="mx-auto mb-2 flex w-fit items-center gap-0.5 rounded-full bg-popover px-2 py-1.5 shadow-2xl ring-1 ring-border" data-emoji-bar>
            {QUICK_EMOJI.map((e, i) => (
              <motion.button key={e} initial={{ scale: 0.3, y: 10 }} animate={{ scale: 1, y: 0 }} transition={{ delay: i * 0.025, type: 'spring', stiffness: 500, damping: 22 }} whileTap={{ scale: 1.35 }} data-emoji={e}
                onClick={() => onReact(myReaction === e ? null : e)} className={cn('grid h-10 w-10 place-items-center rounded-full text-[24px]', myReaction === e && 'bg-[var(--move)]/25')}>{e}</motion.button>))}
          </div>}
          <div className="overflow-hidden rounded-[22px] bg-popover shadow-2xl ring-1 ring-border">
            <div className="truncate border-b border-border px-4 py-2.5 text-[12.5px] text-muted-foreground">{m.deletedAt ? 'Deleted message' : snippet(m)}</div>
            {!m.deletedAt && m.kind !== 'event' && <Act icon={<ReplyIcon size={18} />} label="Reply" k="reply" onClick={onReply} />}
            {!!m.text && !m.deletedAt && m.kind === 'text' && <Act icon={<Copy size={18} />} label="Copy" k="copy" onClick={onCopy} />}
            {mine && !m.deletedAt && m.kind !== 'event' && (confirm
              ? <Act icon={<Trash2 size={18} />} label={m.media ? `Delete this ${m.media.kind === 'voice' ? 'voice note' : m.media.kind === 'video' ? 'video' : 'photo'} for everyone` : 'Delete for everyone'} k="delete-confirm" danger onClick={onDelete} />
              : <Act icon={<Trash2 size={18} />} label="Delete" k="delete" danger onClick={() => setConfirm(true)} />)}
          </div>
        </motion.div>
      </motion.div>)}
    </AnimatePresence>
  )
}
function Act({ icon, label, k, onClick, danger }: { icon: React.ReactNode; label: string; k: string; onClick: () => void; danger?: boolean }) {
  return <button data-act={k} onClick={onClick} className={cn('flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] font-semibold active:bg-secondary', danger && 'text-destructive')}>{icon}{label}</button>
}

/** Swipe right to reply; long-press (or right-click) for reactions and actions. */
function Gesture({ children, onReply, onAction, enabled }: { children: React.ReactNode; onReply: () => void; onAction: () => void; enabled: boolean }) {
  const x = useMotionValue(0); const hint = useTransform(x, [0, 56], [0, 1]); const hintX = useTransform(x, [0, 56], [-18, 6])
  const press = useRef<{ t: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)
  const fired = useRef(false)
  const cancel = () => { if (press.current) clearTimeout(press.current.t); press.current = null }
  if (!enabled) return <>{children}</>
  return (
    <div className="relative"
      // capture phase: the drag layer underneath stops these from bubbling
      onPointerDownCapture={(e) => { fired.current = false; cancel(); const t = setTimeout(() => { fired.current = true; press.current = null; onAction() }, 450); press.current = { t, x: e.clientX, y: e.clientY } }}
      onPointerMoveCapture={(e) => { const p = press.current; if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) cancel() }}
      onPointerUpCapture={cancel} onPointerCancelCapture={cancel} onContextMenu={(e) => { e.preventDefault(); cancel(); onAction() }}
      onClickCapture={(e) => { if (fired.current) { e.stopPropagation(); e.preventDefault(); fired.current = false } }}>
      <motion.span style={{ opacity: hint, x: hintX }} className="pointer-events-none absolute left-0 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-secondary text-foreground"><ReplyIcon size={16} /></motion.span>
      <motion.div style={{ x, touchAction: 'pan-y' }} drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0, right: 0.55 }} dragSnapToOrigin
        onDragStart={cancel} onDragEnd={(_, info) => { if (info.offset.x > 56) onReply() }}
        className="select-none [-webkit-touch-callout:none]" data-gesture>
        {children}
      </motion.div>
    </div>
  )
}

function Reactions({ list, me, mine }: { list?: Reaction[]; me: string; mine: boolean }) {
  if (!list?.length) return null
  const groups = Object.entries(list.reduce((a, r) => { (a[r.emoji] ??= []).push(r); return a }, {} as Record<string, Reaction[]>))
  return (
    <div className={cn('-mt-2 mb-1 flex px-2', mine ? 'justify-end' : 'justify-start')} data-reactions>
      <motion.div initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 20 }} className="relative z-[1] flex items-center gap-0.5 rounded-full bg-card px-1.5 py-0.5 text-[14px] shadow-md ring-2 ring-background">
        {groups.map(([e, rs]) => <span key={e} data-reaction={e} data-reaction-mine={rs.some((r) => canonCode(r.code) === canonCode(me)) ? '1' : undefined} title={rs.map((r) => r.name || '').join(', ')}>{e}</span>)}
        {list.length > 1 && <span className="num pl-0.5 text-[11px] font-bold text-muted-foreground">{list.length}</span>}
      </motion.div>
    </div>
  )
}

function Quote({ r, me, mine, onJump }: { r: NonNullable<Msg['reply']>; me: string; mine: boolean; onJump: (id: string) => void }) {
  return (
    <button type="button" data-quote={r.id} onClick={(e) => { e.stopPropagation(); onJump(r.id) }} className={cn('mb-1 block w-full min-w-[140px] rounded-xl border-l-[3px] px-2 py-1 text-left', mine ? 'border-white/80 bg-black/15' : 'border-[var(--move)] bg-secondary')}>
      <div className={cn('text-[11.5px] font-bold', mine ? 'text-white' : 'text-[var(--move)]')}>{canonCode(r.from) === canonCode(me) ? 'You' : r.name}</div>
      <div className={cn('line-clamp-2 text-[12.5px]', mine ? 'text-white/85' : 'text-muted-foreground')}>{snippet({ kind: r.kind, text: r.text, media: r.media })}</div>
    </button>
  )
}

function Row({ m, me, mine, tail, sp, onOpen, status, drive, reactions, onAction, onReply, onJump }: { m: Msg; me: string; mine: boolean; tail: boolean; sp?: Space; onOpen: (u: string, media: NonNullable<Msg['media']>, origin: DOMRect) => void; status?: string; drive?: boolean; reactions?: Reaction[]; onAction: () => void; onReply: () => void; onJump: (id: string) => void }) {
  if (m.kind === 'event') return (
    <div className="my-2 flex justify-center" data-event-msg>
      <span className="flex items-center gap-1.5 rounded-full bg-secondary/80 px-3 py-1 text-[11.5px] text-muted-foreground"><Timer size={12} />{mine ? 'You' : m.name} {m.text} · {timeOf(m.at)}</span>
    </div>)
  if (m.deletedAt) return (
    <div className={cn('flex', mine ? 'justify-end' : 'justify-start', tail ? 'mt-2' : 'mt-0.5')} data-deleted-msg={m.id}>
      <Gesture enabled={false} onReply={onReply} onAction={onAction}>
        <div className="flex items-center gap-1.5 rounded-[22px] border border-dashed border-border px-3.5 py-2 text-[13.5px] italic text-muted-foreground">
          <Ban size={14} />{mine ? 'You deleted this message' : 'Deleted'} ({timeOf(m.deletedAt)})
        </div>
      </Gesture>
    </div>)
  if (m.kind === 'kiss') return (
    <Gesture enabled onReply={onReply} onAction={onAction}>
      <div className="my-3 flex flex-col items-center" data-kiss-msg>
        {m.reply && <div className="mb-1 w-48"><Quote r={m.reply} me={me} mine={false} onJump={onJump} /></div>}
        <motion.div initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 12 }}><KissIcon size={60} glow /></motion.div>
        <div className="mt-1 text-[12px] text-muted-foreground">{mine ? 'You sent a kiss' : `${m.name} sent you a kiss`} · {timeOf(m.at)}</div>
        <Reactions list={reactions} me={me} mine={false} />
      </div>
    </Gesture>)
  if (m.kind === 'nudge') return (
    <Gesture enabled onReply={onReply} onAction={onAction}>
      <div className="my-3 flex flex-col items-center" data-nudge-msg>
        <div className="flex items-center gap-2 rounded-full bg-secondary/80 py-1.5 pl-2 pr-3 text-[12.5px]"><span className="text-[18px] leading-none">👋</span>{mine ? 'You nudged them' : <>{m.name} nudged you · your move<button onClick={() => go('train')} className="ml-1 rounded-full bg-[var(--move)] px-2 py-0.5 text-[11.5px] font-bold text-white">Let’s go</button></>}<span className="text-muted-foreground"> · {timeOf(m.at)}</span></div>
        <div className="mt-2"><Reactions list={reactions} me={me} mine={false} /></div>
      </div>
    </Gesture>)
  return (
    <Gesture enabled onReply={onReply} onAction={onAction}>
      <Bubble mine={mine} at={m.at} tail={tail} status={status} wide={!!m.media && m.media.kind !== 'voice'}>
        {m.reply && <div className={m.media && m.media.kind !== 'voice' ? 'px-1 pt-1' : ''}><Quote r={m.reply} me={me} mine={mine} onJump={onJump} /></div>}
        {m.media && <MediaView sp={sp} m={m.media} onOpen={onOpen} />}
        {m.text && <div dir={isRtl(m.text) ? 'rtl' : 'auto'} className={m.media ? 'px-2 pt-1' : 'whitespace-pre-wrap break-words'}>{m.text}</div>}
        {m.exp && <Timer size={10} className={cn('absolute bottom-2', mine ? 'left-2 text-white/70' : 'left-2 text-muted-foreground')} aria-label="Disappearing" />}
        {drive && <span className="sr-only">Saved to Drive</span>}
      </Bubble>
      <Reactions list={reactions} me={me} mine={mine} />
    </Gesture>)
}
