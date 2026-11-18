// Firestore + Storage rules. Run with the emulator suite:
//   npx firebase emulators:exec --only firestore,storage --project demo-fitness-coach "node scripts/rules.test.mjs"
import fs from 'node:fs'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, updateDoc } from 'firebase/firestore'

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
await testEnv.cleanup()
if (failed) { console.error(failed, 'failed'); process.exit(1) }
console.log('rules ok')
