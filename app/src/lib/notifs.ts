// Notifications feed (#/notifications): coach messages and notes, coach reactions on my messages, partner/family
// messages, kisses, nudges and memories they added. Read state: `notif:read` {at, ids[]} in my own store (synced to all
// my devices). An item is unread while it is newer than both that mark and the source's own read marker (the chat's
// read receipt / chat:read), and not individually opened.
import { useSyncExternalStore } from 'react'
import { store } from './store'
import { useStoreVersion } from './hooks'
import { subscribe } from './together'
import { usePeers, threadView, memoriesOf, isMuted, isReal, type Peer } from './peers'
import { coachThread, coachReactions } from './coachchat'
import type { Profile } from './model'
import { coachLabel } from './utils'

export type NKind = 'coach' | 'note' | 'reaction' | 'message' | 'media' | 'kiss' | 'nudge' | 'memory'
export interface NItem { id: string; kind: NKind; at: string; who: string; title: string; text?: string; url: string; mood?: string; peer?: string; unread: boolean }
type ReadState = { at?: string; ids?: string[] }
const KEY = 'notif:read'
const DAYS = 30
let ver = 0; const bump = () => ++ver

export function notifications(peers: Peer[]): NItem[] {
  const rs = store.get<ReadState>(KEY) ?? {}; const seen = rs.at ?? ''; const ids = new Set(rs.ids ?? [])
  const since = new Date(Date.now() - DAYS * 86400_000).toISOString(); const out: Omit<NItem, 'unread'>[] = []; const srcRead: Record<string, string> = {}
  const p = store.get<Profile>('profile'); const coach = coachLabel(p?.coachName)
  const chatRead = store.get<{ at: string }>('chat:read')?.at ?? ''
  for (const m of coachThread()) if (m.from === 'coach' && m.at > since) { out.push({ id: 'c:' + m.id, kind: m.kind === 'note' ? 'note' : 'coach', at: m.at, who: coach, title: m.title || (m.kind === 'note' ? 'New note' : 'New message'), text: m.text, url: 'talk', mood: m.mood }); srcRead['c:' + m.id] = chatRead }
  for (const r of coachReactions()) if (r.at > since) {
    const id = 'r:' + r.msg + ':' + r.r; srcRead[id] = chatRead
    out.push({ id, kind: 'reaction', at: r.at, who: coach, title: r.r === 'like' ? 'liked your message' : 'disliked your message', text: r.text, url: 'talk', mood: r.r === 'like' ? 'proud' : 'fedup' })
  }
  for (const peer of peers) {
    const th = threadView(peer.code); const first = peer.name.split(' ')[0]
    const muted = isMuted(peer.code) // a muted chat stays out of the feed (memories still show)
    for (const m of th.msgs) if (!muted && m.from !== th.me && m.at > since && isReal(m)) {
      const kind: NKind = m.kind === 'text' || m.kind === 'event' ? 'message' : m.kind
      out.push({ id: 'd:' + m.id, kind, at: m.at, who: m.name || first, peer: peer.code, title: kind === 'kiss' ? 'sent you a kiss' : kind === 'nudge' ? 'nudged you 👋' : kind === 'media' ? (m.media?.kind === 'voice' ? 'sent a voice note' : m.media?.kind === 'video' ? 'sent a video' : 'sent a photo') : 'sent a message', text: kind === 'message' || kind === 'media' ? m.text : undefined, url: kind === 'nudge' ? 'progress?photo=1' : `dm?c=${encodeURIComponent(peer.code)}` })
      srcRead['d:' + m.id] = th.myRead
    }
    for (const mem of memoriesOf('dm:' + peer.code)) if (mem.by !== th.me && mem.at > since) out.push({ id: 'm:' + mem.id, kind: 'memory', at: mem.at, who: mem.byName || first, peer: peer.code, title: 'added a memory', text: mem.title, url: `memories?s=dm:${encodeURIComponent(peer.code)}` })
  }
  const me = threadView('').me
  if (p?.family) for (const mem of memoriesOf('fam')) if (mem.by !== me && mem.at > since) { const peer = peers.find((x) => x.code === mem.by); if (!out.some((o) => o.id === 'm:' + mem.id)) out.push({ id: 'm:' + mem.id, kind: 'memory', at: mem.at, who: mem.byName || peer?.name || 'Family', peer: peer?.code, title: 'added a family memory', text: mem.title, url: 'memories?s=fam' }) }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 120).map((n) => ({ ...n, unread: n.at > seen && n.at > (srcRead[n.id] ?? '') && !ids.has(n.id) }))
}
export function useNotifications() {
  useStoreVersion(); const peers = usePeers()
  useSyncExternalStore(subscribe, () => peers.map((p) => p.code).join(',') + '|' + ver)
  const items = notifications(peers); return { items, unread: items.filter((i) => i.unread).length }
}
export function useNotifCount() { return useNotifications().unread }
export async function markNotif(id: string) { const rs = store.get<ReadState>(KEY) ?? {}; if (rs.ids?.includes(id)) return; await store.put(KEY, { ...rs, ids: [...(rs.ids ?? []), id].slice(-300) }); bump() }
export async function markAllNotifs() { await store.put(KEY, { at: new Date().toISOString(), ids: [] }); bump() }
