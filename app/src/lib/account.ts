// Sign out and account deletion.
// The browser can't delete here.now records (owner-only), so deletion = an "account:deleted" marker (every device
// that syncs drops the data at once) + an encrypted deletion request the coach's hourly routine processes: it purges
// every ops/blobs record for this owner and deletes the user's Google Drive folder.
import { store } from './store'
import { leaveAll } from './together'

const BASE = './.herenow/data'
// Coach public key (RSA-OAEP 2048 / SHA-256). Only the coach's private key can read which Sync ID asked for deletion.
const COACH_PUB: JsonWebKey = {"kty":"RSA","n":"qWLwlPfvcwZDGLQ9b-94KtXUFmiJ71jaeUMRZqvuOI9F7O8N-pus4bOXZt4yJuSjimwVZe3zawT1GljRIJdSTk6JUPJjX7lk3v5Nk1CdPOj3jab8tMdsQNkbN9Nmsrxh2BHabOmUpmbl54ZviPH4mowAcZzoa3suW6-1zi2B4iyb6_kwbNH2oe1eBOjwShb0P8PAtYqGFI_78NSetyHfpi_tdNzAlqoupOZueaNqUETS9PrRQK60xeVJHW8ArHKHh54BiJlZNSBCY42CYc5e2vzsLkoJe82uz--7mX0rRy3bAUo6ah8SRh-hLr_fPfKOVCtdO5FbTqTkiIdlGdY9QQ","e":"AQAB","alg":"RSA-OAEP-256"}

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

/** Introduce this account to the coach once per device: an RSA-encrypted {sid} record only the coach can read.
 *  The coach adds it to its user list, so it can file this user's photos into their own Drive folder and deliver
 *  partner/family notifications to them. (Tests set localStorage fc.nohello=1.) */
export async function sayHello() {
  const sid = store.syncId; if (!sid || localStorage.getItem('fc.nohello')) return
  const lk = `fc.hello.${sid}`; if (localStorage.getItem(lk)) return
  try {
    const key = await crypto.subtle.importKey('jwk', COACH_PUB, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, key, new TextEncoder().encode(JSON.stringify({ sid, at: new Date().toISOString() }))))
    let bin = ''; ct.forEach((b) => (bin += String.fromCharCode(b)))
    const res = await fetch(`${BASE}/ops`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ o: 'fc-hello', e: btoa(bin) }) })
    if (res.ok) localStorage.setItem(lk, new Date().toISOString())
  } catch { /* try again next launch */ }
}
