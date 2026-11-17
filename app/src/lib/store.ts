// Event-sourced key/value store on top of here.now Site Data.
// Every write appends an encrypted op {k, v} to the "ops" collection. Records are listed newest-first,
// so each device keeps a local replica and only pulls records newer than the last one it has seen.
// Last write (by server createdAt) wins. v === null is a tombstone.
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'
import { deriveKeys, encryptJson, decryptJson, encryptBytes, decryptBytes, type Keys } from './crypto'

const BASE = './.herenow/data'
const MAX_E = 15200

type Rec = { id: string; data: { o: string; e: string }; createdAt: string }
export type Entry = { v: unknown; t: string; pending?: boolean }
type Replica = { owner: string; entries: Record<string, Entry>; top: string }
type Out = { k: string; v: unknown; ts: number; tries: number }

const recKey = (r: Rec) => `${r.createdAt}|${r.id}`

class Store {
  keys: Keys | null = null
  syncId: string | null = null
  rep: Replica | null = null
  outbox: Out[] = []
  listeners = new Set<() => void>()
  status: { syncing: boolean; lastSync: number | null; error: string | null; online: boolean } = { syncing: false, lastSync: null, error: null, online: navigator.onLine }
  device = localStorage.getItem('fc.device') || (() => { const d = crypto.randomUUID(); localStorage.setItem('fc.device', d); return d })()
  private version = 0
  private syncP: Promise<void> | null = null

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  getVersion = () => this.version
  private emit() { this.version++; this.listeners.forEach((f) => f()) }

  async open(syncId: string) {
    this.syncId = syncId
    this.keys = await deriveKeys(syncId)
    const saved = await idbGet<Replica>(`rep:${this.keys.owner}`)
    this.rep = saved && saved.owner === this.keys.owner ? saved : { owner: this.keys.owner, entries: {}, top: '' }
    this.outbox = (await idbGet<Out[]>(`out:${this.keys.owner}`)) || []
    for (const o of this.outbox) this.rep.entries[o.k] = { v: o.v, t: 'z-pending', pending: true }
    this.emit()
  }
  async close() {
    this.keys = null; this.rep = null; this.syncId = null; this.outbox = []
    this.emit()
  }
  async forget() {
    if (this.keys) { await idbDel(`rep:${this.keys.owner}`); await idbDel(`out:${this.keys.owner}`) }
    await this.close()
  }

  get<T>(k: string): T | undefined {
    const e = this.rep?.entries[k]
    return (e?.v ?? undefined) as T | undefined
  }
  keysWithPrefix(p: string) {
    if (!this.rep) return []
    return Object.keys(this.rep.entries).filter((k) => k.startsWith(p) && this.rep!.entries[k].v != null).sort()
  }
  has() { return !!this.rep && Object.keys(this.rep.entries).length > 0 }

  async put(k: string, v: unknown) {
    if (!this.rep || !this.keys) throw new Error('No profile open')
    const e = await encryptJson(this.keys.key, { k, v, ts: Date.now(), d: this.device })
    if (e.length > MAX_E) throw new Error(`"${k}" is too large to save (${Math.round(e.length / 1000)} KB). Try removing old items.`)
    this.rep.entries[k] = { v, t: 'z-pending', pending: true }
    this.outbox = this.outbox.filter((o) => o.k !== k)
    this.outbox.push({ k, v, ts: Date.now(), tries: 0 })
    await this.persist()
    this.emit()
    void this.flush()
  }
  async update<T>(k: string, fn: (prev: T | undefined) => T) { await this.put(k, fn(this.get<T>(k))) }

  private async persist() {
    if (!this.rep || !this.keys) return
    await idbSet(`rep:${this.keys.owner}`, this.rep)
    await idbSet(`out:${this.keys.owner}`, this.outbox)
  }

  private flushing = false
  async flush() {
    if (this.flushing || !this.keys || !this.rep) return
    this.flushing = true
    try {
      while (this.outbox.length) {
        const o = this.outbox[0]
        const e = await encryptJson(this.keys.key, { k: o.k, v: o.v, ts: o.ts, d: this.device })
        const res = await fetch(`${BASE}/ops`, { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': `${this.device}-${o.k}-${o.ts}` }, body: JSON.stringify({ o: this.keys.owner, e }) })
        if (!res.ok) { this.status.error = `Save failed (${res.status})`; break }
        const { record } = (await res.json()) as { record: Rec }
        this.outbox.shift()
        const cur = this.rep.entries[o.k]
        // only settle if no newer local write for this key is queued
        if (!this.outbox.some((x) => x.k === o.k)) this.rep.entries[o.k] = { v: cur?.v ?? o.v, t: recKey(record) }
        this.status.error = null
        await this.persist()
      }
    } catch (err) {
      this.status.error = 'Offline, will retry'
    } finally {
      this.flushing = false
      this.emit()
    }
  }

  sync() { if (!this.syncP) this.syncP = this._sync().finally(() => { this.syncP = null }); return this.syncP }
  private async _sync() {
    if (!this.rep || !this.keys) return
    this.status.syncing = true; this.emit()
    try {
      await this.flush()
      const top = this.rep.top
      const fresh: Rec[] = []
      let cursor: string | null = null
      outer: for (let page = 0; page < 400; page++) {
        const url: string = `${BASE}/ops?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
        const res = await fetch(url, { cache: 'no-store' })
        if (!res.ok) throw new Error(`Sync failed (${res.status})`)
        const data = (await res.json()) as { records: Rec[]; nextCursor: string | null }
        for (const r of data.records) {
          if (top && recKey(r) <= top) break outer
          fresh.push(r)
        }
        if (!data.nextCursor) break
        cursor = data.nextCursor
      }
      fresh.reverse()
      let newTop = top
      for (const r of fresh) {
        const k = recKey(r)
        if (k > newTop) newTop = k
        if (r.data?.o !== this.keys.owner) continue
        try {
          const p = await decryptJson<{ k: string; v: unknown }>(this.keys.key, r.data.e)
          const cur = this.rep.entries[p.k]
          if (cur?.pending) continue
          if (!cur || k > cur.t) this.rep.entries[p.k] = { v: p.v, t: k }
        } catch { /* not ours / corrupted */ }
      }
      this.rep.top = newTop
      this.status.lastSync = Date.now(); this.status.error = null
      await this.persist()
    } catch (e) {
      this.status.error = (e as Error).message
    } finally {
      this.status.syncing = false; this.emit()
    }
  }

  // ---------- binary blobs (images), chunked + encrypted ----------
  async putBytes(bytes: Uint8Array, onProgress?: (p: number) => void): Promise<string[]> {
    if (!this.keys) throw new Error('No profile open')
    const CH = 10800
    const parts: Uint8Array[] = []
    for (let i = 0; i < bytes.length; i += CH) parts.push(bytes.subarray(i, i + CH))
    const ids: string[] = new Array(parts.length)
    let done = 0
    const queue = parts.map((_, i) => i)
    const worker = async () => {
      while (queue.length) {
        const i = queue.shift()!
        const e = await encryptBytes(this.keys!.key, parts[i])
        let ok = false
        for (let t = 0; t < 4 && !ok; t++) {
          const res = await fetch(`${BASE}/blobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ o: this.keys!.owner, e }) })
          if (res.ok) { ids[i] = ((await res.json()) as { record: Rec }).record.id; ok = true }
          else await new Promise((r) => setTimeout(r, 800 * (t + 1)))
        }
        if (!ok) throw new Error('Upload failed, check your connection')
        onProgress?.(++done / parts.length)
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()])
    return ids
  }
  async getBytes(ids: string[]): Promise<Uint8Array> {
    if (!this.keys) throw new Error('No profile open')
    const parts = await Promise.all(ids.map(async (id) => {
      const res = await fetch(`${BASE}/blobs/${id}`)
      if (!res.ok) throw new Error('Image unavailable')
      const { record } = (await res.json()) as { record: Rec }
      return decryptBytes(this.keys!.key, record.data.e)
    }))
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
    let o = 0
    for (const p of parts) { out.set(p, o); o += p.length }
    return out
  }
}

export const store = new Store()
window.addEventListener('online', () => { store.status.online = true; void store.sync() })
window.addEventListener('offline', () => { store.status.online = false })
