// Per-account IndexedDB cache & durable outbox.
// Every account (uid) gets its own isolated IDB database so signing out or switching accounts can never leak data.
import { createStore, get, set, clear, type UseStore } from 'idb-keyval'

export type CachedEntry = {
  v: unknown
  t: string
  pending?: boolean
}

export type OutboxItem = {
  id: string
  k: string
  v: unknown
  op: 'set' | 'delete'
  /** Snapshot of the last known server value before the first un-flushed local edit to this key. */
  base?: unknown
  baseAt?: string
  at: string
  attempts: number
  lastError?: string
}

export type FailedItem = OutboxItem & {
  code: string
  error: string
  failedAt: string
}

export type SyncMeta = {
  cursors: Record<string, string>
  windows: Record<string, string>
  accountCode?: string | null
  signal?: { open?: boolean; chat?: number; hello?: boolean; at?: string }
  lastSync?: number | null
}

export type AccountCache = {
  entries: Record<string, CachedEntry>
  outbox: OutboxItem[]
  failed: FailedItem[]
  meta: SyncMeta
}

const stores = new Map<string, UseStore>()

function dbFor(uid: string): UseStore | null {
  if (typeof indexedDB === 'undefined') return null
  let s = stores.get(uid)
  if (!s) {
    s = createStore(`fc-sync-v1-${uid}`, 'kv')
    stores.set(uid, s)
  }
  return s
}

export function emptyMeta(): SyncMeta {
  return { cursors: {}, windows: {}, accountCode: null, signal: {}, lastSync: null }
}

export async function loadAccountCache(uid: string): Promise<AccountCache> {
  const s = dbFor(uid)
  if (!s) return { entries: {}, outbox: [], failed: [], meta: emptyMeta() }
  try {
    const [entries, outbox, failed, meta] = await Promise.all([
      get<Record<string, CachedEntry>>('entries', s),
      get<OutboxItem[]>('outbox', s),
      get<FailedItem[]>('failed', s),
      get<SyncMeta>('meta', s),
    ])
    return {
      entries: entries && typeof entries === 'object' ? entries : {},
      outbox: Array.isArray(outbox) ? outbox : [],
      failed: Array.isArray(failed) ? failed : [],
      meta: meta && typeof meta === 'object'
        ? { cursors: meta.cursors || {}, windows: meta.windows || {}, accountCode: meta.accountCode ?? null, signal: meta.signal || {}, lastSync: meta.lastSync ?? null }
        : emptyMeta(),
    }
  } catch {
    return { entries: {}, outbox: [], failed: [], meta: emptyMeta() }
  }
}

export async function saveAccountCache(
  uid: string,
  patch: Partial<{ entries: Record<string, CachedEntry>; outbox: OutboxItem[]; failed: FailedItem[]; meta: SyncMeta }>,
): Promise<void> {
  const s = dbFor(uid)
  if (!s) return
  try {
    const ops: Promise<void>[] = []
    if (patch.entries !== undefined) ops.push(set('entries', patch.entries, s))
    if (patch.outbox !== undefined) ops.push(set('outbox', patch.outbox, s))
    if (patch.failed !== undefined) ops.push(set('failed', patch.failed, s))
    if (patch.meta !== undefined) ops.push(set('meta', patch.meta, s))
    await Promise.all(ops)
  } catch {
    // Private browsing or quota full; in-memory state still works
  }
}

export async function clearAccountCache(uid: string): Promise<void> {
  const s = dbFor(uid)
  if (!s) return
  try {
    await clear(s)
  } catch {
    // ignore
  }
}
