// Who may read or write a media key. Mirrors Firestore membership.
import { db } from './admin.ts'
import { validKey } from './media.ts'

export function parseKey(key: string) {
  if (!validKey(key)) return null
  const user = key.match(/^users\/([^/]+)\/([a-z0-9-]+)\/([^/]+)$/)
  if (user) return { scope: 'user' as const, owner: user[1], kind: user[2], file: user[3] }
  const shared = key.match(/^shared\/(threads|families|groups|cards|couples)\/([^/]+)\/([a-z0-9-]+)\/([^/]+)$/)
  if (!shared) return null
  return { scope: shared[1] as 'threads' | 'families' | 'groups' | 'cards' | 'couples', id: shared[2], kind: shared[3], file: shared[4] }
}

async function membersOf(col: string, id: string) {
  const snap = await db.doc(`${col}/${id}`).get()
  return { exists: snap.exists, uids: (snap.data()?.memberUids as string[]) || [], owner: snap.data()?.ownerUid as string | undefined, admins: (snap.data()?.adminUids as string[]) || [], cardUid: snap.data()?.uid as string | undefined }
}

export async function canAccess(uid: string, key: string, write: boolean) {
  const p = parseKey(key)
  if (!p) return false
  if (p.scope === 'user') {
    if (p.owner === uid) return true
    // Photos copied from here.now live under users/legacy-<CODE>/ (older runs: legacy-<SID>). Only the account
    // that claimed it may read them. legacyCode/legacySid are set by /api/account/claim and clients cannot write them.
    if (!write && p.owner.startsWith('legacy-')) {
      const me = (await db.doc(`users/${uid}`).get()).data() || {}
      const tag = p.owner.slice(7)
      const code = String(me.legacyCode || '')
      const sid = String(me.legacySid || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FIT/, '')
      return (!!code && tag === code) || (!!sid && tag === sid)
    }
    return false
  }
  if (p.scope === 'cards') {
    const card = await db.doc(`cards/${p.id}`).get()
    if (write) return card.data()?.uid === uid
    return card.exists
  }
  const col = p.scope === 'threads' ? 'threads' : p.scope === 'families' ? 'families' : p.scope === 'couples' ? 'couples' : 'groups'
  const m = await membersOf(col, p.id)
  if (!m.exists) return false
  if (m.uids.includes(uid) || m.owner === uid) return true
  if (!write && m.admins.includes(uid)) return true
  return false
}
