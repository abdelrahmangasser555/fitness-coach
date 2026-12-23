// Load and save one account in the same key shape the app and the old coach CLI used.
import { admin, db } from './admin.ts'
import { isConflictProneKey, mergeValue } from '../../src/lib/sync-merge.ts'

export const COLS: [string, string][] = [
  ['day:', 'days'], ['plan:', 'plans'], ['body:', 'snaps'], ['loc:', 'locations'],
  ['session:', 'sessions'], ['blob:', 'media'], ['exp:', 'expenses'], ['nlog:', 'nlogs'],
  ['cmsg:', 'messages'], ['creact:', 'reactions'], ['push:', 'devices'], ['nack:', 'nacks'],
]
export const ALL_COLS: [string, string][] = [...COLS, ['', 'state']]

export type Entry = { v: unknown; t: string; d?: string }
export type Bag = {
  id: string
  path: string
  root: Record<string, any>
  code: string
  state: Record<string, Entry>
  /** set when a write changed something a share is derived from */
  dirty?: boolean
  /** subcollections already fully loaded into state (used by partial/lazy loaders) */
  loadedCols?: Set<string>
}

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

/** Build an in-memory Bag from an already-fetched root user document (0 extra Firestore reads). */
export function bagFromRoot(id: string, root: Record<string, any>): Bag {
  const path = rootPath(id)
  const state: Record<string, Entry> = {}
  if (root.profile) state.profile = { v: root.profile, t: root.updatedAt || '', d: root.profileWriter || 'user' }
  if (root.coachLastRun) state['coach:lastRun'] = { v: root.coachLastRun, t: root.coachLastRun.at || '', d: 'coach' }
  return { id, path, root, code: root.code || '', state, loadedCols: new Set() }
}

/** Fetch specific keys into an existing Bag using a single batched db.getAll() call. */
export async function loadKeysInto(bag: Bag, keys: string[]): Promise<void> {
  const refs: { k: string; ref: FirebaseFirestore.DocumentReference }[] = []
  const seen = new Set<string>()
  for (const k of keys) {
    if (seen.has(k) || k in bag.state) continue
    seen.add(k)
    const where = locate(k)
    if (where === 'profile' || where === 'lastRun') continue
    refs.push({ k, ref: db.doc(`${bag.path}/${where.col}/${where.id}`) })
  }
  if (!refs.length) return
  const snaps = await db.getAll(...refs.map((r) => r.ref))
  for (let i = 0; i < refs.length; i++) {
    const s = snaps[i]
    if (!s.exists) continue
    const data = s.data() || {}
    if (data.deleted === true || data.value === null) continue
    bag.state[refs[i].k] = { v: data.value, t: data.updatedAt || '', d: data.by || 'user' }
  }
}

/** Lazily load only the requested subcollections into an existing Bag. */
export async function loadColsInto(bag: Bag, cols: string[]): Promise<void> {
  const loaded = bag.loadedCols ?? (bag.loadedCols = new Set())
  const todo = ALL_COLS.filter(([, col]) => cols.includes(col) && !loaded.has(col))
  await Promise.all(todo.map(async ([pre, col]) => {
    const qs = await db.collection(`${bag.path}/${col}`).get()
    qs.forEach((d) => {
      const data = d.data() || {}
      if (data.deleted === true || data.value === null) return
      const k = pre ? pre + d.id : d.id
      bag.state[k] = { v: data.value, t: data.updatedAt || '', d: data.by || 'user' }
    })
    loaded.add(col)
  }))
}

export async function loadBag(id: string, opts?: { cols?: string[]; root?: Record<string, any> }): Promise<Bag> {
  let root = opts?.root
  if (!root) {
    const snap = await db.doc(rootPath(id)).get()
    if (!snap.exists) throw new Error('no such account')
    root = snap.data() || {}
  }
  const bag = bagFromRoot(id, root)
  const wanted = opts?.cols ?? ALL_COLS.map(([, c]) => c)
  await loadColsInto(bag, wanted)
  return bag
}

const AUDIT_HISTORY_KEY = /^(day|body|plan|session|cmsg):|^coach:notes$/

export async function putKey(bag: Bag, k: string, v: unknown, by = 'coach') {
  const now = new Date().toISOString()
  if (/^(day|body|plan|session):/.test(k) || k === 'profile') bag.dirty = true
  const where = locate(k)

  if (where === 'profile') {
    const ref = db.doc(bag.path)
    const cleaned = clean(v)
    const merged = v == null ? null : await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      const current = snap.exists ? snap.data()?.profile : undefined
      const next = current ? clean(mergeValue('profile', undefined, current, cleaned)) : cleaned
      tx.set(ref, { profile: next, updatedAt: now, profileWriter: by }, { merge: true })
      return next
    })
    if (merged == null) delete bag.state[k]
    else bag.state[k] = { v: merged, t: now, d: by }
    bag.root.profile = merged
    bag.root.profileWriter = by
    return now
  }

  if (where === 'lastRun') {
    if (v == null) delete bag.state[k]
    else bag.state[k] = { v, t: now, d: by }
    await db.doc(bag.path).set({ coachLastRun: clean(v) }, { merge: true })
    return now
  }

  const ref = db.doc(`${bag.path}/${where.col}/${where.id}`)
  let finalVal: unknown = v == null ? null : clean(v)

  if (v == null) {
    delete bag.state[k]
    // Tombstone write so client delta sync (updatedAt >= safeCursor) propagates deletions across devices
    await ref.set({ value: null, deleted: true, updatedAt: now, by })
  } else if (isConflictProneKey(k)) {
    finalVal = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      const data = snap.exists ? snap.data() : undefined
      const current = data && !data.deleted ? data.value : undefined
      const next = current ? clean(mergeValue(k, undefined, current, finalVal)) : finalVal
      tx.set(ref, { value: next, updatedAt: now, by })
      return next
    })
    bag.state[k] = { v: finalVal, t: now, d: by }
  } else {
    bag.state[k] = { v: finalVal, t: now, d: by }
    await ref.set({ value: finalVal, updatedAt: now, by })
  }

  if (AUDIT_HISTORY_KEY.test(k)) {
    await db.collection(`${bag.path}/history`).add({ key: k, at: now, by, v: finalVal })
  }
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
    if (opts.user.length >= 20) {
      const exact = await db.doc(`users/${opts.user}`).get()
      if (exact.exists) return exact.id
    }
    const fp = admin.firestore.FieldPath.documentId()
    const q = await db.collection('users').orderBy(fp).startAt(opts.user).endAt(opts.user + '\uf8ff').limit(1).get()
    if (!q.empty) return q.docs[0].id
    throw new Error(`no known user ${opts.user}`)
  }
  throw new Error('pass --user or --sid')
}

export const val = (bag: Bag, k: string) => bag.state[k]?.v ?? undefined
