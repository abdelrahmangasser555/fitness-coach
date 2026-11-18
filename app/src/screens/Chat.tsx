// Partner / family 1:1 chat (#/dm?c=<partner code>): text, photos, videos, voice notes, kisses and nudges.
import { feedback } from '@/lib/feedback'
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Images, Heart, Camera, UserRound, BookHeart } from 'lucide-react'
import { ChatShell, MessageList, Bubble, DayDivider, MediaView, Composer, isRtl, timeOf } from '@/components/chat'
import { openViewer } from '@/lib/viewer'
import { spaceBlobUrl } from '@/lib/spaces'
import { PeerAvatar, trainingOf, useNow } from '@/components/peer-avatar'
import { Sheet } from '@/components/ui'
import { Fx } from '@/components/fx'
import { useRoute, go, toast } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { prepImage, prepVideo } from '@/lib/media'
import { scan, type Space } from '@/lib/together'
import { dmSpace, markRead, sendKiss, sendMedia, sendMsg, sendNudge, useFastSync, usePeer, useThread, type Msg } from '@/lib/peers'

export default function Chat() {
  const route = useRoute(); const code = route.q.get('c'); const peer = usePeer(code); const th = useThread(code)
  const [sp, setSp] = useState<Space>(); const [busy, setBusy] = useState<string | null>(null); const [media, setMedia] = useState(false)
  const openAlbum = (url: string, m: Msg['media'], origin: DOMRect) => {
    const imgs = th.msgs.filter((x) => x.media?.kind === 'image' && x.media)
    const items = imgs.map((x) => ({ full: x.media === m ? url : undefined, thumb: x.media!.thumb, name: x.from === th.me ? 'You' : x.name, at: x.at, resolve: () => sp && x.media ? spaceBlobUrl(sp, x.media.chunks, x.media.mime) : Promise.resolve(undefined) }))
    openViewer(items.length ? items : [{ full: url, name: peer?.name, at: '' }], Math.max(0, imgs.findIndex((x) => x.media === m)), origin)
  }
  useEffect(() => { if (code) void dmSpace(code).then((s) => { setSp(s); return scan() }) }, [code])
  useFastSync()
  useEffect(() => { if (code && th.unread && document.visibilityState === 'visible') void markRead(code).catch(() => {}) }, [th.unread, code])
  const s = peer?.share; const tr = trainingOf(s); const now = useNow(tr ? 1000 : 60_000)
  const first = (peer?.name || 'Chat').split(' ')[0]
  const back = () => (history.length > 1 ? history.back() : go('today'))
  const lastMine = [...th.msgs].reverse().find((m) => m.from === th.me)
  const run = async (label: string, f: () => Promise<unknown>) => { setBusy(label); try { await f(); feedback('send') } catch (e) { feedback('error'); toast((e as Error).message) } finally { setBusy(null) } }
  const onFile = (f: File, kind: 'image' | 'video') => code && run(kind === 'video' ? 'Preparing video…' : 'Sending photo…', async () => {
    if (kind === 'video') { const v = await prepVideo(f, (p) => setBusy(`Shrinking video… ${Math.round(p * 100)}%`)); await sendMedia(code, { kind: 'video', ...v }, undefined, (p) => setBusy(`Uploading video… ${Math.round(p * 100)}%`)) }
    else { const im = await prepImage(f); await sendMedia(code, { kind: 'image', ...im }, undefined, (p) => setBusy(`Sending photo… ${Math.round(p * 100)}%`)) }
  })
  const allMedia = useMemo(() => th.msgs.filter((m) => m.media), [th.msgs.length])
  const subtitle = tr ? <span className="font-semibold text-[var(--train)]">Training now · {Math.floor((now - Date.parse(tr.since)) / 60000)} min</span> : s?.location?.now ? `${s.location.now === 'home' ? 'At home' : s.location.now === 'office' ? 'At the office' : 'Out'}` : peer?.couple ? 'Your partner' : 'Family'
  const menu = code ? [
    { icon: <Images size={22} />, label: 'Media & files', sub: `${allMedia.length} photos, videos and voice notes`, onClick: () => setMedia(true) },
    { icon: <BookHeart size={22} />, label: 'Memories', sub: 'Your shared days, photos and moments', onClick: () => go(`memories?s=${encodeURIComponent('dm:' + code)}`) },
    { icon: <UserRound size={22} />, label: `${first}’s profile`, sub: 'Streaks, training and what they share', onClick: () => openSheet({ kind: 'person', code }) },
    ...(peer?.couple ? [{ icon: <Heart size={22} />, label: 'Send a kiss', tone: '#ff3b77', onClick: () => run('Sending…', () => sendKiss(code)) }] : []),
    { icon: <Camera size={22} />, label: 'Nudge to snap', onClick: () => run('Sending…', async () => { await sendNudge(code); toast(`${first} got a nudge 📸`) }) },
  ] : []
  return (
    <ChatShell onBack={back} onPillClick={() => code && openSheet({ kind: 'person', code })} avatar={<PeerAvatar s={s} size={36} showTimer={false} />} title={peer?.name ?? 'Chat'} subtitle={subtitle} menu={menu}
      composer={<Composer busy={busy} placeholder={`Message ${first}`} onSend={async (t) => { if (code) await run('', () => sendMsg(code, { kind: 'text', text: t })) }} onFile={onFile} onVoice={(v) => code && run('Sending voice note…', () => sendMedia(code, { kind: 'voice', ...v }))} />}>
      <MessageList dep={th.msgs.length}>
        {!th.msgs.length && <div className="mt-16 flex flex-col items-center text-center text-muted-foreground"><Fx name="link" size={72} /><div className="mt-3 text-[16px] font-semibold text-foreground">Say hi to {first}</div><div className="mt-1 max-w-[260px] text-[13px]">Messages, photos and voice notes are end-to-end encrypted with a key only your two partner codes make.</div></div>}
        {th.msgs.map((m, i) => { const prev = th.msgs[i - 1]; const mine = m.from === th.me; const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString()
          return <div key={m.id}>{newDay && <DayDivider at={m.at} />}<Row m={m} mine={mine} tail={!prev || prev.from !== m.from || newDay} sp={sp} onOpen={openAlbum} status={m === lastMine ? (th.theirRead >= m.at ? 'Seen' : 'Sent') : undefined} drive={!!th.drive[m.id]} /></div> })}
      </MessageList>
      <Sheet open={media} onClose={() => setMedia(false)} tall title={<span className="flex items-center gap-2"><Images size={20} />Media & files</span>}>
        <div className="grid grid-cols-3 gap-1.5 pb-4" data-media-grid>{allMedia.filter((m) => m.media!.kind !== 'voice').map((m) => <div key={m.id} className="aspect-square overflow-hidden rounded-xl bg-secondary [&_button]:!h-full [&_button]:!w-full"><MediaView sp={sp} m={m.media!} onOpen={openAlbum} /></div>)}</div>
        {allMedia.some((m) => m.media!.kind === 'voice') && <div className="space-y-2 pb-4"><div className="text-[12.5px] font-semibold text-muted-foreground">Voice notes</div>{allMedia.filter((m) => m.media!.kind === 'voice').map((m) => <div key={m.id} className="flex items-center gap-2 rounded-2xl bg-card px-2 ring-1 ring-border"><MediaView sp={sp} m={m.media!} /><span className="text-[11px] text-muted-foreground">{m.name} · {timeOf(m.at)}</span></div>)}</div>}
        {!allMedia.length && <div className="py-10 text-center text-[13px] text-muted-foreground">Photos, videos and voice notes you share show up here.</div>}
      </Sheet>
    </ChatShell>
  )
}

function Row({ m, mine, tail, sp, onOpen, status, drive }: { m: Msg; mine: boolean; tail: boolean; sp?: Space; onOpen: (u: string, media: NonNullable<Msg['media']>, origin: DOMRect) => void; status?: string; drive?: boolean }) {
  if (m.kind === 'kiss') return (
    <div className="my-3 flex flex-col items-center" data-kiss-msg>
      <motion.div initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 12 }} className="text-[52px] leading-none">💋</motion.div>
      <div className="mt-1 text-[12px] text-muted-foreground">{mine ? 'You sent a kiss' : `${m.name} sent you a kiss`} · {timeOf(m.at)}</div>
    </div>)
  if (m.kind === 'nudge') return (
    <div className="my-3 flex justify-center" data-nudge-msg>
      <div className="flex items-center gap-2 rounded-full bg-secondary/80 py-1.5 pl-2 pr-3 text-[12.5px]"><Fx name="photo" size={22} />{mine ? 'You nudged them to snap' : <>{m.name} nudged you to snap<button onClick={() => openSheet({ kind: 'photo' })} className="ml-1 rounded-full bg-[var(--move)] px-2 py-0.5 text-[11.5px] font-bold text-white">Snap now</button></>}<span className="text-muted-foreground"> · {timeOf(m.at)}</span></div>
    </div>)
  return (
    <Bubble mine={mine} at={m.at} tail={tail} status={status} wide={!!m.media && m.media.kind !== 'voice'}>
      {m.media && <MediaView sp={sp} m={m.media} onOpen={onOpen} />}
      {m.text && <div dir={isRtl(m.text) ? 'rtl' : 'auto'} className={m.media ? 'px-2 pt-1' : 'whitespace-pre-wrap break-words'}>{m.text}</div>}
      {drive && <span className="sr-only">Saved to Drive</span>}
    </Bubble>)
}
