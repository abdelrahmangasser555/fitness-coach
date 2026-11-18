// Sign out and account deletion. Deletion runs on the server: Firestore, Storage, Auth,
// and removal from couples, families and groups.
import { firebaseSignOut } from './auth'
import { idToken } from './firebase'
import { store } from './store'
import { leaveAll } from './together'

export async function signOut() {
  const sid = store.syncId
  try { await firebaseSignOut() } catch { /* already signed out */ }
  await store.forget()
  if (sid) localStorage.removeItem(`fc.ms.${sid}`)
  location.hash = '#/today'
  location.reload()
}

export let deleting = false
export async function requestDeletion() {
  if (!store.syncId) throw new Error('No account open')
  deleting = true
  try { await leaveAll() } catch { /* the server removes memberships either way */ }
  const res = await fetch('/api/account/delete', { method: 'POST', headers: { authorization: `Bearer ${await idToken()}` } })
  if (!res.ok) {
    deleting = false
    const data = await res.json().catch(() => ({})) as { error?: string }
    throw new Error(data.error || `Could not delete the account (${res.status}). Check your connection and try again.`)
  }
  try { await firebaseSignOut() } catch { /* the Auth user is already gone */ }
  await store.forget()
  sessionStorage.setItem('fc.deleted', '1')
  location.hash = '#/today'
  location.reload()
}

/** The coach sees every account in Firestore. Nothing to register. */
export async function sayHello() { /* kept so callers don't change */ }
