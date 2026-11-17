// Sign out and account deletion.
// The browser can't delete here.now records (owner-only), so deletion = an "account:deleted" marker (every device
// that syncs drops the data at once) + an encrypted deletion request the coach's hourly routine processes: it purges
// every ops/blobs record for this owner and deletes the user's Google Drive folder.
import { store } from './store'
import { leaveAll } from './together'

const BASE = './.herenow/data'
// Coach public key (RSA-OAEP 2048 / SHA-256). Only the coach's private key can read which Sync ID asked for deletion.
const COACH_PUB: JsonWebKey = {"kty":"RSA","n":"jnFc0UYQKAyj2YdrNme1JZOCnuvZ9oGTeSWmLDya6c8JFxucP-Xl93rWmjlp6C7sCXOHqJB7gYh95ueSwSDm9CuRkC7NarL7xDICOu80q0Al9BBTsMYexWkf-8D9D9gey6cQ4a44vn8kRdFtzwfAOgSlLPdEXSNktxImLbgnuw5VZfqj4Onk0Embw15d2SiAMsERl231pdloiw3sUOna8KWh7kIDzhX9YuBsySWht9Js1-bVlF1c3CBYrbayRg6XxeBOuRtAsadmsP-IysD1WYfNT9hMwu8ZAywN2DoN8rOh0OatIx8RLN7X0ybv8wH2u3cKuv4vqF2vOYLG5f5IDQ","e":"AQAB","alg":"RSA-OAEP-256"}

export async function signOut() {
  const sid = store.syncId
  await store.forget()
  localStorage.removeItem('fc.sid')
  if (sid) localStorage.removeItem(`fc.ms.${sid}`)
  location.hash = '#/today'
  location.reload()
}

export let deleting = false
export async function requestDeletion() {
  const sid = store.syncId
  if (!sid) throw new Error('No account open')
  const at = new Date().toISOString()
  deleting = true
  await leaveAll()
  // 1. encrypted request for the coach
  const key = await crypto.subtle.importKey('jwk', COACH_PUB, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, key, new TextEncoder().encode(JSON.stringify({ sid, at, device: store.device }))))
  let bin = ''; ct.forEach((b) => (bin += String.fromCharCode(b)))
  const res = await fetch(`${BASE}/ops`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ o: 'fc-deletions', e: btoa(bin) }) })
  if (!res.ok) { deleting = false; throw new Error(`Could not send the deletion request (${res.status}). Check your connection and try again.`) }
  // 2. marker: hides everything on every device as soon as it syncs
  await store.put('account:deleted', { at, device: store.device })
  await store.flush()
  // 3. forget locally
  await store.forget()
  localStorage.removeItem('fc.sid'); localStorage.removeItem(`fc.ms.${sid}`)
  sessionStorage.setItem('fc.deleted', '1')
  location.hash = '#/today'
  location.reload()
}
