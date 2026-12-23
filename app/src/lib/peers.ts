// Partner & family chat, kisses, nudges, shared media and Memories.
// A 1:1 thread lives in its own encrypted space `dm:<DM + both partner codes sorted>` in the `ops` collection
// (same semi-private model as the couple circle). Each message is its own key `m:<time>-<rand>`, so two people
// writing at once never overwrite each other. Media are encrypted chunks in `blobs` under the thread key.
// Memories: `mem:<id>` in the pair's dm space, or in the family circle for family-wide memories.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { canonCode } from './crypto'
import { store } from './store'
import { K, type Profile } from './model'
import { getMyCode, hooks, myCodeSync, putSpace, putSpaceBytes, scan, space, spaceSync, subscribe, useTogether, type Share, type Space } from './together'
import { classify , attachSpacePresence, detachSpacePresence, loadOlderSpaceMessages, loadSpaceDrive } from './spaces'
import { idToken } from './firebase'

export interface Media { kind: 'image' | 'video' | 'voice'; chunks: string[]; mime: string; bytes: number; w?: number; h?: number; dur?: number; thumb?: string }
/** A quoted reply: a small snapshot of the message answered, so it still reads right if that one disappears. */
export interface Reply { id: string; from: string; name: string; kind: Msg['kind']; text?: string; media?: Media['kind'] }
/**
 * One chat message. `event` is a system line (e.g. disappearing messages turned on).
 * `exp` (ISO) makes it a disappearing message: hidden once passed, then removed (the cron and the sender).
 * `deletedAt` is the "Deleted" placeholder its sender left: text and media are gone.
 */
export interface Msg { id: string; from: string; name: string; kind: 'text' | 'kiss' | 'nudge' | 'media' | 'event'; text?: string; media?: Media; at: string; reply?: Reply; exp?: string; deletedAt?: string }
export interface Reaction { code: string; emoji: string; name?: string; at: string }
export interface Memory { id: string; by: string; byName: string; date: string; title: string; text?: string; photos: Media[]; at: string }
export interface Peer { code: string; name: string; sex?: 'male' | 'female'; couple: boolean; family?: boolean; group?: boolean; share?: Share }

const dmSecret = (a: string, b: string) => 'DM' + [canonCode(a), canonCode(b)].sort().join('')
const rid = () => Date.now().toString(36).padStart(9, '0') + '-' + Math.random().toString(36).slice(2, 7)

/** Partner, family, and group members. A person kept once, with the richest link (couple, then family, then group). */
export function peersOf(tv: ReturnType<typeof useTogether>): Peer[] {
  const out: Peer[] = []
  const put = (p: Peer) => {
    const i = out.findIndex((x) => canonCode(x.code) === canonCode(p.code))
    if (i < 0) { out.push(p); return }
    const cur = out[i]
    out[i] = { ...cur, couple: cur.couple || p.couple, family: !!(cur.family || p.family), group: !!(cur.group || p.group), share: cur.share ?? p.share, name: cur.name || p.name, sex: cur.sex || p.sex }
  }
  if (tv.couple?.status === 'active') put({ code: tv.couple.code, name: tv.couple.partner?.name ?? tv.couple.name ?? 'Partner', sex: tv.couple.partner?.sex ?? (tv.couple.sex as Peer['sex']), couple: true, share: tv.couple.partner })
  for (const m of tv.family?.members ?? []) if (m.code !== tv.code) put({ code: m.code, name: m.name, sex: m.sex, couple: false, family: true, share: m })
  const me = tv.code
  for (const g of store.get<Profile>(K.profile)?.groups ?? []) {
    const sp = spaceSync('group', g.code)
    for (const [k, e] of Object.entries(sp?.entries ?? {})) {
      if (!k.startsWith('share:') || !e.v) continue
      const s = e.v as Share
      if (!s.code || (me && canonCode(s.code) === canonCode(me))) continue
      put({ code: s.code, name: s.name, sex: s.sex, couple: false, group: true, share: s })
    }
  }
  return out
}
export function usePeers() { return peersOf(useTogether()) }
export function usePeer(code: string | null | undefined) { return usePeers().find((p) => p.code === code) }

export async function dmSpace(peer: string): Promise<Space> { const me = await getMyCode(); if (!me) throw new Error('Open your profile first'); return space('dm', dmSecret(me, peer)) }
function dmSync(peer: string) { const me = myCodeSync(); return me ? spaceSync('dm', dmSecret(me, peer)) : undefined }
export function memSpaceSync(scope: string) { // scope: "dm:<code>" or "fam"
  if (scope === 'fam') { const p = store.get<Profile>(K.profile); return p?.family ? spaceSync('circle', p.family.code) : undefined }
  return dmSync(scope.slice(3))
}
export async function memSpace(scope: string) {
  if (scope === 'fam') { const p = store.get<Profile>(K.profile); if (!p?.family) throw new Error('No family yet'); return space('circle', p.family.code) }
  return dmSpace(scope.slice(3))
}

// ---------- chat settings ----------
/** Disappearing-message timers offered in a chat's settings (seconds). */
export const DISAPPEAR: { sec: number; label: string; short: string }[] = [
  { sec: 0, label: 'Off', short: 'Off' }, { sec: 3600, label: '1 hour', short: '1h' }, { sec: 43200, label: '12 hours', short: '12h' },
  { sec: 86400, label: '1 day', short: '1d' }, { sec: 604800, label: '1 week', short: '1w' },
]
export const disappearLabel = (sec: number) => DISAPPEAR.find((d) => d.sec === sec)?.label ?? `${Math.round(sec / 3600)} hours`
/** The Firestore thread id for a 1:1 chat, known without opening it (`DM_<a>_<b>`). */
export function threadIdOf(peer: string) { const me = myCodeSync(); return me ? classify('dm', dmSecret(me, peer)).docId : '' }
/** Muting is personal: the thread ids live in my profile, so the push sender (server) can skip them too. */
export function isMuted(peer: string) { const id = threadIdOf(peer); return !!id && (store.get<Profile>(K.profile)?.mutedThreads ?? []).includes(id) }
export async function setMuted(peer: string, on: boolean) {
  const p = store.get<Profile>(K.profile); const id = threadIdOf(peer); if (!p || !id) return
  const cur = (p.mutedThreads ?? []).filter((x) => x !== id)
  await store.put(K.profile, { ...p, mutedThreads: on ? [...cur, id] : cur })
}

// ---------- reading ----------
const live = (m: Msg, now: string) => !m.exp || m.exp > now
function msgsOf(sp: Space | undefined, now = new Date().toISOString()): Msg[] { if (!sp) return []; return Object.entries(sp.entries).filter(([k, e]) => k.startsWith('m:') && e.v).map(([, e]) => e.v as Msg).filter((m) => live(m, now)).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)) }
function reactionsOf(sp: Space | undefined) {
  const out: Record<string, Reaction[]> = {}
  for (const [k, e] of Object.entries(sp?.entries ?? {})) {
    if (!k.startsWith('rx:') || !e.v) continue
    const [msg, code] = k.slice(3).split(':'); const v = e.v as Reaction
    if (v.emoji) (out[msg] ??= []).push({ ...v, code: v.code || code })
  }
  return out
}
/** Messages that count as "something new from them": not system lines, not deleted placeholders. */
export const isReal = (m: Msg) => m.kind !== 'event' && !m.deletedAt
export function threadView(peer: string) {
  const sp = dmSync(peer); const me = myCodeSync() ?? ''
  const msgs = msgsOf(sp); const theirRead = (sp?.entries[`read:${canonCode(peer)}`]?.v as string | undefined) ?? ''; const myRead = (sp?.entries[`read:${canonCode(me)}`]?.v as string | undefined) ?? ''
  const unread = msgs.filter((m) => m.from !== me && m.at > myRead && isReal(m)).length
  const cfg = (sp?.entries.cfg?.v as { disappear?: { sec?: number; by?: string; name?: string; at?: string } | null } | undefined)
  return { msgs, me, theirRead, myRead, unread, reactions: reactionsOf(sp), disappear: cfg?.disappear?.sec ?? 0, disappearBy: cfg?.disappear ?? null, docId: sp?.docId ?? '', drive: Object.fromEntries(Object.entries(sp?.entries ?? {}).filter(([k, e]) => k.startsWith('drive:') && !!(e as { v?: unknown }).v).map(([k, e]) => [k.slice(6), (e as { v: { link?: string } }).v])) }
}
export function useThread(peer: string | null | undefined) {
  useSyncExternalStore(subscribe, () => (dmSync(peer ?? '')?.top ?? '') + Object.keys(dmSync(peer ?? '')?.entries ?? {}).length)
  return peer ? threadView(peer) : { msgs: [], me: '', theirRead: '', myRead: '', unread: 0, reactions: {}, disappear: 0, disappearBy: null, docId: '', drive: {} }
}
export function useUnreadPeers() { const peers = usePeers(); useSyncExternalStore(subscribe, () => peers.map((p) => Object.keys(dmSync(p.code)?.entries ?? {}).length).join(',')); return peers.reduce((a, p) => a + threadView(p.code).unread, 0) }
export function memoriesOf(scope: string): Memory[] { const sp = memSpaceSync(scope); return Object.entries(sp?.entries ?? {}).filter(([k, e]) => k.startsWith('mem:') && !!(e as { v?: unknown }).v).map(([, e]) => (e as { v: Memory }).v).sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at)) }
export function useMemories(scope: string) { useSyncExternalStore(subscribe, () => Object.keys(memSpaceSync(scope)?.entries ?? {}).length + '|' + (memSpaceSync(scope)?.top ?? '')); return memoriesOf(scope) }

// ---------- writing ----------
const myName = () => store.get<Profile>(K.profile)?.name?.split(' ')[0] || 'Me'
export async function sendMsg(peer: string, m: Pick<Msg, 'kind' | 'text' | 'media'>, opts: { reply?: Msg | null } = {}) {
  const sp = await dmSpace(peer); const me = (await getMyCode())!
  const at = new Date(); const ttl = m.kind === 'event' ? 0 : threadView(peer).disappear
  const msg: Msg = { id: rid(), from: me, name: myName(), at: at.toISOString(), ...m }
  if (ttl > 0) msg.exp = new Date(at.getTime() + ttl * 1000).toISOString()
  const r = opts.reply
  if (r && !r.deletedAt) msg.reply = { id: r.id, from: r.from, name: r.name, kind: r.kind, text: r.text?.slice(0, 160), media: r.media?.kind }
  await putSpace(sp, `m:${msg.id}`, msg); return msg
}
/** Delete my own message, photo, video or voice note. The server also removes the media from S3; if it can't be
 *  reached, the placeholder is still written (rules allow only the sender either way). */
export async function deleteMsg(peer: string, m: Msg) {
  const sp = await dmSpace(peer); const me = (await getMyCode())!
  if (canonCode(m.from) !== canonCode(me)) throw new Error('You can only delete your own messages')
  if (m.deletedAt) return
  let ok = false
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { authorization: `Bearer ${await idToken()}`, 'content-type': 'application/json' }, body: JSON.stringify({ op: 'delete', threadId: sp.docId, msgId: m.id }) })
    ok = r.ok
  } catch { /* offline: fall back below */ }
  const at = new Date().toISOString()
  const ph: Msg = { id: m.id, from: m.from, name: m.name, kind: m.kind, at: m.at, deletedAt: at, ...(m.exp ? { exp: m.exp } : {}) }
  if (!ok) await putSpace(sp, `m:${m.id}`, ph)
  else { sp.entries[`m:${m.id}`] = { v: ph, t: at } }
}
/** Add, change or remove (null) my emoji on a message. */
export async function react(peer: string, msgId: string, emoji: string | null) {
  const sp = await dmSpace(peer); const me = canonCode((await getMyCode())!)
  await putSpace(sp, `rx:${msgId}:${me}`, emoji ? { emoji, name: myName(), at: new Date().toISOString() } : null)
}
/** Turn disappearing messages on (sec > 0) or off for both people; leaves a system line in the chat. Memories stay. */
export async function setDisappear(peer: string, sec: number) {
  const sp = await dmSpace(peer)
  await putSpace(sp, 'cfg', { disappear: sec > 0 ? { sec, by: (await getMyCode())!, name: myName(), at: new Date().toISOString() } : null })
  await sendMsg(peer, { kind: 'event', text: sec > 0 ? `turned on disappearing messages · ${disappearLabel(sec)}` : 'turned off disappearing messages' })
}
/** My own messages that ran out are removed right away (the cron covers everyone else's). */
export async function sweepExpired(peer: string) {
  const sp = dmSync(peer); const me = myCodeSync(); if (!sp || !me) return
  const now = new Date().toISOString()
  for (const [k, e] of Object.entries(sp.entries)) {
    const m = e.v as Msg | null
    if (k.startsWith('m:') && m?.exp && m.exp <= now && canonCode(m.from) === canonCode(me)) await putSpace(sp, k, null).catch(() => {})
  }
}
export async function uploadMedia(sp: Space, m: Omit<Media, 'chunks' | 'bytes'> & { bytes: Uint8Array }, onProgress?: (p: number) => void): Promise<Media> {
  const chunks = await putSpaceBytes(sp, m.bytes, onProgress); const { bytes, ...rest } = m; return { ...rest, chunks, bytes: bytes.length }
}
export async function sendMedia(peer: string, m: Omit<Media, 'chunks' | 'bytes'> & { bytes: Uint8Array }, text?: string, onProgress?: (p: number) => void) {
  const media = await uploadMedia(await dmSpace(peer), m, onProgress); return sendMsg(peer, { kind: 'media', media, text })
}
export const sendKiss = (peer: string) => sendMsg(peer, { kind: 'kiss', text: 'Kiss' })
export const sendNudge = (peer: string) => sendMsg(peer, { kind: 'nudge', text: 'Nudge 👋 Your move, get a win on the board today' })
export async function markRead(peer: string) {
  const v = threadView(peer); const last = [...v.msgs].reverse().find((m) => m.from !== v.me); if (!last || v.myRead >= last.at) return
  const sp = await dmSpace(peer); await putSpace(sp, `read:${canonCode(v.me)}`, last.at)
}
export async function addMemory(scope: string, m: { date: string; title: string; text?: string; photos: Media[] }) {
  const sp = await memSpace(scope); const me = (await getMyCode())!
  const mem: Memory = { id: rid(), by: me, byName: myName(), at: new Date().toISOString(), ...m }
  await putSpace(sp, `mem:${mem.id}`, mem); return mem
}
export async function deleteMemory(scope: string, id: string) { await putSpace(await memSpace(scope), `mem:${id}`, null) }

// ---------- live: open threads before each scan, raise in-app alerts for new incoming items ----------
type Incoming = (m: Msg, peer: Peer) => void
const inListeners = new Set<Incoming>()
export function onIncoming(f: Incoming) { inListeners.add(f); return () => { inListeners.delete(f) } }
let lastPeers: Peer[] = []
export function rememberPeers(p: Peer[]) { lastPeers = p }
hooks.pre.push(async () => { for (const p of lastPeers) await dmSpace(p.code) })
hooks.post.push(async () => checkIncoming())
async function checkIncoming() {
  const me = myCodeSync(); if (!me) return
  for (const p of lastPeers) {
    const lk = `fc.seen.${canonCode(me)}.${canonCode(p.code)}`; const seen = localStorage.getItem(lk)
    const msgs = threadView(p.code).msgs.filter((m) => m.from !== me && isReal(m))
    const newest = msgs[msgs.length - 1]?.at
    if (seen == null) { localStorage.setItem(lk, newest ?? new Date().toISOString()); continue }
    const fresh = msgs.filter((m) => m.at > seen && Date.now() - Date.parse(m.at) < 6 * 3600_000)
    if (newest && newest > seen) localStorage.setItem(lk, newest)
    if (isMuted(p.code)) continue // muted: no in-app toast or kiss overlay either
    for (const m of fresh.slice(-3)) inListeners.forEach((f) => f(m, p))
  }
}
/** Poll faster while a chat or memories page is open. */
/** Check incoming messages reactively when space listeners emit (no 4s polling timer). */
export function useFastSync(on = true) {
  useEffect(() => {
    if (!on) return
    void scan().then(checkIncoming)
    return subscribe(() => { if (document.visibilityState === 'visible') void checkIncoming() })
  }, [on])
}
export async function loadOlderDm(peer: string, count = 50) {
  const sp = await dmSpace(peer)
  return loadOlderSpaceMessages(sp, count)
}
export function hasMoreDm(peer: string) {
  return dmSync(peer)?.hasMoreMessages ?? false
}

// ---------------- presence: "typing…" and "has this chat open" (round 10) ----------------
// One small doc per member in `threads/{id}/presence/{code}`. Typing is written at most every 3 s while
// the composer changes and cleared after 4 s idle or on send. Viewing is a 20 s heartbeat while the chat is
// open and visible; /api/notify skips a push to someone viewing the chat (server-stamped `at` < 50 s old).
const TYPING_SHOW_MS = 8000
const TYPING_THROTTLE_MS = 5000
type Pres = { viewing: boolean; typing: boolean }
const presState = new Map<string, Pres & { last: number; idle?: ReturnType<typeof setTimeout> }>()
// Presence writes for one chat go out one at a time and always carry the latest state, so a slow early write
// (the first one may create the thread) can't land after a newer one and undo "typing".
const presBusy = new Map<string, { again: boolean }>()
async function writePresence(peer: string, patch: Partial<Pres>) {
  const me = myCodeSync(); if (!me || !peer) return
  const cur = presState.get(peer) ?? { viewing: false, typing: false, last: 0 }
  Object.assign(cur, patch); presState.set(peer, cur)
  const busy = presBusy.get(peer); if (busy) { busy.again = true; return }
  const b = { again: true }; presBusy.set(peer, b)
  try {
    while (b.again) {
      b.again = false
      const s = presState.get(peer) ?? cur
      try { await putSpace(await dmSpace(peer), `pr:${canonCode(me)}`, { code: me, viewing: s.viewing, typing: s.typing }) } catch { /* ephemeral: next beat retries */ }
    }
  } finally { presBusy.delete(peer) }
}
/** The composer changed: tell the other person I'm typing (throttled), and stop after a pause. */
export function noteTyping(peer: string, text: string) {
  if (!text.trim()) { stopTyping(peer); return }
  const s = presState.get(peer) ?? { viewing: true, typing: false, last: 0 }; presState.set(peer, s)
  const now = Date.now()
  if (!s.typing || now - s.last > 3000) { s.last = now; void writePresence(peer, { typing: true }) }
  clearTimeout(s.idle); s.idle = setTimeout(() => stopTyping(peer), 4000)
}
export function stopTyping(peer: string) {
  const s = presState.get(peer); if (!s) return; clearTimeout(s.idle)
  if (s.typing) void writePresence(peer, { typing: false })
}
/** Is `peer` typing to me right now? (heard within the last 6 s on this device's clock) */
export function typingOf(peer: string) {
  const e = dmSync(peer)?.entries[`pr:${canonCode(peer)}`]?.v as { typing?: boolean; rx?: number } | undefined
  return !!e?.typing && Date.now() - (e.rx ?? 0) < TYPING_SHOW_MS
}
export function useTyping(peer: string | null | undefined) {
  const on = useSyncExternalStore(subscribe, () => (peer ? typingOf(peer) : false))
  const [, tick] = useState(0)
  useEffect(() => { if (!on) return; const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t) }, [on])
  return peer ? typingOf(peer) : false
}
/** While a chat is open: mark me as viewing it (heartbeat), so neither push nor in-app banners interrupt. */
export function useChatPresence(peer: string | null | undefined) {
  useEffect(() => {
    if (!peer) return
    let mountedSp: Awaited<ReturnType<typeof dmSpace>> | null = null
    let alive = true
    void dmSpace(peer).then((sp) => {
      if (!alive) return
      mountedSp = sp
      attachSpacePresence(sp)
      void loadSpaceDrive(sp)
    })
    const vis = () => void writePresence(peer, { viewing: document.visibilityState === 'visible', ...(document.visibilityState === 'visible' ? {} : { typing: false }) })
    vis()
    const beat = setInterval(() => { if (document.visibilityState === 'visible') void writePresence(peer, { viewing: true }) }, 35_000)
    document.addEventListener('visibilitychange', vis); window.addEventListener('pagehide', vis)
    return () => {
      alive = false
      if (mountedSp) detachSpacePresence(mountedSp)
      clearInterval(beat); document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', vis)
      const s = presState.get(peer); clearTimeout(s?.idle)
      void writePresence(peer, { viewing: false, typing: false })
    }
  }, [peer])
}
