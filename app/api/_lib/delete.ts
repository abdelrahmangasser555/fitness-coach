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
  const legacyCode = user.data()?.legacyCode as string | undefined
  if (legacyCode) await deletePrefix(`users/legacy-${legacyCode}/`).catch(() => {})
  await db.recursiveDelete(db.doc(`users/${uid}`))
  await authAdmin.deleteUser(uid).catch(() => {})
  await db.doc(`deletions/${uid}`).set({ status: 'done', at: new Date().toISOString(), uid })
}

type HereNowSource = { listOps: () => Promise<unknown[]>; getBlob: (id: string) => Promise<unknown> }

/**
 * Someone the coach never migrated (no legacy doc yet): copy their here.now account now, from the old site's public
 * Site Data. Knowing the Sync ID is what proved ownership on here.now, so it proves it here too.
 */
async function migrateOnDemand(canonSid: string, source?: HereNowSource) {
  const m = await import('./herenow/migrate.mjs')
  const src = source || m.publicSource()
  const ops = await src.listOps()
  const plan = await m.buildPlan({ ops, getBlob: src.getBlob }, [canonSid])
  if (!plan.users[0]?.keys) return false
  m.remapPlan(plan, await m.claimedResolver(db, m.legacyCodes(plan)))
  const { putObject } = await import('./media.ts')
  const out = await m.applyPlan(plan, { db, FieldValue, getBlob: src.getBlob, putObject: (k: string, b: Buffer, t: string) => putObject(k, b, t) })
  return out.errors.length < plan.docs.length
}

export async function claimLegacy(uid: string, syncId: string, opts: { source?: HereNowSource } = {}) {
  const canonSid = syncId.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FIT/, '')
  const pretty = `FIT-${canonSid.slice(0, 4)}-${canonSid.slice(4, 8)}-${canonSid.slice(8)}`
  const legRef = db.doc(`legacy/${canonSid}`)
  let leg = await legRef.get()
  if (!leg.exists && process.env.HERENOW_ON_DEMAND !== '0') {
    try { if (await migrateOnDemand(canonSid, opts.source)) leg = await legRef.get() } catch (e) { console.error('on-demand migration failed', (e as Error).message) }
  }
  if (!leg.exists) return { error: 'No saved account for that Sync ID yet. Ask your coach to run the migration, then try again.' }
  if (leg.data()?.claimedBy && leg.data()?.claimedBy !== uid) return { error: 'That Sync ID is already on another account.' }
  const data = leg.data() || {}
  const code = String(data.code || '')
  const legacyCode = canon(code)
  const userRef = db.doc(`users/${uid}`)
  const user = await userRef.get()
  await userRef.set({
    ...(user.data() || {}),
    uid,
    code: code || user.data()?.code,
    // Server-only (rules block clients from setting these). Media access for users/legacy-<code>/ keys on legacyCode.
    legacyCode: legacyCode || null,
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
  // Stand-ins: `legacy:<CODE>` (migration) and the older `legacy:<SID>` form.
  await retarget([legacyCode ? `legacy:${legacyCode}` : '', `legacy:${canonSid}`].filter(Boolean), uid)
  await legRef.set({ claimedBy: uid, claimedAt: new Date().toISOString() }, { merge: true })
  return { ok: true, name: data.profile?.name || null, onboarded: !!data.profile?.onboarded, syncId: pretty }
}

/** Swap stand-in ids for the real uid everywhere a here.now person appears. Safe to run twice. */
export async function retarget(froms: string[], to: string) {
  const swap = (list: unknown) => {
    const arr = Array.isArray(list) ? (list as string[]) : []
    return [...new Set(arr.map((x) => (froms.includes(x) ? to : x)))]
  }
  const cards = await db.collection('cards').where('uid', 'in', froms).get()
  for (const c of cards.docs) await c.ref.update({ uid: to })
  for (const col of ['couples', 'families', 'groups', 'threads']) {
    const seen = new Map<string, Awaited<ReturnType<ReturnType<typeof db.collection>['get']>>['docs'][number]>()
    for (const q of [db.collection(col).where('memberUids', 'array-contains-any', froms), ...(col === 'families' || col === 'groups' ? [db.collection(col).where('ownerUid', 'in', froms)] : [])]) {
      for (const d of (await q.get()).docs) seen.set(d.id, d)
    }
    for (const d of seen.values()) {
      const x = d.data()
      const patch: Record<string, unknown> = { memberUids: swap(x.memberUids) }
      if (froms.includes(x.ownerUid)) patch.ownerUid = to
      if (Array.isArray(x.adminUids)) patch.adminUids = swap(x.adminUids)
      if (Array.isArray(x.kickedUids)) patch.kickedUids = swap(x.kickedUids)
      await d.ref.update(patch)
      for (const sub of ['shares', 'roles', 'messages', 'memories', 'reads']) {
        const rows = await d.ref.collection(sub).where('uid', 'in', froms).get().catch(() => null)
        for (const r of rows?.docs || []) await r.ref.update({ uid: to })
      }
    }
  }
  const reqs = await db.collectionGroup('requests').where('fromUid', 'in', froms).get().catch(() => null)
  for (const r of reqs?.docs || []) await r.ref.update({ fromUid: to })
}
