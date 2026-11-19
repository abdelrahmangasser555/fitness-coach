// Partner & family chat, kisses, nudges, shared media and Memories.
// A 1:1 thread lives in its own encrypted space `dm:<DM + both partner codes sorted>` in the `ops` collection
// (same semi-private model as the couple circle). Each message is its own key `m:<time>-<rand>`, so two people
// writing at once never overwrite each other. Media are encrypted chunks in `blobs` under the thread key.
// Memories: `mem:<id>` in the pair's dm space, or in the family circle for family-wide memories.
import { useEffect, useSyncExternalStore } from 'react'
import { canonCode } from './crypto'
import { store } from './store'
import { K, type Profile } from './model'
import { getMyCode, hooks, myCodeSync, putSpace, putSpaceBytes, scan, space, spaceSync, subscribe, useTogether, type Share, type Space } from './together'

export interface Media { kind: 'image' | 'video' | 'voice'; chunks: string[]; mime: string; bytes: number; w?: number; h?: number; dur?: number; thumb?: string }
export interface Msg { id: string; from: string; name: string; kind: 'text' | 'kiss' | 'nudge' | 'media'; text?: string; media?: Media; at: string }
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

// ---------- reading ----------
function msgsOf(sp: Space | undefined): Msg[] { if (!sp) return []; return Object.entries(sp.entries).filter(([k, e]) => k.startsWith('m:') && e.v).map(([, e]) => e.v as Msg).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)) }
export function threadView(peer: string) {
  const sp = dmSync(peer); const me = myCodeSync() ?? ''
  const msgs = msgsOf(sp); const theirRead = (sp?.entries[`read:${canonCode(peer)}`]?.v as string | undefined) ?? ''; const myRead = (sp?.entries[`read:${canonCode(me)}`]?.v as string | undefined) ?? ''
  const unread = msgs.filter((m) => m.from !== me && m.at > myRead).length
  return { msgs, me, theirRead, myRead, unread, drive: Object.fromEntries(Object.entries(sp?.entries ?? {}).filter(([k, e]) => k.startsWith('drive:') && !!(e as { v?: unknown }).v).map(([k, e]) => [k.slice(6), (e as { v: { link?: string } }).v])) }
}
export function useThread(peer: string | null | undefined) {
  useSyncExternalStore(subscribe, () => (dmSync(peer ?? '')?.top ?? '') + Object.keys(dmSync(peer ?? '')?.entries ?? {}).length)
  return peer ? threadView(peer) : { msgs: [], me: '', theirRead: '', myRead: '', unread: 0, drive: {} }
}
export function useUnreadPeers() { const peers = usePeers(); useSyncExternalStore(subscribe, () => peers.map((p) => Object.keys(dmSync(p.code)?.entries ?? {}).length).join(',')); return peers.reduce((a, p) => a + threadView(p.code).unread, 0) }
export function memoriesOf(scope: string): Memory[] { const sp = memSpaceSync(scope); return Object.entries(sp?.entries ?? {}).filter(([k, e]) => k.startsWith('mem:') && !!(e as { v?: unknown }).v).map(([, e]) => (e as { v: Memory }).v).sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at)) }
export function useMemories(scope: string) { useSyncExternalStore(subscribe, () => Object.keys(memSpaceSync(scope)?.entries ?? {}).length + '|' + (memSpaceSync(scope)?.top ?? '')); return memoriesOf(scope) }

// ---------- writing ----------
const myName = () => store.get<Profile>(K.profile)?.name?.split(' ')[0] || 'Me'
export async function sendMsg(peer: string, m: Pick<Msg, 'kind' | 'text' | 'media'>) {
  const sp = await dmSpace(peer); const me = (await getMyCode())!
  const msg: Msg = { id: rid(), from: me, name: myName(), at: new Date().toISOString(), ...m }
  await putSpace(sp, `m:${msg.id}`, msg); return msg
}
export async function uploadMedia(sp: Space, m: Omit<Media, 'chunks' | 'bytes'> & { bytes: Uint8Array }, onProgress?: (p: number) => void): Promise<Media> {
  const chunks = await putSpaceBytes(sp, m.bytes, onProgress); const { bytes, ...rest } = m; return { ...rest, chunks, bytes: bytes.length }
}
export async function sendMedia(peer: string, m: Omit<Media, 'chunks' | 'bytes'> & { bytes: Uint8Array }, text?: string, onProgress?: (p: number) => void) {
  const media = await uploadMedia(await dmSpace(peer), m, onProgress); return sendMsg(peer, { kind: 'media', media, text })
}
export const sendKiss = (peer: string) => sendMsg(peer, { kind: 'kiss', text: '💋' })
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
    const msgs = threadView(p.code).msgs.filter((m) => m.from !== me)
    const newest = msgs[msgs.length - 1]?.at
    if (seen == null) { localStorage.setItem(lk, newest ?? new Date().toISOString()); continue }
    const fresh = msgs.filter((m) => m.at > seen && Date.now() - Date.parse(m.at) < 6 * 3600_000)
    if (newest && newest > seen) localStorage.setItem(lk, newest)
    for (const m of fresh.slice(-3)) inListeners.forEach((f) => f(m, p))
  }
}
/** Poll faster while a chat or memories page is open. */
export function useFastSync(on = true) {
  useEffect(() => { if (!on) return; const t = setInterval(() => { if (document.visibilityState === 'visible') void scan().then(checkIncoming) }, 4000); return () => clearInterval(t) }, [on])
}
