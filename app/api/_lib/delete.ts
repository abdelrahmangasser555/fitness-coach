// Remove one account: Firestore tree, Storage files, Auth user, and memberships.
import { admin, authAdmin, db } from './admin.ts'

const FieldValue = admin.firestore.FieldValue

async function dropUid(col: string, uid: string, profileKey: 'couple' | 'family' | 'groups') {
  const qs = await db.collection(col).where('memberUids', 'array-contains', uid).get()
  for (const d of qs.docs) {
    const shares = await d.ref.collection('shares').where('uid', '==', uid).get()
    for (const s of shares.docs) await s.ref.set({ deleted: true, uid, at: new Date().toISOString() }, { merge: true })
    const roles = await d.ref.collection('roles').where('uid', '==', uid).get().catch(() => null)
    for (const r of roles?.docs || []) await r.ref.set({ kicked: true, admin: false, plays: false, uid }, { merge: true })
    await d.ref.update({ memberUids: FieldValue.arrayRemove(uid), adminUids: FieldValue.arrayRemove(uid) }).catch(() => {})
    const left = ((d.data().memberUids as string[]) || []).filter((x) => x !== uid && !String(x).startsWith('legacy:'))
    if (!left.length && !((d.data().memberUids as string[]) || []).some((x) => String(x).startsWith('legacy:'))) { await dropSpace(col, d.ref); continue }
    // Only a couple ends when one side leaves. Families and groups carry on for everyone else.
    if (profileKey !== 'couple') continue
    for (const other of left) {
      // merge:true would keep the nested key, so delete the field explicitly.
      await db.doc(`users/${other}`).update({ 'profile.couple': FieldValue.delete() }).catch(() => {})
    }
  }
}
/** Last member left: delete the space doc, its subcollections and its shared media in S3. */
async function dropSpace(col: string, ref: ReturnType<typeof db.doc>) {
  const { deletePrefix } = await import('./media.ts')
  await deletePrefix(`shared/${col}/${ref.id}/`).catch(() => {})
  await db.recursiveDelete(ref).catch(() => {})
}
const canon = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

export async function deleteAccount(uid: string) {
  const user = await db.doc(`users/${uid}`).get()
  const code = user.data()?.code as string | undefined
  await dropUid('couples', uid, 'couple')
  await dropUid('families', uid, 'family')
  await dropUid('groups', uid, 'groups')
  // The app leaves its family/groups before calling delete, so an owner's now-empty spaces are not
  // found by membership. Remove those too.
  for (const col of ['families', 'groups']) {
    const owned = await db.collection(col).where('ownerUid', '==', uid).get()
    for (const d of owned.docs) if (!((d.data().memberUids as string[]) || []).length) await dropSpace(col, d.ref)
  }
  const threads = await db.collection('threads').where('memberUids', 'array-contains', uid).get()
  for (const t of threads.docs) {
    const rest = ((t.data().memberUids as string[]) || []).filter((x) => x !== uid)
    // Nobody else can read it any more (or the other side is already gone): remove the chat and its media.
    if (!rest.length || !(await Promise.all(rest.map((x) => x.startsWith('legacy:') ? true : authAdmin.getUser(x).then(() => true, () => false)))).some(Boolean)) await dropSpace('threads', t.ref)
    else await t.ref.update({ memberUids: FieldValue.arrayRemove(uid) }).catch(() => {})
  }
  if (code) {
    const card = canon(code)
    await db.doc(`cards/${card}`).delete().catch(() => {})
    const { deletePrefix: dropMedia } = await import('./media.ts')
    await dropMedia(`shared/cards/${card}/`).catch(() => {})
    const reqs = await db.collection(`inboxes/${card}/requests`).get().catch(() => null)
    for (const r of reqs?.docs || []) await r.ref.delete()
    const sent = await db.collectionGroup('requests').where('fromUid', '==', uid).get().catch(() => null)
    for (const r of sent?.docs || []) await r.ref.delete().catch(() => {})
  }
  const { deletePrefix } = await import('./media.ts')
  await deletePrefix(`users/${uid}/`).catch(() => {})
  await db.recursiveDelete(db.doc(`users/${uid}`))
  await authAdmin.deleteUser(uid).catch(() => {})
  await db.doc(`deletions/${uid}`).set({ status: 'done', at: new Date().toISOString(), uid })
}

export async function claimLegacy(uid: string, syncId: string) {
  const canonSid = syncId.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FIT/, '')
  const pretty = `FIT-${canonSid.slice(0, 4)}-${canonSid.slice(4, 8)}-${canonSid.slice(8)}`
  const legRef = db.doc(`legacy/${canonSid}`)
  const leg = await legRef.get()
  if (!leg.exists) return { error: 'No saved account for that Sync ID yet. Ask your coach to run the migration, then try again.' }
  if (leg.data()?.claimedBy && leg.data()?.claimedBy !== uid) return { error: 'That Sync ID is already on another account.' }
  const legacyUid = `legacy:${canonSid}`
  const data = leg.data() || {}
  const userRef = db.doc(`users/${uid}`)
  const user = await userRef.get()
  await userRef.set({
    ...(user.data() || {}),
    uid,
    code: data.code || user.data()?.code,
    legacySid: pretty,
    profile: data.profile || user.data()?.profile || null,
    drive: data.drive || user.data()?.drive || null,
    claimedFrom: pretty,
    updatedAt: new Date().toISOString(),
  }, { merge: true })
  const cols = ['days', 'plans', 'snaps', 'locations', 'sessions', 'media', 'expenses', 'nlogs', 'messages', 'reactions', 'devices', 'nacks', 'state']
  for (const col of cols) {
    const qs = await legRef.collection(col).get()
    for (const d of qs.docs) await userRef.collection(col).doc(d.id).set(d.data())
  }
  await retarget(legacyUid, uid)
  await legRef.set({ claimedBy: uid, claimedAt: new Date().toISOString() }, { merge: true })
  return { ok: true, name: data.profile?.name || null, onboarded: !!data.profile?.onboarded, syncId: pretty }
}

async function retarget(from: string, to: string) {
  const cards = await db.collection('cards').where('uid', '==', from).get()
  for (const c of cards.docs) await c.ref.update({ uid: to })
  for (const col of ['couples', 'families', 'groups', 'threads']) {
    const qs = await db.collection(col).where('memberUids', 'array-contains', from).get()
    for (const d of qs.docs) {
      await d.ref.update({ memberUids: FieldValue.arrayRemove(from) })
      await d.ref.update({ memberUids: FieldValue.arrayUnion(to), ...(d.data().ownerUid === from ? { ownerUid: to } : {}) })
      if ((d.data().adminUids || []).includes(from)) {
        await d.ref.update({ adminUids: FieldValue.arrayRemove(from) })
        await d.ref.update({ adminUids: FieldValue.arrayUnion(to) })
      }
      for (const sub of ['shares', 'roles', 'messages', 'memories', 'reads']) {
        const rows = await d.ref.collection(sub).where('uid', '==', from).get().catch(() => null)
        for (const r of rows?.docs || []) await r.ref.update({ uid: to })
      }
    }
  }
}
