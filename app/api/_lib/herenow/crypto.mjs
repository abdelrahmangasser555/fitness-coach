// Decryption for here.now Site Data. Same parameters the app and the old coach CLI used.
// Kept so the migration can read existing accounts. Nothing here writes to here.now.
import { webcrypto as crypto } from 'node:crypto'

const enc = new TextEncoder()
const dec = new TextDecoder()
const ALPHA = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export const canon = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FIT/, '')
export const canonCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

async function sha(s) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))) }
async function derive(secret, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode(salt), iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
export async function keysFor(sid) {
  const c = canon(sid)
  const h = await sha('fc-owner:' + c)
  const owner = Buffer.from(h.slice(0, 16)).toString('hex')
  const key = await derive(c, 'fc-salt-v1', 150_000)
  return { owner, key }
}
export async function spaceKeys(label, secret) {
  const s = canonCode(secret)
  const h = await sha(`fc-${label}:${s}`)
  const owner = Buffer.from(h.slice(0, 16)).toString('hex')
  const key = await derive(s, `fc-${label}-v1`, 60_000)
  return { owner, key }
}
export async function decryptBytes(key, s) {
  const raw = Buffer.from(s, 'base64')
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, key, raw.subarray(12)))
}
export async function decryptJson(key, s) { return JSON.parse(dec.decode(await decryptBytes(key, s))) }
export async function shareCodeOf(sid) {
  const h = await sha('fc-share:' + canon(sid))
  const c = Array.from(h.slice(0, 10), (b) => ALPHA[b % ALPHA.length]).join('')
  return `FC-${c.slice(0, 5)}-${c.slice(5)}`
}

// Encryption with the same parameters. Only the tests use it, to build here.now-shaped fixtures.
export async function encryptBytes(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes))
  return Buffer.concat([Buffer.from(iv), Buffer.from(ct)]).toString('base64')
}
export async function encryptJson(key, obj) { return encryptBytes(key, enc.encode(JSON.stringify(obj))) }
