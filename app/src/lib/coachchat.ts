// "Talk to coach": a chat thread in the user's own encrypted store.
// User messages: `cmsg:<time>-<rand>` {from:'me'}; coach replies: same prefix {from:'coach', mood?} written by coach.mjs.
// Coach notes (`coach:notes`) are shown in the thread as coach messages too. `chat:read` = {at} of the last coach
// message the user has seen (drives the unread badge on the avatar).
import { store } from './store'
import { useStoreVersion, saveImage } from './hooks'
import type { CoachNote } from './model'

export interface CMsg { id: string; from: 'me' | 'coach'; text?: string; at: string; kind?: 'text' | 'note' | 'media'; title?: string; image?: string; mood?: string }
export const MOODS = ['happy', 'proud', 'thinking', 'lazy', 'fedup', 'mad', 'sad'] as const
export type Mood = (typeof MOODS)[number]
const rid = () => Date.now().toString(36).padStart(9, '0') + '-' + Math.random().toString(36).slice(2, 7)

const noteMood = (k?: string): Mood => (k === 'win' ? 'proud' : k === 'warn' ? 'fedup' : k === 'plan' ? 'thinking' : 'happy')
export function coachThread(): CMsg[] {
  const msgs = store.keysWithPrefix('cmsg:').map((k) => store.get<CMsg>(k)!).filter(Boolean)
  const notes = (store.get<CoachNote[]>('coach:notes') ?? []).map((n): CMsg => ({ id: 'note-' + n.id, from: 'coach', kind: 'note', title: n.title, text: n.body, at: n.at ?? `${n.date}T06:00:00.000Z`, mood: n.mood ?? noteMood(n.kind) }))
  return [...msgs, ...notes].sort((a, b) => a.at.localeCompare(b.at))
}
export function coachUnread() {
  const read = store.get<{ at: string }>('chat:read')?.at
  const all = coachThread().filter((m) => m.from === 'coach')
  if (!read) return all.filter((m) => m.kind !== 'note' || Date.now() - Date.parse(m.at) < 86400_000).length ? Math.min(9, all.filter((m) => Date.now() - Date.parse(m.at) < 86400_000).length) : 0
  return all.filter((m) => m.at > read).length
}
export function useCoachChat() { useStoreVersion(); return { msgs: coachThread(), unread: coachUnread() } }
export function useCoachUnread() { useStoreVersion(); return coachUnread() }
export async function markCoachRead() {
  const last = coachThread().filter((m) => m.from === 'coach').pop(); if (!last) return
  const cur = store.get<{ at: string }>('chat:read')?.at; if (cur && cur >= last.at) return
  await store.put('chat:read', { at: last.at })
}
export async function sendToCoach(text: string, image?: Blob) {
  let img: string | undefined
  if (image) img = (await saveImage(image, 'chat')).id
  const m: CMsg = { id: rid(), from: 'me', text: text.trim() || undefined, at: new Date().toISOString(), kind: img ? 'media' : 'text', ...(img ? { image: img } : {}) }
  await store.put(`cmsg:${m.id}`, m); return m
}
/** The latest coach mood, for the mascot in the header / quick action. */
export function coachMood(): Mood { const m = coachThread().filter((x) => x.from === 'coach').pop(); return (m?.mood as Mood) || 'happy' }
