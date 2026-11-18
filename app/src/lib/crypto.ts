// Client-side encryption: every record stored in here.now Site Data is AES-GCM encrypted
// with a key derived from the user's Sync ID. The server only sees an owner hash + ciphertext.
const ALPHA = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
const enc = new TextEncoder()
const dec = new TextDecoder()

export function newSyncId(): string {
  const r = crypto.getRandomValues(new Uint8Array(12))
  const c = Array.from(r, (b) => ALPHA[b % ALPHA.length]).join('')
  return `FIT-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`
}
export function canonSyncId(s: string) {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FIT/, '')
}
export function prettySyncId(s: string) {
  const c = canonSyncId(s)
  return `FIT-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`
}
export function validSyncId(s: string) {
  const c = canonSyncId(s)
  return c.length === 12 && [...c].every((ch) => ALPHA.includes(ch))
}

function b64(buf: Uint8Array) {
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}
function unb64(s: string) {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export interface Keys { owner: string; key: CryptoKey }

export async function deriveKeys(syncId: string): Promise<Keys> {
  const c = canonSyncId(syncId)
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('fc-owner:' + c)))
  const owner = Array.from(h.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
  const base = await crypto.subtle.importKey('raw', enc.encode(c), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('fc-salt-v1'), iterations: 150000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
  return { owner, key }
}

export async function encryptBytes(k: CryptoKey, data: Uint8Array): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, data as BufferSource))
  const out = new Uint8Array(12 + ct.length)
  out.set(iv); out.set(ct, 12)
  return b64(out)
}
export async function decryptBytes(k: CryptoKey, s: string): Promise<Uint8Array> {
  const raw = unb64(s)
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, k, raw.slice(12))
  return new Uint8Array(pt)
}
export async function encryptJson(k: CryptoKey, v: unknown) { return encryptBytes(k, enc.encode(JSON.stringify(v))) }
export async function decryptJson<T = unknown>(k: CryptoKey, s: string): Promise<T> { return JSON.parse(dec.decode(await decryptBytes(k, s))) }

// ---------- couples / family sharing ----------
// A "partner code" is derived one-way from the Sync ID, so sharing it never reveals the Sync ID (which unlocks everything).
async function sha(s: string) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))) }
export async function shareCode(syncId: string) {
  const h = await sha('fc-share:' + canonSyncId(syncId))
  const c = Array.from(h.slice(0, 10), (b) => ALPHA[b % ALPHA.length]).join('')
  return `FC-${c.slice(0, 5)}-${c.slice(5)}`
}
export function canonCode(s: string) { return s.toUpperCase().replace(/[^A-Z0-9]/g, '') }
export function prettyShareCode(s: string) { const c = canonCode(s).replace(/^FC/, ''); return `FC-${c.slice(0, 5)}-${c.slice(5, 10)}` }
export function validShareCode(s: string) { const c = canonCode(s).replace(/^FC/, ''); return c.length === 10 && [...c].every((ch) => ALPHA.includes(ch)) }
export function newFamilyCode() {
  const r = crypto.getRandomValues(new Uint8Array(12))
  const c = Array.from(r, (b) => ALPHA[b % ALPHA.length]).join('')
  return `FAM-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`
}
export function validFamilyCode(s: string) { const c = canonCode(s).replace(/^FAM/, ''); return c.length === 12 && [...c].every((ch) => ALPHA.includes(ch)) }
export function prettyFamilyCode(s: string) { const c = canonCode(s).replace(/^FAM/, ''); return `FAM-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}` }
export function newGroupCode() { return newFamilyCode().replace(/^FAM/, 'GRP') }
export function validGroupCode(s: string) { const c = canonCode(s).replace(/^GRP/, ''); return c.length === 12 && [...c].every((ch) => ALPHA.includes(ch)) }
export function prettyGroupCode(s: string) { const c = canonCode(s).replace(/^GRP/, ''); return `GRP-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}` }
/** Find a FAM-/GRP- code anywhere in pasted text: a bare code, an invite link (#/f/… or #/g/…) or a whole chat message. */
export function findCode(text: string, kind: 'FAM' | 'GRP'): string | null {
  const t = (text || '').toUpperCase()
  const link = t.match(kind === 'FAM' ? /#\/F\/([A-Z0-9-]{12,20})/ : /#\/G\/([A-Z0-9-]{12,20})/)
  const cands = [link?.[1], ...(t.match(new RegExp(`${kind}[-\\s]*[A-Z0-9]{4}[-\\s]*[A-Z0-9]{4}[-\\s]*[A-Z0-9]{4}`, 'g')) ?? []), t]
  for (const c of cands) {
    if (!c) continue
    // a bare 12-char string is only accepted when it can't be a partner code (FC + 10) or a Sync ID: that mix-up was the family-join bug
    const k = canonCode(c); if (!k.startsWith(kind) && (k.startsWith('FC') || k.startsWith('FIT') || k.length !== 12)) continue
    const v = kind === 'FAM' ? validFamilyCode(c) : validGroupCode(c); if (v) return kind === 'FAM' ? prettyFamilyCode(c) : prettyGroupCode(c)
  }
  return null
}
/** Keys for a shared space ("card", "inbox", "circle") identified by a secret string. */
export async function deriveSpace(label: string, secret: string): Promise<Keys> {
  const s = canonCode(secret)
  const h = await sha(`fc-${label}:${s}`)
  const owner = Array.from(h.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
  const base = await crypto.subtle.importKey('raw', enc.encode(s), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode(`fc-${label}-v1`), iterations: 60000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { owner, key }
}
