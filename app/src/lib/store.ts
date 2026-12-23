// Local-first personal data store on Firestore + per-account IndexedDB.
// Preserves the exact get/put/update/keysWithPrefix surface screens use, while adding:
// - Per-account IndexedDB replica & durable outbox (survives offline restarts, zero cross-account leakage)
// - Debounced, coalesced, batched writes (writeBatch + single coalesced signal write per flush)
// - 3-way field/item-level merge via Firestore transactions for conflict-prone keys (day, body, session, profile)
// - Bounded initial windows + delta sync by updatedAt with a 60s clock-skew safe cursor
// - Visibility-aware minimal listeners (only user doc while visible; Talk listeners only on #/talk)
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { signedUrl, sniff, uploadMedia } from './media-store'
import { shareCode } from './crypto'
import { isConflictProneKey, mergeValue, safeCursor } from './sync-merge'
import {
  clearAccountCache,
  emptyMeta,
  loadAccountCache,
  saveAccountCache,
  type CachedEntry,
  type FailedItem,
  type OutboxItem,
  type SyncMeta,
} from './sync-db'

type Entry = CachedEntry
const QUIET = /^(push:|nlog:|nack:|loc:|coach:|chat:read$|notif:read$|train:active$|patterns$)/
const PERMANENT_CODES = new Set(['permission-denied', 'invalid-argument', 'failed-precondition'])
const DEFAULT_WINDOW_DAYS = 35
const BATCH_LIMIT = 400
const FLUSH_DEBOUNCE_MS = 250
const CURSOR_OVERLAP_MS = 60_000

const COLS: [string, string][] = [
  ['day:', 'days'], ['plan:', 'plans'], ['body:', 'snaps'], ['loc:', 'locations'],
  ['session:', 'sessions'], ['blob:', 'media'], ['exp:', 'expenses'], ['nlog:', 'nlogs'],
  ['cmsg:', 'messages'], ['creact:', 'reactions'], ['push:', 'devices'], ['nack:', 'nacks'],
  ['', 'state'],
]

const DATE_KEYED_COLS = new Set(['days', 'plans', 'snaps', 'locations', 'expenses', 'nlogs', 'nacks'])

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

function dateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000)
  return d.toISOString().slice(0, 10)
}
function shiftDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}
function cloneVal<T>(v: T): T {
  if (v == null || typeof v !== 'object') return v
  try { return structuredClone(v) } catch { return JSON.parse(JSON.stringify(v)) }
}

export type SyncStatus = {
  syncing: boolean
  hydrated: boolean
  lastSync: number | null
  error: string | null
  online: boolean
  failedCount: number
}

export type SyncMetrics = {
  reads: number
  writes: number
  batches: number
  transactions: number
  deltaPulls: number
}

class Store {
  syncId: string | null = null
  /** Partner code (FC-…), stable for this account. A legacy claim keeps the old code. */
  accountCode: string | null = null
  device = localStorage.getItem('fc.device') || (() => { const d = crypto.randomUUID(); localStorage.setItem('fc.device', d); return d })()
  status: SyncStatus = {
    syncing: false,
    hydrated: false,
    lastSync: null,
    error: null,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    failedCount: 0,
  }
  outbox: OutboxItem[] = []
  failed: FailedItem[] = []
  signal: { open?: boolean; chat?: number; hello?: boolean; at?: string } = {}
  rep: { entries: Record<string, Entry> } | null = null
  metrics: SyncMetrics = { reads: 0, writes: 0, batches: 0, transactions: 0, deltaPulls: 0 }

  /** Last value the server sent for each key, used as 3-way merge base & rollback reference. */
  private server: Record<string, Entry | undefined> = {}
  private meta: SyncMeta = emptyMeta()
  private listeners = new Set<() => void>()
  private liveUnsubs: Unsubscribe[] = []
  private talkUnsubs: Unsubscribe[] = []
  private talkRefCount = 0
  private version = 0
  private gen = 0
  private flushing = false
  private flushPromise: Promise<void> | null = null
  private pulling = false
  private pullPromise: Promise<void> | null = null
  private pullAgain = false
  private flushTimer: ReturnType<typeof setTimeout> | undefined
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private deltaTimer: ReturnType<typeof setTimeout> | undefined
  private hideTimer: ReturnType<typeof setTimeout> | undefined
  private backoffMs = 2000
  private lastCoachRunAt = ''
  private lastRemoteSignalAt = ''
  private allSnapsLoaded = false
  private hasMoreCoachMsgs = true
  private onCloseHooks = new Set<() => void>()

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  onClose = (fn: () => void) => { this.onCloseHooks.add(fn); return () => { this.onCloseHooks.delete(fn) } }
  getVersion = () => this.version
  resetMetrics() { this.metrics = { reads: 0, writes: 0, batches: 0, transactions: 0, deltaPulls: 0 } }
  private emit() {
    this.status.failedCount = this.failed.length
    this.version++
    this.listeners.forEach((f) => f())
  }

  private userRef() { return doc(db, 'users', this.syncId!) }

  private async persist(parts: { entries?: boolean; outbox?: boolean; failed?: boolean; meta?: boolean } = { entries: true, outbox: true, failed: true, meta: true }) {
    if (!this.syncId || !this.rep) return
    await saveAccountCache(this.syncId, {
      ...(parts.entries ? { entries: this.rep.entries } : {}),
      ...(parts.outbox ? { outbox: this.outbox } : {}),
      ...(parts.failed ? { failed: this.failed } : {}),
      ...(parts.meta ? { meta: this.meta } : {}),
    })
  }

  private applyServerEntry(k: string, v: unknown, t: string) {
    if (!this.rep) return
    if (v == null) this.server[k] = undefined
    else this.server[k] = { v, t }

    const queued = this.outbox.find((o) => o.k === k)
    if (queued) {
      // Keep local optimistic edits visible on screen; if conflict-prone, live-merge so coach verifications
      // show immediately without losing the user's pending edit.
      if (isConflictProneKey(k) && v != null && queued.v != null) {
        const merged = mergeValue(k, queued.base, queued.v, v)
        this.rep.entries[k] = { v: merged, t: queued.at, pending: true }
      }
      return
    }
    if (v == null) delete this.rep.entries[k]
    else this.rep.entries[k] = { v, t, pending: false }
  }

  async open(uid: string) {
    if (this.syncId === uid && this.rep && this.status.hydrated) return
    this.stopAllListeners()
    const gen = ++this.gen
    this.syncId = uid
    this.rep = { entries: {} }
    this.server = {}
    this.outbox = []
    this.failed = []
    this.meta = emptyMeta()
    this.allSnapsLoaded = false
    this.hasMoreCoachMsgs = true
    this.lastCoachRunAt = ''
    this.lastRemoteSignalAt = ''
    this.status = {
      syncing: true,
      hydrated: false,
      lastSync: null,
      error: null,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      failedCount: 0,
    }

    // 1. Hydrate immediately from per-account IndexedDB cache (enables instant cold offline launch)
    const cached = await loadAccountCache(uid)
    if (gen !== this.gen) return
    this.rep = { entries: cached.entries }
    this.outbox = cached.outbox
    this.failed = cached.failed
    this.meta = cached.meta
    this.accountCode = cached.meta.accountCode ?? null
    this.signal = cached.meta.signal || {}
    for (const [k, e] of Object.entries(cached.entries)) {
      if (!e.pending) this.server[k] = { v: e.v, t: e.t }
    }
    const hadCache = Object.keys(cached.entries).length > 0 || cached.meta.lastSync != null
    this.status.hydrated = true
    if (hadCache) {
      this.status.lastSync = cached.meta.lastSync ?? Date.now()
    }
    this.emit()

    // 2. If offline on cold launch, stop here — cached data is already on screen!
    if (!this.status.online) {
      this.status.syncing = false
      this.emit()
      return
    }

    // 3. Online: ensure user doc exists (skip getDoc on warm cache; onSnapshot delivers it in 1 read)
    const user = auth.currentUser
    const ref = this.userRef()
    let isBrandNew = false
    if (!this.accountCode) {
      try {
        const existing = await getDoc(ref)
        this.metrics.reads++
        if (gen !== this.gen) return
        if (!existing.exists()) {
          isBrandNew = true
          const code = await shareCode(uid)
          this.accountCode = code
          const now = new Date().toISOString()
          await setDoc(ref, clean({
            uid, code, email: user?.email || null, provider: user?.providerData?.[0]?.providerId || 'password',
            createdAt: now, updatedAt: now, signal: { open: false, chat: 0, hello: false },
          }))
          this.metrics.writes++
          for (const [, col] of COLS) this.meta.cursors[col] = now
          this.meta.windows.days = dateDaysAgo(DEFAULT_WINDOW_DAYS)
          this.meta.accountCode = code
          this.meta.lastSync = Date.now()
          await this.persist({ meta: true })
        } else {
          const d = existing.data() || {}
          this.accountCode = d.code || await shareCode(uid)
          this.meta.accountCode = this.accountCode
          this.signal = d.signal || {}
          this.applyServerEntry('profile', d.profile, d.updatedAt || '')
          if (d.coachLastRun) {
            this.lastCoachRunAt = d.coachLastRun.at || ''
            this.applyServerEntry('coach:lastRun', d.coachLastRun, this.lastCoachRunAt)
          }
          if (user?.email && d.email !== user.email) {
            await setDoc(ref, { email: user.email }, { merge: true })
            this.metrics.writes++
          }
        }
      } catch (e) {
        // Network went offline mid-open; if we have cache, keep going smoothly
        if (gen !== this.gen) return
        this.status.syncing = false
        this.status.error = hadCache ? null : (e as Error).message
        this.emit()
        return
      }
    }

    if (gen !== this.gen) return

    // 4. Attach single visibility-aware user doc listener
    this.attachUserListener(gen)

    // 5. Pull initial bounded window (cold) or delta since safeCursor (warm)
    if (!isBrandNew) {
      await this.pullDelta(gen)
    } else {
      this.status.lastSync = Date.now()
      this.status.syncing = false
      this.emit()
    }

    // 6. Flush any durable outbox items that survived a previous offline session
    if (this.outbox.length > 0 && gen === this.gen) {
      void this.flush()
    }
  }

  private attachUserListener(gen: number) {
    if (this.liveUnsubs.length > 0 || !this.syncId) return
    const ref = this.userRef()
    let firstSnap = true
    this.liveUnsubs.push(onSnapshot(ref, (s) => {
      if (!this.rep || gen !== this.gen) return
      this.metrics.reads++
      const d = s.data() || {}
      if (d.code) {
        this.accountCode = d.code
        this.meta.accountCode = d.code
      }
      this.signal = d.signal || {}
      this.meta.signal = this.signal
      this.applyServerEntry('profile', d.profile, d.updatedAt || '')
      if (d.coachLastRun) {
        const at = d.coachLastRun.at || ''
        this.applyServerEntry('coach:lastRun', d.coachLastRun, at)
        if (!firstSnap && at && at !== this.lastCoachRunAt) {
          this.lastCoachRunAt = at
          this.scheduleDeltaPull()
        } else if (at) {
          this.lastCoachRunAt = at
        }
      }
      const sigAt = d.signal?.at || ''
      if (!firstSnap && sigAt && sigAt !== this.lastRemoteSignalAt && !this.flushing) {
        this.lastRemoteSignalAt = sigAt
        this.scheduleDeltaPull()
      } else if (sigAt) {
        this.lastRemoteSignalAt = sigAt
      }
      firstSnap = false
      void this.persist({ entries: true, meta: true })
      this.emit()
    }, (e) => {
      if (gen !== this.gen) return
      this.status.error = e.message
      this.emit()
    }))
  }

  private scheduleDeltaPull() {
    clearTimeout(this.deltaTimer)
    this.deltaTimer = setTimeout(() => {
      if (this.syncId && this.status.online) void this.pullDelta(this.gen)
    }, 500)
  }

  /**
   * Pull changed documents across personal subcollections.
   * Cold start (no cursor): bounded recent window (35 days / latest 40-60 docs).
   * Warm start (cursor exists): delta query `updatedAt >= safeCursor(cursor, 60s)`.
   */
  async pullDelta(gen = this.gen): Promise<void> {
    if (!this.syncId || !this.rep || !this.status.online) return
    if (this.pullPromise) {
      this.pullAgain = true
      await this.pullPromise
      if (this.pullAgain && gen === this.gen) {
        this.pullAgain = false
        return this.pullDelta(gen)
      }
      return
    }
    this.pullPromise = this.runPullDelta(gen).finally(() => { this.pullPromise = null })
    return this.pullPromise
  }

  private async runPullDelta(gen: number): Promise<void> {
    this.pulling = true
    this.status.syncing = true
    this.emit()
    const uid = this.syncId!
    const syncStartedAt = new Date().toISOString()
    const cutoffDate = dateDaysAgo(DEFAULT_WINDOW_DAYS)
    const cutoffIso = new Date(Date.now() - DEFAULT_WINDOW_DAYS * 86_400_000).toISOString()

    try {
      this.metrics.deltaPulls++
      await Promise.all(COLS.map(async ([, col]) => {
        if (gen !== this.gen) return
        const colRef = collection(db, 'users', uid, col)
        const cur = this.meta.cursors[col]
        const since = safeCursor(cur, CURSOR_OVERLAP_MS)
        let q
        if (since) {
          q = query(colRef, where('updatedAt', '>=', since))
        } else if (DATE_KEYED_COLS.has(col)) {
          q = query(colRef, where(documentId(), '>=', cutoffDate))
        } else if (col === 'sessions') {
          q = query(colRef, orderBy('updatedAt', 'desc'), limit(60))
        } else if (col === 'messages') {
          q = query(colRef, orderBy('updatedAt', 'desc'), limit(40))
        } else if (col === 'reactions') {
          q = query(colRef, orderBy('updatedAt', 'desc'), limit(40))
        } else if (col === 'media') {
          q = query(colRef, where('updatedAt', '>=', cutoffIso))
        } else {
          // state, devices: tiny (<15 docs)
          q = query(colRef)
        }

        const qs = await getDocs(q)
        if (gen !== this.gen) return
        this.metrics.reads += qs.size
        let maxAt = cur || ''
        qs.forEach((d) => {
          const data = d.data() || {}
          const updatedAt = (data.updatedAt as string) || ''
          if (updatedAt > maxAt) maxAt = updatedAt
          const k = keyFor(col, d.id)
          if (data.deleted === true || data.value === null) {
            this.applyServerEntry(k, null, updatedAt)
          } else {
            this.applyServerEntry(k, data.value, updatedAt)
          }
        })
        if (col === 'messages' && !since && qs.size < 40) {
          this.hasMoreCoachMsgs = false
        }
        this.meta.cursors[col] = maxAt || syncStartedAt
      }))

      if (gen !== this.gen) return
      if (!this.meta.windows.days) this.meta.windows.days = cutoffDate
      this.meta.lastSync = Date.now()
      this.status.lastSync = this.meta.lastSync
      this.status.error = null
      await this.persist({ entries: true, meta: true })
    } catch (e) {
      if (gen !== this.gen) return
      // Keep cached data usable; record error only if we have never synced
      const msg = (e as Error).message || 'Sync failed'
      if (this.status.lastSync == null) this.status.error = msg
    } finally {
      this.pulling = false
      this.status.syncing = false
      this.emit()
    }
  }

  /** Attach live listeners for Talk screen (coach messages & reactions) only while visible on #/talk. */
  attachTalkListeners() {
    this.talkRefCount++
    if (this.talkUnsubs.length > 0 || !this.syncId || !this.status.online) return
    const uid = this.syncId!
    const gen = this.gen
    for (const col of ['messages', 'reactions'] as const) {
      const since = safeCursor(this.meta.cursors[col], CURSOR_OVERLAP_MS) || new Date(Date.now() - 86_400_000).toISOString()
      const q = query(collection(db, 'users', uid, col), where('updatedAt', '>=', since))
      this.talkUnsubs.push(onSnapshot(q, (qs) => {
        if (!this.rep || gen !== this.gen) return
        let changed = false
        qs.docChanges().forEach((ch) => {
          this.metrics.reads++
          const data = ch.doc.data() || {}
          const updatedAt = (data.updatedAt as string) || ''
          if (updatedAt > (this.meta.cursors[col] || '')) this.meta.cursors[col] = updatedAt
          const k = keyFor(col, ch.doc.id)
          if (ch.type === 'removed' || data.deleted === true || data.value === null) {
            this.applyServerEntry(k, null, updatedAt)
          } else {
            this.applyServerEntry(k, data.value, updatedAt)
          }
          changed = true
        })
        if (changed) {
          void this.persist({ entries: true, meta: true })
          this.emit()
        }
      }, () => { /* ignore when offline */ }))
    }
  }

  detachTalkListeners() {
    this.talkRefCount = Math.max(0, this.talkRefCount - 1)
    if (this.talkRefCount === 0) {
      this.talkUnsubs.forEach((u) => u())
      this.talkUnsubs = []
    }
  }

  /** On-demand single key fetch (e.g. older blob metadata or specific day). */
  async loadKey<T = unknown>(k: string): Promise<T | undefined> {
    const existing = this.get<T>(k)
    if (existing !== undefined) return existing
    if (!this.syncId || !this.rep || !this.status.online) return undefined
    const whereLoc = locate(k)
    if (whereLoc === 'profile') return this.get<T>('profile')
    try {
      const snap = await getDoc(doc(db, 'users', this.syncId, whereLoc.col, whereLoc.id))
      this.metrics.reads++
      if (!snap.exists()) return undefined
      const data = snap.data() || {}
      if (data.deleted === true || data.value === null) return undefined
      this.applyServerEntry(k, data.value, (data.updatedAt as string) || '')
      await this.persist({ entries: true })
      this.emit()
      return data.value as T
    } catch {
      return undefined
    }
  }

  /** On-demand fetch for a single date's day/plan/body/loc when navigating Calendar outside the 35-day window. */
  async loadDate(date: string): Promise<void> {
    if (!this.syncId || !this.rep || !this.status.online) return
    const windowStart = this.meta.windows.days
    if (windowStart && date >= windowStart) return
    const keys = [`day:${date}`, `plan:${date}`, `body:${date}`, `loc:${date}`]
    const missing = keys.filter((k) => this.rep!.entries[k] === undefined)
    if (!missing.length) return
    await Promise.all(missing.map((k) => this.loadKey(k)))
  }

  /** On-demand fetch of an older date range (e.g. 35 more days of history). */
  async loadOlderHistory(beforeDate?: string, days = DEFAULT_WINDOW_DAYS): Promise<number> {
    if (!this.syncId || !this.rep || !this.status.online) return 0
    const end = beforeDate || this.meta.windows.days || dateDaysAgo(DEFAULT_WINDOW_DAYS)
    const start = shiftDate(end, -days)
    const uid = this.syncId
    let loaded = 0
    await Promise.all((['days', 'plans', 'snaps', 'locations'] as const).map(async (col) => {
      const q = query(
        collection(db, 'users', uid, col),
        where(documentId(), '>=', start),
        where(documentId(), '<', end),
      )
      const qs = await getDocs(q)
      this.metrics.reads += qs.size
      loaded += qs.size
      qs.forEach((d) => {
        const data = d.data() || {}
        const k = keyFor(col, d.id)
        if (data.deleted === true || data.value === null) return
        this.applyServerEntry(k, data.value, (data.updatedAt as string) || '')
      })
    }))
    if (!this.meta.windows.days || start < this.meta.windows.days) {
      this.meta.windows.days = start
    }
    await this.persist({ entries: true, meta: true })
    this.emit()
    return loaded
  }

  /** Load all body snaps on demand (for SnapReview flipbook / full Progress timeline). */
  async loadAllSnaps(): Promise<void> {
    if (this.allSnapsLoaded || !this.syncId || !this.rep || !this.status.online) return
    const qs = await getDocs(collection(db, 'users', this.syncId, 'snaps'))
    this.metrics.reads += qs.size
    qs.forEach((d) => {
      const data = d.data() || {}
      if (data.deleted === true || data.value === null) return
      this.applyServerEntry(`body:${d.id}`, data.value, (data.updatedAt as string) || '')
    })
    this.allSnapsLoaded = true
    await this.persist({ entries: true })
    this.emit()
  }

  /** Load older coach chat messages before the earliest currently loaded message timestamp. */
  async loadOlderCoachMessages(count = 40): Promise<number> {
    if (!this.hasMoreCoachMsgs || !this.syncId || !this.rep || !this.status.online) return 0
    const existing = this.keysWithPrefix('cmsg:')
      .map((k) => this.rep?.entries[k]?.t || (this.rep?.entries[k]?.v as { at?: string } | undefined)?.at || '')
      .filter(Boolean)
      .sort()
    const oldest = existing[0]
    const colRef = collection(db, 'users', this.syncId, 'messages')
    const q = oldest
      ? query(colRef, where('updatedAt', '<', oldest), orderBy('updatedAt', 'desc'), limit(count))
      : query(colRef, orderBy('updatedAt', 'desc'), limit(count))
    const qs = await getDocs(q)
    this.metrics.reads += qs.size
    if (qs.size < count) this.hasMoreCoachMsgs = false
    qs.forEach((d) => {
      const data = d.data() || {}
      if (data.deleted === true || data.value === null) return
      this.applyServerEntry(`cmsg:${d.id}`, data.value, (data.updatedAt as string) || '')
    })
    await this.persist({ entries: true })
    this.emit()
    return qs.size
  }

  get canLoadMoreCoachMessages() { return this.hasMoreCoachMsgs }
  get historyWindowStart() { return this.meta.windows.days || dateDaysAgo(DEFAULT_WINDOW_DAYS) }

  private detachLive() {
    this.liveUnsubs.forEach((u) => u())
    this.liveUnsubs = []
    this.talkUnsubs.forEach((u) => u())
    this.talkUnsubs = []
  }

  private stopAllListeners() {
    clearTimeout(this.flushTimer)
    clearTimeout(this.retryTimer)
    clearTimeout(this.deltaTimer)
    clearTimeout(this.hideTimer)
    this.detachLive()
    this.talkRefCount = 0
  }

  async close() {
    this.stopAllListeners()
    this.gen++
    this.syncId = null
    this.rep = null
    this.accountCode = null
    this.outbox = []
    this.failed = []
    this.server = {}
    this.meta = emptyMeta()
    this.status = {
      syncing: false,
      hydrated: false,
      lastSync: null,
      error: null,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      failedCount: 0,
    }
    this.onCloseHooks.forEach((fn) => { try { fn() } catch { /* ignore */ } })
    this.emit()
  }

  async forget(wipeCache = false) {
    const uid = this.syncId
    await this.close()
    if (wipeCache && uid) await clearAccountCache(uid)
  }

  get<T>(k: string): T | undefined {
    const e = this.rep?.entries[k]
    return (e?.v ?? undefined) as T | undefined
  }
  keysWithPrefix(p: string) {
    if (!this.rep) return []
    return Object.keys(this.rep.entries).filter((k) => k.startsWith(p) && this.rep!.entries[k].v != null).sort()
  }
  has() { return !!this.rep && (Object.keys(this.rep.entries).length > 0 || this.status.lastSync !== null || this.status.hydrated) }

  async put(k: string, v: unknown) {
    if (!this.rep || !this.syncId) throw new Error('No profile open')
    const now = new Date().toISOString()
    const op: 'set' | 'delete' = v == null ? 'delete' : 'set'
    const cleaned = v == null ? null : clean(cloneVal(v))

    if (cleaned == null) delete this.rep.entries[k]
    else this.rep.entries[k] = { v: cleaned, t: now, pending: true }

    // Coalesce into durable outbox while preserving the original pre-edit server base for 3-way merge
    const idx = this.outbox.findIndex((o) => o.k === k)
    if (idx >= 0) {
      const prev = this.outbox[idx]
      this.outbox[idx] = { ...prev, v: cleaned, op, at: now }
    } else {
      const srv = this.server[k]
      this.outbox.push({
        id: crypto.randomUUID(),
        k,
        v: cleaned,
        op,
        base: srv ? cloneVal(srv.v) : undefined,
        baseAt: srv?.t,
        at: now,
        attempts: 0,
      })
    }

    // Persist locally first so the write survives app crash/restart even offline
    await this.persist({ entries: true, outbox: true })
    this.emit()

    // Schedule debounced batched flush when online
    if (this.status.online) {
      this.scheduleFlush()
    }
  }

  async update<T>(k: string, fn: (prev: T | undefined) => T) {
    await this.put(k, fn(this.get<T>(k)))
  }

  private scheduleFlush(ms = FLUSH_DEBOUNCE_MS) {
    clearTimeout(this.flushTimer)
    this.flushTimer = setTimeout(() => { void this.flush() }, ms)
  }

  async flush(): Promise<void> {
    clearTimeout(this.flushTimer)
    if (this.flushPromise) return this.flushPromise
    if (!this.syncId || !this.rep || !this.status.online || this.outbox.length === 0) return
    this.flushPromise = this.runFlush().finally(() => { this.flushPromise = null })
    return this.flushPromise
  }

  private async runFlush(): Promise<void> {
    this.flushing = true
    this.status.syncing = true
    this.emit()

    const uid = this.syncId!
    const gen = this.gen
    let needSignal = false
    let addedChat = 0
    let firstHello = false

    const trackSignal = (o: OutboxItem) => {
      if (QUIET.test(o.k)) return
      needSignal = true
      if (o.k.startsWith('cmsg:') && (o.v as { from?: string } | null)?.from === 'me') addedChat++
      if (o.k === 'profile' && !!(o.v as { onboarded?: boolean } | null)?.onboarded && !localStorage.getItem(`fc.hello.${uid}`)) {
        localStorage.setItem(`fc.hello.${uid}`, '1')
        firstHello = true
      }
    }

    const markSucceeded = (o: OutboxItem, finalVal: unknown, now: string) => {
      const i = this.outbox.findIndex((x) => x.id === o.id && x.at === o.at)
      if (i >= 0) this.outbox.splice(i, 1)
      if (this.rep && !this.outbox.some((x) => x.k === o.k)) {
        if (finalVal == null) {
          delete this.rep.entries[o.k]
          this.server[o.k] = undefined
        } else {
          this.rep.entries[o.k] = { v: finalVal, t: now, pending: false }
          this.server[o.k] = { v: finalVal, t: now }
        }
      }
    }

    const moveToFailed = (o: OutboxItem, code: string, error: string) => {
      const i = this.outbox.findIndex((x) => x.id === o.id && x.at === o.at)
      if (i >= 0) this.outbox.splice(i, 1)
      this.failed = this.failed.filter((f) => f.k !== o.k)
      this.failed.push({ ...o, code, error, failedAt: new Date().toISOString() })
    }

    try {
      while (this.outbox.length > 0 && this.status.online && gen === this.gen) {
        // Snapshot up to BATCH_LIMIT items
        const chunk = this.outbox.slice(0, BATCH_LIMIT)
        const txItems = chunk.filter((o) => o.op === 'set' && isConflictProneKey(o.k))
        const batchItems = chunk.filter((o) => !(o.op === 'set' && isConflictProneKey(o.k)) && o.k !== 'coach:lastRun')
        const ignored = chunk.filter((o) => o.k === 'coach:lastRun')
        for (const ig of ignored) markSucceeded(ig, ig.v, new Date().toISOString())

        // 1. Flush conflict-prone keys via 3-way merge transactions
        for (const o of txItems) {
          if (!this.status.online || gen !== this.gen) break
          const now = new Date().toISOString()
          try {
            const merged = await this.writeTransaction(uid, o, now)
            trackSignal(o)
            markSucceeded(o, merged, now)
            this.status.error = null
            this.backoffMs = 2000
          } catch (e) {
            const code = (e as { code?: string }).code || ''
            const msg = (e as Error).message || 'Save failed'
            if (PERMANENT_CODES.has(code)) {
              moveToFailed(o, code, msg)
              this.status.error = msg
            } else {
              o.attempts++
              o.lastError = msg
              throw e
            }
          }
        }

        // 2. Flush all non-conflicting keys + single coalesced signal in ONE writeBatch
        const buildSignal = () => {
          const now = new Date().toISOString()
          const next = {
            open: true,
            chat: (this.signal.chat || 0) + addedChat,
            hello: firstHello || !!this.signal.hello,
            at: now,
          }
          this.signal = next
          this.meta.signal = next
          this.lastRemoteSignalAt = now
          return next
        }

        if (batchItems.length > 0 && this.status.online && gen === this.gen) {
          const now = new Date().toISOString()
          for (const o of batchItems) trackSignal(o)
          try {
            const batch = writeBatch(db)
            for (const o of batchItems) {
              const whereLoc = locate(o.k)
              if (whereLoc === 'profile') continue
              if (!whereLoc.id) throw Object.assign(new Error('Invalid empty document id'), { code: 'invalid-argument' })
              const ref = doc(db, 'users', uid, whereLoc.col, whereLoc.id)
              if (o.op === 'delete') {
                batch.set(ref, { value: null, deleted: true, updatedAt: now })
              } else {
                batch.set(ref, { value: clean(o.v), updatedAt: now })
              }
            }
            if (needSignal) {
              batch.set(this.userRef(), { signal: buildSignal() }, { merge: true })
            }
            await batch.commit()
            this.metrics.batches++
            this.metrics.writes += batchItems.length + (needSignal ? 1 : 0)
            for (const o of batchItems) markSucceeded(o, o.op === 'delete' ? null : o.v, now)
            needSignal = false
            addedChat = 0
            firstHello = false
            this.status.error = null
            this.backoffMs = 2000
          } catch (e) {
            const code = (e as { code?: string }).code || ''
            if (PERMANENT_CODES.has(code)) {
              // Half-failed batch isolation: retry items one by one so valid writes still commit
              for (const o of batchItems) {
                const itemNow = new Date().toISOString()
                const whereLoc = locate(o.k)
                if (whereLoc === 'profile') { markSucceeded(o, o.v, itemNow); continue }
                try {
                  if (!whereLoc.id) throw Object.assign(new Error('Invalid empty document id'), { code: 'invalid-argument' })
                  const ref = doc(db, 'users', uid, whereLoc.col, whereLoc.id)
                  if (o.op === 'delete') await setDoc(ref, { value: null, deleted: true, updatedAt: itemNow })
                  else await setDoc(ref, { value: clean(o.v), updatedAt: itemNow })
                  this.metrics.writes++
                  markSucceeded(o, o.op === 'delete' ? null : o.v, itemNow)
                } catch (ie) {
                  const icode = (ie as { code?: string }).code || ''
                  const imsg = (ie as Error).message || 'Save failed'
                  if (PERMANENT_CODES.has(icode)) {
                    moveToFailed(o, icode, imsg)
                    this.status.error = imsg
                  } else {
                    o.attempts++
                    o.lastError = imsg
                    throw ie
                  }
                }
              }
            } else {
              for (const o of batchItems) {
                o.attempts++
                o.lastError = (e as Error).message || 'Network error'
              }
              throw e
            }
          }
        }

        // 3. If transactions needed a signal update and there was no batch to piggyback on, send 1 signal write
        if (needSignal && this.status.online && gen === this.gen) {
          await setDoc(this.userRef(), { signal: buildSignal() }, { merge: true })
          this.metrics.writes++
          needSignal = false
          addedChat = 0
          firstHello = false
        }

        await this.persist({ entries: true, outbox: true, failed: true, meta: true })
      }
      if (gen === this.gen && this.outbox.length === 0) {
        this.meta.lastSync = Date.now()
        this.status.lastSync = this.meta.lastSync
        await this.persist({ meta: true })
      }
    } catch (e) {
      if (gen === this.gen) {
        this.status.error = (e as Error).message || 'Sync paused'
        await this.persist({ outbox: true, failed: true })
        // Transient error: schedule exponential backoff retry
        if (this.status.online && this.outbox.length > 0) {
          clearTimeout(this.retryTimer)
          const wait = this.backoffMs
          this.backoffMs = Math.min(this.backoffMs * 2, 60_000)
          this.retryTimer = setTimeout(() => { void this.flush() }, wait)
        }
      }
    } finally {
      this.flushing = false
      this.status.syncing = false
      this.emit()
    }
  }

  private async writeTransaction(uid: string, o: OutboxItem, now: string): Promise<unknown> {
    if (o.k === 'profile') {
      const ref = doc(db, 'users', uid)
      const merged = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref)
        this.metrics.reads++
        const remoteProfile = snap.exists() ? snap.data()?.profile : undefined
        const next = clean(mergeValue('profile', o.base, o.v, remoteProfile))
        tx.set(ref, { profile: next, updatedAt: now, profileWriter: 'user' }, { merge: true })
        return next
      })
      this.metrics.transactions++
      this.metrics.writes++
      return merged
    }
    const whereLoc = locate(o.k)
    if (whereLoc === 'profile') return o.v
    const ref = doc(db, 'users', uid, whereLoc.col, whereLoc.id)
    const merged = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref)
      this.metrics.reads++
      const data = snap.exists() ? snap.data() : undefined
      const remoteVal = data && !data.deleted ? data.value : undefined
      const next = clean(mergeValue(o.k, o.base, o.v, remoteVal))
      tx.set(ref, { value: next, updatedAt: now })
      return next
    })
    this.metrics.transactions++
    this.metrics.writes++
    return merged
  }

  /** Move one or all permanently failed items back to the outbox and flush. */
  async retryFailed(id?: string): Promise<void> {
    const pick = id ? this.failed.filter((f) => f.id === id) : [...this.failed]
    if (!pick.length) return
    this.failed = id ? this.failed.filter((f) => f.id !== id) : []
    for (const f of pick) {
      const { code: _c, error: _e, failedAt: _fa, ...item } = f
      this.outbox.push({ ...item, attempts: 0, lastError: undefined })
    }
    this.status.error = null
    await this.persist({ outbox: true, failed: true })
    this.emit()
    await this.flush()
  }

  /** Discard a permanently failed item and restore the server's value for that key. */
  async discardFailed(id: string): Promise<void> {
    const hit = this.failed.find((f) => f.id === id)
    if (!hit) return
    this.failed = this.failed.filter((f) => f.id !== id)
    if (this.rep && !this.outbox.some((o) => o.k === hit.k)) {
      const srv = this.server[hit.k]
      if (srv) this.rep.entries[hit.k] = { ...srv, pending: false }
      else delete this.rep.entries[hit.k]
    }
    if (this.failed.length === 0) this.status.error = null
    await this.persist({ entries: true, failed: true })
    this.emit()
  }

  /** Immediate sync: flush outbox and pull any remote deltas. */
  async sync() {
    await this.flush()
    if (this.status.online && this.syncId) {
      await this.pullDelta(this.gen)
    }
  }

  handleVisibilityChange(visible: boolean) {
    if (!this.syncId) return
    if (!visible) {
      // Flush pending writes right away when app goes to background, then detach live listeners after 15s
      if (this.outbox.length > 0 && this.status.online) void this.flush()
      clearTimeout(this.hideTimer)
      this.hideTimer = setTimeout(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          this.detachLive()
        }
      }, 15_000)
      return
    }
    clearTimeout(this.hideTimer)
    if (this.status.online) {
      const gen = this.gen
      this.attachUserListener(gen)
      if (this.talkRefCount > 0) {
        this.talkRefCount--
        this.attachTalkListeners()
      }
      const stale = !this.status.lastSync || Date.now() - this.status.lastSync > 10_000
      if (stale) void this.pullDelta(gen)
      if (this.outbox.length > 0) void this.flush()
    }
  }

  handleOnline(online: boolean) {
    this.status.online = online
    this.emit()
    if (online && this.syncId) {
      this.backoffMs = 2000
      this.attachUserListener(this.gen)
      void this.flush().then(() => this.pullDelta(this.gen))
    }
  }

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

const gStore = globalThis as unknown as { __fcStore?: Store; __fcStoreBound?: boolean }
export const store: Store = gStore.__fcStore ?? (gStore.__fcStore = new Store())

if (!gStore.__fcStoreBound) {
  gStore.__fcStoreBound = true
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => store.handleOnline(true))
    window.addEventListener('offline', () => store.handleOnline(false))
    window.addEventListener('pagehide', () => { if (store.outbox.length > 0 && store.status.online) void store.flush() })
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      store.handleVisibilityChange(document.visibilityState === 'visible')
    })
  }
}
