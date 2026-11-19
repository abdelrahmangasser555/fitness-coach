// Firestore + Storage rules. Run with the emulator suite:
//   npx firebase emulators:exec --only firestore,storage --project demo-fitness-coach "node scripts/rules.test.mjs"
import fs from 'node:fs'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, getDocs, updateDoc, collection, addDoc } from 'firebase/firestore'

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-fitness-coach',
  firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
})
await testEnv.clearFirestore()

const alice = () => testEnv.authenticatedContext('alice')
const bob = () => testEnv.authenticatedContext('bob')
let failed = 0
async function check(name, fn) {
  try { await fn(); console.log('ok', name) } catch (e) { failed++; console.error('FAIL', name, e.message) }
}

await check('owner writes own profile, not someone else', async () => {
  await assertSucceeds(setDoc(doc(alice().firestore(), 'users/alice'), { uid: 'alice', code: 'FC-AAAAA-BBBBB', profile: { name: 'Alice', onboarded: true, privacy: { family: { food: false } } } }))
  await assertFails(setDoc(doc(alice().firestore(), 'users/bob'), { uid: 'bob', code: 'FC-BBBBB-CCCCC' }))
})
await check('owner cannot change code or coachLastRun', async () => {
  const db = alice().firestore()
  await assertFails(updateDoc(doc(db, 'users/alice'), { code: 'FC-ZZZZZ-ZZZZZ' }))
  await assertFails(updateDoc(doc(db, 'users/alice'), { coachLastRun: { at: 'x', state: 'done' } }))
})
await check('clients cannot set or change the claimed here.now identity', async () => {
  await assertFails(setDoc(doc(testEnv.authenticatedContext('dan').firestore(), 'users/dan'), { uid: 'dan', code: 'FC-DDDDD-DDDDD', legacyCode: 'FCAAAAAAAAAA' }))
  await assertFails(updateDoc(doc(alice().firestore(), 'users/alice'), { legacyCode: 'FCBBBBBBBBBB' }))
  await assertFails(updateDoc(doc(alice().firestore(), 'users/alice'), { legacySid: 'FIT-AAAA-BBBB-CCCC' }))
})
await check('days are private', async () => {
  await assertSucceeds(setDoc(doc(alice().firestore(), 'users/alice/days/2026-11-18'), { value: { meals: [] }, updatedAt: 't' }))
  await assertFails(getDoc(doc(bob().firestore(), 'users/alice/days/2026-11-18')))
})
await check('cards are readable, only the owner writes', async () => {
  await assertSucceeds(setDoc(doc(alice().firestore(), 'cards/FCAAAAAAAAAA'), { uid: 'alice', name: 'Alice', code: 'FC-AAAAA-AAAAA' }))
  await assertSucceeds(getDoc(doc(bob().firestore(), 'cards/FCAAAAAAAAAA')))
  await assertFails(setDoc(doc(bob().firestore(), 'cards/FCAAAAAAAAAA'), { uid: 'bob', name: 'Bob' }))
})
await check('inbox request only from the sender card', async () => {
  await assertSucceeds(setDoc(doc(bob().firestore(), 'cards/FCBBBBBBBBBB'), { uid: 'bob', name: 'Bob' }))
  await assertSucceeds(setDoc(doc(bob().firestore(), 'inboxes/FCAAAAAAAAAA/requests/FCBBBBBBBBBB'), { from: 'FC-BBBBB-BBBBB', fromUid: 'bob', type: 'couple', at: 't' }))
  await assertFails(setDoc(doc(alice().firestore(), 'inboxes/FCAAAAAAAAAA/requests/FCBBBBBBBBBB'), { from: 'FC-BBBBB-BBBBB', fromUid: 'alice', type: 'couple', at: 't' }))
})
await check('the inbox owner can list requests, a stranger cannot', async () => {
  await assertSucceeds(getDocs(collection(alice().firestore(), 'inboxes/FCAAAAAAAAAA/requests')))
  await assertFails(getDocs(collection(testEnv.authenticatedContext('cara').firestore(), 'inboxes/FCAAAAAAAAAA/requests')))
})
await check('couple shares are partner-only', async () => {
  await assertSucceeds(setDoc(doc(alice().firestore(), 'couples/FCAAAAAAAAAA_FCBBBBBBBBBB'), { memberUids: ['alice', 'bob'], codes: ['FCAAAAAAAAAA', 'FCBBBBBBBBBB'] }))
  await assertSucceeds(setDoc(doc(alice().firestore(), 'couples/FCAAAAAAAAAA_FCBBBBBBBBBB/shares/FCAAAAAAAAAA'), { uid: 'alice', code: 'FC-AAAAA-AAAAA', name: 'Alice', streaks: { gym: { days: 1 } } }))
  const cara = testEnv.authenticatedContext('cara')
  await assertFails(getDoc(doc(cara.firestore(), 'couples/FCAAAAAAAAAA_FCBBBBBBBBBB/shares/FCAAAAAAAAAA')))
})
await check('family share hides food when the toggle is off', async () => {
  await assertSucceeds(setDoc(doc(alice().firestore(), 'families/FAMAAAAAAAAAAAA'), { name: 'Home', ownerUid: 'alice', memberUids: ['alice'], kickedUids: [] }))
  await assertFails(setDoc(doc(alice().firestore(), 'families/FAMAAAAAAAAAAAA/shares/FCAAAAAAAAAA'), { uid: 'alice', code: 'FC-AAAAA-AAAAA', name: 'Alice', food: { kcal: 900 } }))
  await assertSucceeds(setDoc(doc(alice().firestore(), 'families/FAMAAAAAAAAAAAA/shares/FCAAAAAAAAAA'), { uid: 'alice', code: 'FC-AAAAA-AAAAA', name: 'Alice', streaks: { gym: { days: 2 } } }))
})
await check('group admin edits meta, a member cannot, a stranger cannot read shares', async () => {
  const group = { name: 'Squad', desc: '', tier: 'C', icon: 'squad', by: 'FC-AAAAA-AAAAA', createdAt: 't', ownerUid: 'alice', memberUids: ['alice'], adminUids: ['alice'], kickedUids: [], size: 1 }
  await assertSucceeds(setDoc(doc(alice().firestore(), 'groups/GRPAAAAAAAAAAAA'), group))
  await assertSucceeds(updateDoc(doc(alice().firestore(), 'groups/GRPAAAAAAAAAAAA'), { name: 'Squad 2' }))
  await assertSucceeds(updateDoc(doc(bob().firestore(), 'groups/GRPAAAAAAAAAAAA'), { memberUids: ['alice', 'bob'], size: 2 }))
  await assertFails(updateDoc(doc(bob().firestore(), 'groups/GRPAAAAAAAAAAAA'), { name: 'Hijack' }))
  await assertSucceeds(setDoc(doc(alice().firestore(), 'groups/GRPAAAAAAAAAAAA/shares/FCAAAAAAAAAA'), { uid: 'alice', code: 'FC-AAAAA-AAAAA', name: 'Alice', gym: { active: true } }))
  await assertSucceeds(getDoc(doc(bob().firestore(), 'groups/GRPAAAAAAAAAAAA/shares/FCAAAAAAAAAA')))
  const cara = testEnv.authenticatedContext('cara')
  await assertFails(getDoc(doc(cara.firestore(), 'groups/GRPAAAAAAAAAAAA/shares/FCAAAAAAAAAA')))
  await assertSucceeds(getDoc(doc(cara.firestore(), 'groups/GRPAAAAAAAAAAAA')))
})
await check('group points: admins change them, members cannot', async () => {
  const pts = { v: 1, values: { trainOut: 8 }, streak3Outside: false }
  await assertSucceeds(updateDoc(doc(alice().firestore(), 'groups/GRPAAAAAAAAAAAA'), { points: pts }))
  await assertFails(updateDoc(doc(bob().firestore(), 'groups/GRPAAAAAAAAAAAA'), { points: { ...pts, values: { trainOut: 20 } } }))
})
await check('family points: any member changes them, but only them; a joiner cannot', async () => {
  await assertSucceeds(updateDoc(doc(bob().firestore(), 'families/FAMAAAAAAAAAAAA'), { memberUids: ['alice', 'bob'] }))
  await assertSucceeds(updateDoc(doc(bob().firestore(), 'families/FAMAAAAAAAAAAAA'), { points: { v: 1, values: { eatDay: 5 }, streak3Outside: true } }))
  await assertFails(updateDoc(doc(bob().firestore(), 'families/FAMAAAAAAAAAAAA'), { points: { v: 1, values: {} }, name: 'Bobland' }))
  await assertFails(updateDoc(doc(testEnv.authenticatedContext('cara').firestore(), 'families/FAMAAAAAAAAAAAA'), { memberUids: ['alice', 'bob', 'cara'], points: { v: 1, values: {} } }))
})
await check('couple points: either partner', async () => {
  await assertSucceeds(updateDoc(doc(bob().firestore(), 'couples/FCAAAAAAAAAA_FCBBBBBBBBBB'), { points: { v: 1, values: { snapDay: 4 } } }))
  await assertFails(updateDoc(doc(testEnv.authenticatedContext('cara').firestore(), 'couples/FCAAAAAAAAAA_FCBBBBBBBBBB'), { points: { v: 1, values: {} } }))
})
await check('pictures follow per-space privacy overrides', async () => {
  const fam = 'families/FAMAAAAAAAAAAAA/shares/FCAAAAAAAAAA'
  const share = { uid: 'alice', code: 'FC-AAAAA-AAAAA', name: 'Alice', points: { week: 3 }, foodPics: { a: { d: '2026-11-18', img: { chunks: ['x'] } } } }
  await assertFails(setDoc(doc(alice().firestore(), fam), share))
  await assertSucceeds(updateDoc(doc(alice().firestore(), 'users/alice'), { 'profile.privacy.spaces': { FAMAAAAAAAAAAAA: { foodPhotos: true } } }))
  await assertSucceeds(setDoc(doc(alice().firestore(), fam), share))
  await assertFails(setDoc(doc(alice().firestore(), 'groups/GRPAAAAAAAAAAAA/shares/FCAAAAAAAAAA'), share))
  await assertFails(setDoc(doc(alice().firestore(), fam), { ...share, snapPics: { '2026-11-18': { d: '2026-11-18', img: { chunks: ['y'] } } } }))
  await assertSucceeds(setDoc(doc(alice().firestore(), fam), { uid: 'alice', code: 'FC-AAAAA-AAAAA', name: 'Alice', points: { week: 3 } }))
})
await check('nobody can list cards, families, groups or workouts', async () => {
  const cara = testEnv.authenticatedContext('cara').firestore()
  await assertFails(getDocs(collection(cara, 'cards')))
  await assertFails(getDocs(collection(cara, 'families')))
  await assertFails(getDocs(collection(cara, 'groups')))
  await assertFails(getDocs(collection(cara, 'workouts')))
})
await check('a stranger cannot read another user or their subcollections', async () => {
  await assertFails(getDoc(doc(bob().firestore(), 'users/alice')))
  await assertFails(getDocs(collection(bob().firestore(), 'users/alice/days')))
})
await check('a kicked member cannot rejoin a group', async () => {
  await assertSucceeds(updateDoc(doc(alice().firestore(), 'groups/GRPAAAAAAAAAAAA'), { memberUids: ['alice'], kickedUids: ['bob'], size: 1 }))
  await assertFails(updateDoc(doc(bob().firestore(), 'groups/GRPAAAAAAAAAAAA'), { memberUids: ['alice', 'bob'], size: 2 }))
})
await check('thread messages are members-only', async () => {
  await assertSucceeds(setDoc(doc(alice().firestore(), 'threads/DM_A_B'), { memberUids: ['alice', 'bob'], kind: 'dm' }))
  await assertSucceeds(setDoc(doc(alice().firestore(), 'threads/DM_A_B/messages/m1'), { uid: 'alice', text: 'hi' }))
  await assertSucceeds(getDoc(doc(bob().firestore(), 'threads/DM_A_B/messages/m1')))
  await assertFails(setDoc(doc(bob().firestore(), 'threads/DM_A_B/messages/m2'), { uid: 'alice', text: 'spoof' }))
  const cara = testEnv.authenticatedContext('cara').firestore()
  await assertFails(getDoc(doc(cara, 'threads/DM_A_B/messages/m1')))
  await assertFails(getDocs(collection(cara, 'threads/DM_A_B/messages')))
})
await check('legacy and server collections are closed', async () => {
  await assertFails(getDoc(doc(alice().firestore(), 'legacy/ABCD')))
  await assertFails(getDoc(doc(alice().firestore(), 'deletions/alice')))
})
await testEnv.cleanup()
if (failed) { console.error(failed, 'failed'); process.exit(1) }
console.log('rules ok')
