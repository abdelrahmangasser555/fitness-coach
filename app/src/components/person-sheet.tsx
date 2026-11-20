// Drawer for a partner, family or group member: who they are and what they're doing, Chat / Nudge (/ Kiss),
// their Points in this space with a day-by-day log of how they earned them (food and snap pictures only when they
// share them), streaks, a 5-week training calendar and the last messages between you.
import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MessageCircle, ChevronRight, Check, Mic, Image as ImageIcon, Video, Hand, Lock, EyeOff } from 'lucide-react'
import { Sheet } from './ui'
import { PointsLink } from './points-link'
import { KissIcon } from './currency'
import { Fx, type FxName } from './fx'
import { PeerAvatar, trainingOf, useHdAvatar, useNow } from './peer-avatar'
import { go, toast } from '@/lib/app'
import { locOn } from '@/lib/live'
import { openViewer } from '@/lib/viewer'
import { coachLabel, cn } from '@/lib/utils'
import { feedback } from '@/lib/feedback'
import { sendKiss, sendNudge, usePeer, useThread, type Msg, useTyping } from '@/lib/peers'
import { coupleSpaceSync, spaceBlobUrl, spaceSync, type Share, type SharedPic, type Space } from '@/lib/together'
import { useBoards, placeIn, type BoardKind } from '@/lib/boards'
import { itemOf, periodWindow, type PointEvent, type PointsConfig } from '@/lib/points'
import { PeriodMeta } from './points-system'
import { today } from '@/lib/model'
import { canonCode } from '@/lib/crypto'
import { Pts, PointsIcon } from './currency'
import type { ViewImage } from '@/lib/viewer'

const LOC: Record<string, [FxName, string]> = { home: ['home', 'At home'], office: ['office', 'At the office'], out: ['out', 'Out'] }
const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '')
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d` }
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function PersonSheet({ code, ctx, onClose }: { code: string | null; ctx?: { kind: BoardKind; code: string }; onClose: () => void }) {
  const peer = usePeer(code); const th = useThread(code); const typing = useTyping(code)
  const boards = useBoards()
  // the space this drawer is about: the one it was opened from, else the closest link (partner, family, group)
  const board = (ctx && boards.find((b) => b.kind === ctx.kind && canonCode(b.code) === canonCode(ctx.code))) || boards.find((b) => b.rows.some((r) => !r.me && code && canonCode(r.code) === canonCode(code)))
  const row = board?.rows.find((r) => code && canonCode(r.code) === canonCode(code))
  const s = row?.share ?? peer?.share; const hd = useHdAvatar(s)
  const [burst, setBurst] = useState(0); const [busy, setBusy] = useState<string | null>(null)
  const tr = trainingOf(s); const now = useNow(tr ? 1000 : 60_000)
  const first = (peer?.name || 'them').split(' ')[0]; const accent = peer?.couple ? 'var(--move)' : 'var(--violet)'
  const canChat = !!(peer?.couple || peer?.family || peer?.group)
  const act = async (k: 'kiss' | 'nudge') => {
    if (!peer || busy) return; setBusy(k)
    try { if (k === 'kiss') { await sendKiss(peer.code); setBurst((b) => b + 1); feedback('kiss'); toast(`Kiss sent to ${first}`) } else { await sendNudge(peer.code); feedback('nudge'); toast(`${first} got a nudge from you 👋`) } }
    catch (e) { feedback('error'); toast((e as Error).message) } finally { setBusy(null) }
  }
  const chat = () => { if (!peer) return; onClose(); go(`dm?c=${encodeURIComponent(peer.code)}`) }
  return (
    <Sheet open={!!code && !!peer} onClose={onClose} tall title={<span className="text-[15px] font-semibold text-muted-foreground">{board ? (board.kind === 'couple' ? 'Your partner' : board.title) : peer?.couple ? 'Your partner' : peer?.family ? 'Family' : 'Group'}</span>}>
      {peer && <div className="relative pb-3" data-person-sheet={peer.name}>
        {/* who + now */}
        <div className="flex items-center gap-4">
          <div className="relative">
            <button type="button" aria-label={`Photo of ${peer.name}`} onClick={(e) => { if (!hd && !s?.avatar) return; openViewer([{ full: hd || s?.avatar, thumb: s?.avatar, name: peer.name, at: s?.at }], 0, e.currentTarget.getBoundingClientRect()) }}><PeerAvatar s={s} size={84} ring={accent} flat /></button>
            <AnimatePresence>{burst > 0 && [...Array(8)].map((_, i) => <motion.span key={`${burst}-${i}`} className="pointer-events-none absolute left-8 top-6 text-[20px]" initial={{ opacity: 1, y: 0, x: 0, scale: 0.6 }} animate={{ opacity: 0, y: -100 - (i % 3) * 25, x: (i - 4) * 16, scale: 1.3 }} exit={{ opacity: 0 }} transition={{ duration: 1.3 }}>💗</motion.span>)}</AnimatePresence>
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[26px] font-extrabold leading-tight tracking-tight">{peer.name}</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground"><Fx name="app" size={16} />{coachLabel(s?.coachName)}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tr ? <span data-person-training className="flex items-center gap-1 rounded-full bg-[var(--train)] px-2.5 py-1 text-[12px] font-bold text-black"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-black" />Training · {tr.title || 'session'} · {Math.floor((now - Date.parse(tr.since)) / 60000)}m</span> : null}
              {locOn() && s?.location?.now && LOC[s.location.now] && <span className="flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[12px] font-semibold"><Fx name={LOC[s.location.now][0]} size={15} />{LOC[s.location.now][1]} · {hm(s.location.since)}</span>}
            </div>
          </div>
        </div>

        {/* actions */}
        {canChat && <div className={cn('mt-5 grid gap-2', peer.couple ? 'grid-cols-3' : 'grid-cols-2')}>
          <motion.button whileTap={{ scale: 0.95 }} data-person-chat onClick={chat} className="relative flex h-[72px] flex-col items-center justify-center gap-1 rounded-[20px] font-bold text-white" style={{ background: accent }}>
            <MessageCircle size={22} />{typing ? <span data-typing className="italic">typing…</span> : 'Chat'}{th.unread > 0 && <span className="num absolute right-2 top-2 rounded-full bg-white px-1.5 text-[11px] font-extrabold" style={{ color: accent }}>{th.unread}</span>}
          </motion.button>
          {peer.couple && <motion.button whileTap={{ scale: 0.9 }} data-person-kiss disabled={busy === 'kiss'} onClick={() => act('kiss')} className="flex h-[72px] flex-col items-center justify-center gap-1 rounded-[20px] bg-[#ff2f6d]/15 font-bold text-[#ff4f84]">
            <motion.span animate={{ scale: [1, 1.18, 1] }} transition={{ repeat: Infinity, duration: 1.2 }}><KissIcon size={28} /></motion.span>Kiss
          </motion.button>}
          <motion.button whileTap={{ scale: 0.95 }} data-person-nudge disabled={busy === 'nudge'} onClick={() => act('nudge')} className="flex h-[72px] flex-col items-center justify-center gap-1 rounded-[20px] bg-secondary font-bold">
            <motion.span animate={busy === 'nudge' ? { rotate: [0, -20, 20, -10, 0] } : {}} transition={{ duration: 0.6 }}><Hand size={22} /></motion.span>Nudge
          </motion.button>
        </div>}

        {board && <PointsLink board={board} className="mt-2" />}
        {board && row && <PointsPanel s={s} name={first} pts={row.pts} place={placeIn(board.rows, row.code)} of={board.rows.length} title={board.kind === 'couple' ? 'you two' : board.title} cfg={board.cfg} sp={board.kind === 'couple' ? coupleSpaceSync() : board.kind === 'family' ? spaceSync('circle', board.code) : spaceSync('group', board.code)} />}
        <Streaks s={s} />
        <MonthDots s={s} name={first} />
        <Recent msgs={th.msgs} me={th.me} name={first} onOpen={chat} />
        <p className="mt-4 text-center text-[11px] text-muted-foreground">Kisses and messages arrive within ~30 s while their app is open, otherwise on the coach’s next check (every 15 min). Updated {hm(s?.at)}.</p>
      </div>}
    </Sheet>
  )
}

/** Three streak tiles. */
function Streaks({ s }: { s?: Share }) {
  const st = s?.streaks
  if (!st) return <div className="mt-5 rounded-[22px] bg-secondary/60 p-4 text-center text-[13px] text-muted-foreground">They don’t share streaks.</div>
  const tiles: [FxName, number, string, number, boolean, string][] = [
    ['flame', st.gym.days, 'day gym streak', st.gym.best, st.gym.doneToday, 'var(--move)'],
    ['photo', st.snap.days, 'day snap streak', st.snap.best, st.snap.doneToday, 'var(--violet)'],
    ['food', st.food.weeks, 'week food streak', st.food.best, false, 'var(--fuel)'],
  ]
  return (
    <section className="mt-5" data-person-streaks>
      <div className="mb-2 flex items-baseline justify-between px-1"><span className="text-[15px] font-bold">Streaks</span>{st.gym.atRisk && <span className="text-[12px] font-semibold text-[var(--gold)]">Gym streak at risk today</span>}</div>
      <div className="grid grid-cols-3 gap-2">{tiles.map(([fx, v, l, best, done, c]) => (
        <div key={l} className="relative rounded-[20px] bg-secondary p-3">
          <div className="flex items-center justify-between"><Fx name={fx} size={28} />{done && <span className="grid h-5 w-5 place-items-center rounded-full text-black" style={{ background: c }}><Check size={12} strokeWidth={3} /></span>}</div>
          <div className="num mt-2 text-[30px] font-extrabold leading-none" style={{ color: v ? c : undefined }}>{v}</div>
          <div className="mt-1 text-[11.5px] leading-tight text-muted-foreground">{l}</div>
          <div className="mt-1.5 text-[10.5px] font-semibold text-muted-foreground">Best {best}</div>
        </div>))}
      </div>
    </section>
  )
}

/** 5 weeks, Monday first, ending this week: one solid cell per day from their shared gym calendar. */
function MonthDots({ s, name }: { s?: Share; name: string }) {
  const cal = s?.gym?.cal
  if (!cal) return null
  const today = new Date(); today.setHours(12, 0, 0, 0); const todayIso = iso(today)
  const dow = (today.getDay() + 6) % 7 // 0 = Monday
  const start = new Date(today); start.setDate(today.getDate() - dow - 28)
  const days = Array.from({ length: 35 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })
  const stateOf = (d: Date) => { const diff = Math.round((today.getTime() - d.getTime()) / 86400_000); if (diff < 0) return 'future'; const c = cal[cal.length - 1 - diff]; return c ?? '.' }
  const STYLE: Record<string, string> = { v: 'bg-[var(--train)] text-black font-bold', p: 'bg-[var(--train)]/30 text-foreground', r: 'bg-secondary text-muted-foreground', x: 'bg-[var(--move)]/15 text-[var(--move)]', '-': 'bg-[var(--move)]/15 text-[var(--move)] line-through', '.': 'bg-secondary/50 text-muted-foreground/60', future: 'text-muted-foreground/30' }
  const trained = [...cal.slice(-28)].filter((c) => c === 'v').length
  const month = today.toLocaleDateString('en-GB', { month: 'long' })
  return (
    <section className="mt-5" data-person-calendar>
      <div className="mb-2 flex items-baseline justify-between px-1"><span className="text-[15px] font-bold">{month}</span><span className="text-[12px] text-muted-foreground"><b className="num text-foreground">{trained}</b> verified sessions in 4 weeks</span></div>
      <div className="rounded-[22px] bg-secondary/60 p-3">
        <div className="mb-1.5 grid grid-cols-7 text-center text-[10.5px] font-semibold uppercase text-muted-foreground">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-1.5">{days.map((d) => { const st = stateOf(d); const isToday = iso(d) === todayIso; return (
          <span key={iso(d)} data-cal={st} className={cn('num grid aspect-square place-items-center rounded-[10px] text-[12px]', STYLE[st], isToday && 'ring-2 ring-foreground ring-offset-2 ring-offset-popover')}>{d.getDate()}</span>) })}</div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
          <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-[4px] bg-[var(--train)]" />Trained</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-[4px] bg-[var(--train)]/30" />Waiting for coach</span>
          <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-[4px] bg-secondary ring-1 ring-border" />Rest</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-[4px] bg-[var(--move)]/25" />Missed</span>
        </div>
      </div>
      <span className="sr-only">{name}’s training calendar</span>
    </section>
  )
}

function Recent({ msgs, me, name, onOpen }: { msgs: Msg[]; me: string; name: string; onOpen: () => void }) {
  const last = msgs.slice(-4).reverse()
  const icon = (m: Msg) => m.kind === 'kiss' ? <KissIcon size={14} /> : m.kind === 'nudge' ? <Hand size={13} /> : m.media?.kind === 'voice' ? <Mic size={13} /> : m.media?.kind === 'video' ? <Video size={13} /> : m.media ? <ImageIcon size={13} /> : null
  const text = (m: Msg) => m.kind === 'kiss' ? 'Kiss' : m.kind === 'nudge' ? 'Nudge' : m.text || (m.media?.kind === 'voice' ? 'Voice note' : m.media?.kind === 'video' ? 'Video' : 'Photo')
  return (
    <section className="mt-5" data-person-recent>
      <div className="mb-2 flex items-baseline justify-between px-1"><span className="text-[15px] font-bold">Recent messages</span><button onClick={onOpen} className="flex items-center text-[12.5px] font-semibold text-muted-foreground">Open chat<ChevronRight size={15} /></button></div>
      {!last.length ? <button onClick={onOpen} className="w-full rounded-[20px] bg-secondary/60 p-4 text-center text-[13px] text-muted-foreground">No messages yet. Say hi to {name} 👋</button>
        : <div className="overflow-hidden rounded-[20px] bg-secondary/60">{last.map((m, i) => { const mine = m.from === me; return (
          <button key={m.id} onClick={onOpen} data-recent-msg className={cn('flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left', i > 0 && 'border-t border-border/60')}>
            <span className={cn('w-10 shrink-0 text-[11.5px] font-bold', mine ? 'text-muted-foreground' : 'text-foreground')}>{mine ? 'You' : name}</span>
            <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[13.5px]">{icon(m)}<span className="truncate" dir="auto">{text(m)}</span></span>
            <span className="shrink-0 text-[11px] text-muted-foreground">{ago(m.at)}</span>
          </button>) })}</div>}
    </section>
  )
}

const dayLabel = (d: string) => {
  const t = iso(new Date()); const y = new Date(); y.setDate(y.getDate() - 1)
  if (d === t) return 'Today'; if (d === iso(y)) return 'Yesterday'
  return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}
function useSpaceImg(sp: Space | undefined, pic?: SharedPic) {
  const [url, setUrl] = useState<string>()
  const k = pic?.img?.chunks?.join('|')
  useEffect(() => { let live = true; setUrl(undefined); if (pic?.img?.chunks?.length && sp) spaceBlobUrl(sp, pic.img.chunks).then((u) => live && setUrl(u)).catch(() => {}); return () => { live = false } }, [k, !!sp])
  return url
}
function PicTile({ sp, pic, all, index, label }: { sp?: Space; pic: SharedPic; all: SharedPic[]; index: number; label: string }) {
  const url = useSpaceImg(sp, pic)
  const open = async (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const items: ViewImage[] = await Promise.all(all.map(async (x) => ({ full: sp ? await spaceBlobUrl(sp, x.img.chunks).catch(() => undefined) : undefined, name: x.t || label, at: x.d })))
    openViewer(items, index, r)
  }
  return (
    <button type="button" onClick={open} data-log-pic className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-secondary ring-1 ring-border">
      {url ? <img src={url} alt={pic.t || label} className="h-full w-full object-cover" draggable={false} /> : <span className="shimmer absolute inset-0" />}
      {pic.k ? <span className="num absolute inset-x-0 bottom-0 bg-black/55 px-1 py-0.5 text-center text-[9.5px] font-semibold text-white">{Math.round(pic.k)} kcal</span> : null}
    </button>
  )
}
function HiddenTile({ what }: { what: string }) {
  return <div data-log-hidden className="flex h-16 shrink-0 items-center gap-2 rounded-2xl bg-secondary/70 px-3 text-[11.5px] text-muted-foreground ring-1 ring-dashed ring-border"><EyeOff size={15} />{what} hidden</div>
}
/** Points in this space: totals, place, and a log by day of how they were earned. */
function PointsPanel({ s, name, pts, place, of, title, cfg, sp }: { s?: Share; name: string; pts: number | null; place: number; of: number; title: string; cfg: PointsConfig; sp?: Space }) {
  const log: PointEvent[] = s?.points?.log ?? []
  const days = [...new Set(log.map((e) => e.d))].sort((a, b) => b.localeCompare(a)).slice(0, 10)
  const food = Object.values(s?.foodPics ?? {}); const snaps = s?.snapPics ?? {}
  const showFood = !!s?.shares?.foodPhotos; const showSnaps = !!s?.shares?.snaps
  const win = periodWindow(today(), cfg)
  return (
    <section className="mt-5" data-person-points>
      <div className="relative overflow-hidden rounded-[24px] p-4 text-black" style={{ background: 'linear-gradient(135deg,#fff1b0,#f5b81e 55%,#e08a00)' }}>
        <div className="absolute -right-5 -top-5 opacity-25"><PointsIcon size={110} /></div>
        <div className="text-[11.5px] font-bold uppercase tracking-wider opacity-70">Points with {title}</div>
        <div className="mt-1 flex items-end gap-4">
          <div><div className="num text-[34px] font-black leading-none" data-person-week-points data-person-points-total>{pts ?? '—'}</div><div className="text-[11.5px] font-semibold opacity-70"><PeriodMeta cfg={cfg} /></div></div>
          {place > 0 && of > 1 && <div className="ml-auto rounded-full bg-black/80 px-3 py-1 text-[13px] font-extrabold text-[#ffd966]">#{place} of {of}</div>}
        </div>
      </div>
      <div className="mb-2 mt-4 flex items-baseline justify-between px-1"><span className="text-[15px] font-bold">How {name} earned them</span><span className="text-[11.5px] text-muted-foreground">last {days.length || 0} active days</span></div>
      {!log.length ? <div className="rounded-[20px] bg-secondary/60 p-4 text-center text-[13px] text-muted-foreground" data-points-log-empty>{s?.points ? `No points yet this stretch. A verified workout gets ${name} on the board.` : `${name}’s app hasn’t published points yet.`}</div> : (
        <div className="space-y-2" data-points-log>
          {days.map((d) => {
            const ev = log.filter((e) => e.d === d); const total = ev.reduce((a, e) => a + e.p, 0)
            const dayFood = food.filter((f) => f.d === d); const snap = snaps[d]
            const ate = ev.some((e) => e.k === 'eatDay'); const snapped = ev.some((e) => e.k === 'snapDay')
            return (
              <div key={d} className="rounded-[20px] bg-secondary/55 p-3" data-log-day={d}>
                <div className="flex items-center justify-between"><span className="text-[13px] font-bold">{dayLabel(d)}{d < win.start && <span data-log-before className="ml-1.5 text-[10px] font-semibold uppercase text-muted-foreground">Before this period</span>}</span><Pts value={total} sign size={14} numClass="text-[13.5px]" /></div>
                <div className="mt-1.5 space-y-1">{ev.map((e, i) => { const it = itemOf(e.k); return (
                  <div key={i} className="flex items-center gap-2 text-[12.5px]" data-log-event={e.k}>
                    <span className="grid h-7 w-7 place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${it.color} 18%, transparent)` }}><Fx name={it.fx as FxName} size={18} /></span>
                    <span className="min-w-0 flex-1 truncate"><b className="font-semibold">{it.title}</b>{e.n && <span className="text-muted-foreground"> · {e.n}</span>}</span>
                    <span className="num font-bold" style={{ color: it.color }}>+{e.p}</span>
                  </div>) })}</div>
                {(ate || snapped) && (
                  <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1">
                    {ate && (showFood ? dayFood.map((f, i) => <PicTile key={i} sp={sp} pic={f} all={dayFood} index={i} label="Food" />) : <HiddenTile what="Food photos" />)}
                    {snapped && (showSnaps ? (snap ? <PicTile sp={sp} pic={snap} all={[snap]} index={0} label="Body snap" /> : null) : <HiddenTile what="Snap" />)}
                  </div>)}
              </div>)
          })}
        </div>)}
      {(!showFood || !showSnaps) && log.length > 0 && <p className="mt-2 flex items-center justify-center gap-1 text-[11px] text-muted-foreground"><Lock size={11} />{name} keeps {!showFood && !showSnaps ? 'food photos and snaps' : !showFood ? 'food photos' : 'snaps'} private here. You still see the points.</p>}
    </section>
  )
}
