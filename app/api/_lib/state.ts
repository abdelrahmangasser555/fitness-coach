// Load and save one account in the same key shape the app and the old coach CLI used.
import { db } from './admin.ts'

const COLS: [string, string][] = [
  ['day:', 'days'], ['plan:', 'plans'], ['body:', 'snaps'], ['loc:', 'locations'],
  ['session:', 'sessions'], ['blob:', 'media'], ['exp:', 'expenses'], ['nlog:', 'nlogs'],
  ['cmsg:', 'messages'], ['creact:', 'reactions'], ['push:', 'devices'], ['nack:', 'nacks'],
]

export type Entry = { v: unknown; t: string; d?: string }
export type Bag = { id: string; path: string; root: Record<string, any>; code: string; state: Record<string, Entry>; /** set when a write changed something a share is derived from */ dirty?: boolean }

export function rootPath(id: string) {
  return id.startsWith('legacy:') ? `legacy/${id.slice(7)}` : `users/${id}`
}
function locate(k: string): { col: string; id: string } | 'profile' | 'lastRun' {
  if (k === 'profile') return 'profile'
  if (k === 'coach:lastRun') return 'lastRun'
  for (const [pre, col] of COLS) if (k.startsWith(pre)) return { col, id: k.slice(pre.length) }
  return { col: 'state', id: k }
}
const clean = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(clean)
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) if (val !== undefined) o[k] = clean(val)
    return o
  }
  return v
}

export async function loadBag(id: string): Promise<Bag> {
  const path = rootPath(id)
  const snap = await db.doc(path).get()
  if (!snap.exists) throw new Error('no such account')
  const root = snap.data() || {}
  const state: Record<string, Entry> = {}
  if (root.profile) state.profile = { v: root.profile, t: root.updatedAt || '', d: root.profileWriter || 'user' }
  if (root.coachLastRun) state['coach:lastRun'] = { v: root.coachLastRun, t: root.coachLastRun.at || '', d: 'coach' }
  for (const [pre, col] of [...COLS, ['', 'state'] as [string, string]]) {
    const qs = await db.collection(`${path}/${col}`).get()
    qs.forEach((d) => {
      const k = pre ? pre + d.id : d.id
      state[k] = { v: d.data().value, t: d.data().updatedAt || '', d: d.data().by || 'user' }
    })
  }
  return { id, path, root, code: root.code || '', state }
}

export async function putKey(bag: Bag, k: string, v: unknown, by = 'coach') {
  const now = new Date().toISOString()
  if (/^(day|body|plan|session):/.test(k) || k === 'profile') bag.dirty = true
  if (v == null) delete bag.state[k]
  else bag.state[k] = { v, t: now, d: by }
  const where = locate(k)
  if (where === 'profile') {
    await db.doc(bag.path).set({ profile: clean(v), updatedAt: now, profileWriter: by }, { merge: true })
    bag.root.profile = v
    bag.root.profileWriter = by
    return now
  }
  if (where === 'lastRun') {
    await db.doc(bag.path).set({ coachLastRun: clean(v) }, { merge: true })
    return now
  }
  const ref = db.doc(`${bag.path}/${where.col}/${where.id}`)
  if (v == null) await ref.delete()
  else await ref.set({ value: clean(v), updatedAt: now, by })
  await db.collection(`${bag.path}/history`).add({ key: k, at: now, by, v: clean(v) })
  return now
}

export async function resolveId(opts: { user?: string; sid?: string }): Promise<string> {
  if (opts.sid) {
    const canon = opts.sid.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FIT/, '')
    const leg = await db.doc(`legacy/${canon}`).get()
    if (leg.exists) return leg.data()?.claimedBy || `legacy:${canon}`
    const pretty = `FIT-${canon.slice(0, 4)}-${canon.slice(4, 8)}-${canon.slice(8)}`
    const q = await db.collection('users').where('legacySid', '==', pretty).limit(1).get()
    if (!q.empty) return q.docs[0].id
    throw new Error('no account for that Sync ID')
  }
  if (opts.user) {
    const all = await db.collection('users').get()
    const hit = all.docs.find((d) => d.id.startsWith(opts.user!))
    if (!hit) throw new Error(`no known user ${opts.user}`)
    return hit.id
  }
  throw new Error('pass --user or --sid')
}

export const val = (bag: Bag, k: string) => bag.state[k]?.v ?? undefined
