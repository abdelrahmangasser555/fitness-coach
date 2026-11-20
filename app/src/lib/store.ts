// Personal data on Firestore, with the same get/put surface the screens already use.
// Realtime listeners keep the in-memory map fresh. Offline reads and writes use Firestore's persistent cache.
// Every subcollection document is `{ value, updatedAt }` so arrays (meals, notes, expenses) survive as values.
import { doc, collection, onSnapshot, setDoc, deleteDoc, getDoc, disableNetwork, enableNetwork, type Unsubscribe } from 'firebase/firestore'
import { auth, db } from './firebase'
import { signedUrl, sniff, uploadMedia } from './media-store'
import { shareCode } from './crypto'

type Entry = { v: unknown; t: string; pending?: boolean }
const QUIET = /^(push:|nlog:|nack:|loc:|coach:|chat:read$|notif:read$|train:active$|patterns$)/

const COLS: [string, string][] = [
  ['day:', 'days'], ['plan:', 'plans'], ['body:', 'snaps'], ['loc:', 'locations'],
  ['session:', 'sessions'], ['blob:', 'media'], ['exp:', 'expenses'], ['nlog:', 'nlogs'],
  ['cmsg:', 'messages'], ['creact:', 'reactions'], ['push:', 'devices'], ['nack:', 'nacks'],
  ['', 'state'],
]

export function clean<T>(v: T): T {
  if (Array.isArray(v)) return v.map((x) => clean(x)) as T
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) if (val !== undefined) o[k] = clean(val)
    return o as T
  }
  return v
}

function locate(k: string): { col: string; id: string } | 'profile' {
  if (k === 'profile') return 'profile'
  for (const [pre, col] of COLS) if (pre && k.startsWith(pre)) return { col, id: k.slice(pre.length) }
  return { col: 'state', id: k }
}
function keyFor(col: string, id: string) {
  const hit = COLS.find(([, c]) => c === col)
  return !hit || hit[0] === '' ? id : hit[0] + id
}

class Store {
  syncId: string | null = null
  /** Partner code (FC-…), stable for this account. A legacy claim keeps the old code. */
  accountCode: string | null = null
  device = localStorage.getItem('fc.device') || (() => { const d = crypto.randomUUID(); localStorage.setItem('fc.device', d); return d })()
  status: { syncing: boolean; lastSync: number | null; error: string | null; online: boolean } = { syncing: false, lastSync: null, error: null, online: navigator.onLine }
  outbox: { k: string; v: unknown }[] = []
  signal: { open?: boolean; chat?: number; hello?: boolean; at?: string } = {}
  rep: { entries: Record<string, Entry> } | null = null
  /** Last value the server sent for each key, so a write the server refuses can roll back to it. */
  private server: Record<string, Entry | undefined> = {}
  private listeners = new Set<() => void>()
  private unsubs: Unsubscribe[] = []
  private version = 0
  private gen = 0
  private flushing = false

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  getVersion = () => this.version
  private emit() { this.version++; this.listeners.forEach((f) => f()) }

  private userRef() { return doc(db, 'users', this.syncId!) }

  async open(uid: string) {
    if (this.syncId === uid && this.rep && this.unsubs.length) return
    this.stop()
    const gen = ++this.gen
    this.syncId = uid
    this.rep = { entries: {} }
    this.status = { ...this.status, syncing: true, lastSync: null, error: null }
    const user = auth.currentUser
    const ref = this.userRef()
    const existing = await getDoc(ref)
    if (!existing.exists()) {
      const code = await shareCode(uid)
      this.accountCode = code
      await setDoc(ref, clean({
        uid, code, email: user?.email || null, provider: user?.providerData?.[0]?.providerId || 'password',
        createdAt: new Date().toISOString(), signal: { open: false, chat: 0, hello: false },
      }))
    } else {
      this.accountCode = existing.data()?.code || await shareCode(uid)
      if (user?.email && existing.data()?.email !== user.email) await setDoc(ref, { email: user.email }, { merge: true })
    }
    if (gen !== this.gen) return
    let left = COLS.length + 1
    const arm = () => { if (--left === 0 && gen === this.gen) { this.status.lastSync = Date.now(); this.status.syncing = false; this.emit() } }
    const apply = (k: string, v: unknown, t: string) => {
      if (!this.rep) return
      this.server[k] = v == null ? undefined : { v, t }
      // keep my own unsent edit on screen; anything else (the coach verifying a meal, a new note, a plan)
      // shows the moment Firestore delivers it, even if an earlier write of mine for this key failed
      if (this.rep.entries[k]?.pending && this.outbox.some((o) => o.k === k)) return
      if (v == null) delete this.rep.entries[k]
      else this.rep.entries[k] = { v, t }
    }
    let userSeen = false
    this.unsubs.push(onSnapshot(ref, (s) => {
      const d = s.data() || {}
      if (d.code) this.accountCode = d.code
      this.signal = d.signal || {}
      apply('profile', d.profile, d.updatedAt || '')
      if (d.coachLastRun) apply('coach:lastRun', d.coachLastRun, d.coachLastRun.at || '')
      this.emit()
      if (!userSeen) { userSeen = true; arm() }
    }, (e) => { this.status.error = e.message; if (!userSeen) { userSeen = true; arm() }; this.emit() }))
    for (const [, col] of COLS) {
      let seen = false
      this.unsubs.push(onSnapshot(collection(db, 'users', uid, col), (qs) => {
        if (!this.rep || gen !== this.gen) return
        qs.docChanges().forEach((ch) => {
          const k = keyFor(col, ch.doc.id)
          if (ch.type === 'removed') { if (!this.rep!.entries[k]?.pending) delete this.rep!.entries[k] }
          else apply(k, ch.doc.data().value, ch.doc.data().updatedAt || '')
        })
        this.emit()
        if (!seen) { seen = true; arm() }
      }, () => { if (!seen) { seen = true; arm() } }))
    }
    this.emit()
  }

  private stop() { this.unsubs.forEach((u) => u()); this.unsubs = [] }
  async close() {
    this.stop(); this.gen++
    this.syncId = null; this.rep = null; this.accountCode = null; this.outbox = []; this.server = {}
    this.emit()
  }
  async forget() { await this.close() }

  get<T>(k: string): T | undefined {
    const e = this.rep?.entries[k]
    return (e?.v ?? undefined) as T | undefined
  }
  keysWithPrefix(p: string) {
    if (!this.rep) return []
    return Object.keys(this.rep.entries).filter((k) => k.startsWith(p) && this.rep!.entries[k].v != null).sort()
  }
  has() { return !!this.rep && (Object.keys(this.rep.entries).length > 0 || this.status.lastSync !== null) }

  async put(k: string, v: unknown) {
    if (!this.rep || !this.syncId) throw new Error('No profile open')
    if (v == null) delete this.rep.entries[k]
    else this.rep.entries[k] = { v, t: new Date().toISOString(), pending: true }
    this.outbox = this.outbox.filter((o) => o.k !== k)
    this.outbox.push({ k, v })
    this.emit()
    await this.flush()
  }
  async update<T>(k: string, fn: (prev: T | undefined) => T) { await this.put(k, fn(this.get<T>(k))) }

  async flush() {
    if (this.flushing || !this.syncId || !this.rep) return
    this.flushing = true
    try {
      while (this.outbox.length) {
        const o = this.outbox[0]
        await this.write(o.k, o.v)
        // a put() of the same key while this write was in flight replaced the entry; keep the newer one queued
        if (this.outbox[0] === o) this.outbox.shift()
        const cur = this.rep.entries[o.k]
        if (cur?.pending && !this.outbox.some((x) => x.k === o.k)) cur.pending = false
        this.status.error = null
      }
    } catch (e) {
      this.status.error = (e as Error).message || 'Save failed'
      // the server will never accept this write (rules / bad data): drop it so it can't block every later
      // save, put back what the server has, and carry on with the rest. Network errors stay queued.
      const code = (e as { code?: string }).code
      if (code === 'permission-denied' || code === 'invalid-argument' || code === 'failed-precondition') {
        const bad = this.outbox.shift()
        if (bad && this.rep && !this.outbox.some((o) => o.k === bad.k)) {
          const srv = this.server[bad.k]
          if (srv) this.rep.entries[bad.k] = { ...srv }; else delete this.rep.entries[bad.k]
        }
        if (this.outbox.length) setTimeout(() => void this.flush(), 0)
      }
    } finally {
      this.flushing = false
      this.emit()
    }
  }

  private async write(k: string, v: unknown) {
    const now = new Date().toISOString()
    if (k === 'profile') {
      await setDoc(this.userRef(), clean({ profile: v, updatedAt: now, profileWriter: 'user' }), { merge: true })
    } else if (k === 'coach:lastRun') {
      return
    } else {
      const where = locate(k)
      if (where === 'profile') return
      const ref = doc(db, 'users', this.syncId!, where.col, where.id)
      if (v == null) await deleteDoc(ref)
      else await setDoc(ref, { value: clean(v), updatedAt: now })
    }
    if (!QUIET.test(k)) {
      const addedChat = k.startsWith('cmsg:') && (v as { from?: string } | null)?.from === 'me'
      const chat = (this.signal.chat || 0) + (addedChat ? 1 : 0)
      const firstHello = k === 'profile' && !!(v as { onboarded?: boolean } | null)?.onboarded && !localStorage.getItem(`fc.hello.${this.syncId}`)
      if (firstHello) localStorage.setItem(`fc.hello.${this.syncId}`, '1')
      const signal = { open: true, chat, hello: firstHello || !!this.signal.hello, at: now }
      this.signal = signal
      await setDoc(this.userRef(), { signal }, { merge: true })
    }
  }

  sync() { return this.flush() }

  async putBytes(bytes: Uint8Array, onProgress?: (p: number) => void): Promise<string[]> {
    if (!this.syncId) throw new Error('No profile open')
    const { type, ext } = sniff(bytes)
    const path = `users/${this.syncId}/media/${crypto.randomUUID()}.${ext}`
    await uploadMedia(path, bytes, type, onProgress)
    return [path]
  }
  async getBytes(ids: string[]): Promise<Uint8Array> {
    const parts = await Promise.all(ids.map(async (id) => {
      if (!id.includes('/')) throw new Error('Image unavailable')
      const res = await fetch(await signedUrl(id))
      if (!res.ok) throw new Error('Image unavailable')
      return new Uint8Array(await res.arrayBuffer())
    }))
    const out = new Uint8Array(parts.reduce((a, p) => a + p.byteLength, 0))
    let o = 0
    for (const p of parts) { out.set(p, o); o += p.byteLength }
    return out
  }
}

export const store = new Store()
window.addEventListener('online', () => { store.status.online = true; void store.flush() })
// Phones freeze background tabs; the Firestore stream can come back stale and catch up slowly. When the app
// returns after a while, restart the connection so coach changes made meanwhile land at once.
let hiddenAt = 0
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
  if (hiddenAt && Date.now() - hiddenAt > 30_000 && store.syncId) {
    void (async () => { try { await disableNetwork(db); await enableNetwork(db) } catch { /* stays on the old stream */ } void store.flush() })()
  }
  hiddenAt = 0
})
window.addEventListener('offline', () => { store.status.online = false })
