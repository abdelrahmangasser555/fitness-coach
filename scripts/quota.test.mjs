// Server-side Firestore quota & parity tests against the Firestore emulator.
// Run: npx firebase emulators:exec --only firestore --project demo-fitness-coach "node --experimental-strip-types scripts/quota.test.mjs"
import assert from 'node:assert/strict'

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080'
process.env.CRON_SECRET = 'test-cron-secret'
process.env.MEDIA_DRIVER = 'memory'

const { admin, db } = await import('../app/api/_lib/admin.ts')
const { loadBag, resolveId } = await import('../app/api/_lib/state.ts')
const { dispatch, runReminders, runCronReminders } = await import('../app/api/_lib/engine.ts')
const { purgeExpired } = await import('../app/api/_lib/chat.ts')
const { default: cronHandler } = await import('../app/api/cron/remind.ts')
const L = await import('../app/src/lib/logic.ts')

// ---------- Firestore billable read counter ----------
let readCount = 0
const DocRefProto = Object.getPrototypeOf(db.doc('meta/x'))
const QueryProto = Object.getPrototypeOf(db.collection('users').limit(1))
const FsProto = Object.getPrototypeOf(db)

const origDocGet = DocRefProto.get
DocRefProto.get = async function (...args) {
  readCount += 1
  return origDocGet.apply(this, args)
}
const origQueryGet = QueryProto.get
QueryProto.get = async function (...args) {
  const qs = await origQueryGet.apply(this, args)
  readCount += Math.max(1, qs.size) // Firestore bills 1 read minimum even for empty queries
  return qs
}
const origGetAll = FsProto.getAll
FsProto.getAll = async function (...args) {
  const refs = args.filter((a) => a && typeof a.path === 'string')
  readCount += refs.length
  return origGetAll.apply(this, args)
}
const origRunTx = FsProto.runTransaction
FsProto.runTransaction = async function (fn, ...rest) {
  return origRunTx.call(this, async (tx) => {
    const origTxGet = tx.get.bind(tx)
    tx.get = async (...a) => {
      const res = await origTxGet(...a)
      readCount += typeof res?.size === 'number' ? Math.max(1, res.size) : 1
      return res
    }
    return fn(tx)
  }, ...rest)
}

async function countReads(fn) {
  const before = readCount
  const result = await fn()
  return { reads: readCount - before, result }
}

// ---------- Seed realistic fixture ----------
const cairoDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const TODAY = cairoDay()
const YESTERDAY = L.addDays(TODAY, -1)
const D2 = L.addDays(TODAY, -2)
const D3 = L.addDays(TODAY, -3)
const OLD_TS = '2026-11-01T10:00:00.000Z'

const U1 = 'UserOne111111111111111111'
const U2 = 'UserTwo222222222222222222'
const CODE1 = 'FC-AAAAA-11111'
const CODE2 = 'FC-BBBBB-22222'
const COUPLE_ID = ['FCAAAAA11111', 'FCBBBBB22222'].sort().join('_')

async function putDoc(path, data) { await db.doc(path).set(data) }
async function putKeyDoc(uid, col, id, value, updatedAt = OLD_TS, by = 'user') {
  await db.doc(`users/${uid}/${col}/${id}`).set({ value, updatedAt, by })
}

// User 1: active user with history (10 days, 3 snaps, 35 nlogs, 30 media, 6 messages, 2 devices), gym streak at risk (last gym 3 days ago), 2-day snap streak, couple share stale
await putDoc(`users/${U1}`, {
  uid: U1,
  code: CODE1,
  updatedAt: OLD_TS,
  profileWriter: 'user',
  coachLastRun: { at: '2026-12-20T00:00:00.000Z', by: 'api', state: 'done' },
  signal: { open: false, chat: 0, hello: false, at: OLD_TS },
  profile: {
    name: 'Gasser',
    sex: 'male',
    startDate: L.addDays(TODAY, -20),
    reminders: { enabled: true, photo: '09:00', workout: '18:00', meals: ['14:00', '21:00'] },
    couple: { code: CODE2, name: 'Jojo', status: 'active', since: OLD_TS },
  },
})

// Gym verified 3 days ago (D3) -> today is gap === 3 -> gym streak atRisk!
await putKeyDoc(U1, 'days', D3, { meals: [{ id: 'm0', title: 'Oats', kcal: 400, verified: true, status: 'analysed' }], gym: [{ id: 'g1', at: D3 + 'T17:00:00Z', verified: true }], workouts: [] })
for (let i = 4; i <= 12; i++) {
  const d = L.addDays(TODAY, -i)
  await putKeyDoc(U1, 'days', d, { meals: [{ id: `m${i}`, title: 'Lunch', kcal: 600, verified: true, status: 'analysed' }], gym: i % 3 === 0 ? [{ id: `g${i}`, at: d + 'T17:00:00Z', verified: true }] : [], workouts: [] })
}
// Snap streak: yesterday & 2 days ago verified -> 2-day snap streak, atRisk today!
await putKeyDoc(U1, 'snaps', YESTERDAY, { date: YESTERDAY, photos: ['p1'], verified: true })
await putKeyDoc(U1, 'snaps', D2, { date: D2, photos: ['p2'], verified: true })
// Heavy history that reminders & idle tick should NOT read
for (let i = 1; i <= 35; i++) await putKeyDoc(U1, 'nlogs', L.addDays(TODAY, -i), [{ id: `n${i}`, k: 'meal0', at: OLD_TS }])
for (let i = 1; i <= 30; i++) await putKeyDoc(U1, 'media', `blob${i}`, { id: `blob${i}`, kind: 'food', date: L.addDays(TODAY, -i), chunks: ['x'], drive: { status: 'done' } })
for (let i = 1; i <= 6; i++) await putKeyDoc(U1, 'messages', `msg${i}`, { id: `msg${i}`, from: 'coach', text: 'Hi', at: OLD_TS })
await putKeyDoc(U1, 'devices', 'dev1', { token: 'fake-token-1' })
await putKeyDoc(U1, 'state', 'coach:chat', { answered: '2026-12-20T00:00:00.000Z' })

// Stale couple share (dated yesterday)
await putDoc(`couples/${COUPLE_ID}`, { memberUids: [U1, U2] })
await putDoc(`couples/${COUPLE_ID}/shares/FCAAAAA11111`, { code: CODE1, name: 'Gasser', date: YESTERDAY, streaks: {}, food: {}, gym: {} })

// User 2: reminders enabled, stale signal.open = true with NO real work
await putDoc(`users/${U2}`, {
  uid: U2,
  code: CODE2,
  updatedAt: OLD_TS,
  profileWriter: 'coach',
  coachLastRun: { at: '2026-12-20T00:00:00.000Z', by: 'api', state: 'done' },
  signal: { open: true, chat: 0, hello: false, at: '2026-12-20T00:00:00.000Z' },
  profile: {
    name: 'Jojo',
    sex: 'female',
    reminders: { enabled: true, photo: '09:00', workout: '18:00', meals: ['14:00'] },
  },
})
for (let i = 1; i <= 25; i++) await putKeyDoc(U2, 'nlogs', L.addDays(TODAY, -i), [{ id: `n${i}`, k: 'meal0', at: OLD_TS }])

// Threads: 1 clean thread (no disappear), 1 disappearing thread with 1 expired & 1 live message
await putDoc('threads/DM_CLEAN', { memberUids: [U1, U2] })
await putDoc('threads/DM_CLEAN/messages/m1', { id: 'm1', from: CODE1, text: 'Hello', at: OLD_TS })
await putDoc('threads/DM_DISAPPEAR', { memberUids: [U1, U2], disappear: { sec: 3600, by: CODE1, at: OLD_TS } })
await putDoc('threads/DM_DISAPPEAR/messages/m_exp', { id: 'm_exp', from: CODE1, text: 'Old', at: OLD_TS, exp: '2026-11-01T11:00:00.000Z' })
await putDoc('threads/DM_DISAPPEAR/messages/m_live', { id: 'm_live', from: CODE1, text: 'Fresh', at: OLD_TS, exp: '2099-01-01T00:00:00.000Z' })

// ---------- 1. Reminder parity & read counts across 5 time windows ----------
const u1Root = (await db.doc(`users/${U1}`).get()).data()
const cairoTime = (hhmm) => new Date(`${TODAY}T${hhmm}:00+02:00`)

for (const [label, hhmm, expectedKeys] of [
  ['idle (03:00)', '03:00', []],
  ['photo (09:15)', '09:15', ['photo']],
  ['meal0 (14:15)', '14:15', ['meal0']],
  ['workout (18:15)', '18:15', ['workout']],
  ['streak (20:15)', '20:15', ['streak']],
]) {
  const now = cairoTime(hhmm)
  const oldRun = await countReads(async () => {
    const bag = await loadBag(U1)
    return runReminders(bag, { dry: true, now })
  })
  const newRun = await countReads(async () => runCronReminders(U1, u1Root, { dry: true, now }))
  assert.deepEqual(
    newRun.result.sent.map((x) => ({ k: x.k, title: x.title })),
    oldRun.result.sent.map((x) => ({ k: x.k, title: x.title })),
    `Reminder parity failed for ${label}`,
  )
  assert.deepEqual(newRun.result.sent.map((x) => x.k), expectedKeys, `Expected keys mismatch for ${label}`)
  console.log(`[remind parity] ${label}: old=${oldRun.reads} reads, new=${newRun.reads} reads, sent=${JSON.stringify(newRun.result.sent.map(x => x.k))}`)
  assert.ok(newRun.reads < oldRun.reads, `Expected new reads (${newRun.reads}) < old reads (${oldRun.reads}) for ${label}`)
  if (expectedKeys.length === 0) assert.equal(newRun.reads, 4, 'Idle reminder check must be exactly 4 reads')
}

// ---------- 2. Full /api/cron/remind handler (run 1 vs run 2) ----------
function mockRes() {
  const out = { statusCode: 200, body: null }
  return {
    status(c) { out.statusCode = c; return this },
    json(b) { out.body = b; return this },
    out,
  }
}
const req = { headers: { authorization: 'Bearer test-cron-secret' }, url: '/api/cron/remind', query: {} }

const cron1 = await countReads(async () => {
  const r = mockRes()
  await cronHandler(req, r)
  return r.out
})
assert.equal(cron1.result.statusCode, 200)
assert.equal(cron1.result.body.shares.length, 1, 'First cron run should refresh stale share')

// Second cron run on the same day: shareRefreshedDate is set, so 0 share reads!
const cron2 = await countReads(async () => {
  const r = mockRes()
  await cronHandler(req, r)
  return r.out
})
assert.equal(cron2.result.statusCode, 200)
assert.equal(cron2.result.body.shares.length, 0, 'Second cron run should skip already-refreshed share')
console.log(`[cron handler] run1=${cron1.reads} reads (refreshed stale share), run2=${cron2.reads} reads (idle)`)
assert.ok(cron2.reads <= 20, `Expected idle cron run for 2 users <= 20 reads, got ${cron2.reads}`)

// ---------- 3. purgeExpired skips clean threads on subsequent runs ----------
// Clear any m_exp left behind when cronHandler ran outside UTC minutes 0..14, reset expClean, and seed one fresh expired message.
await db.doc('threads/DM_DISAPPEAR/messages/m_exp').delete()
await db.doc('threads/DM_CLEAN').set({ expClean: false }, { merge: true })
await putDoc('threads/DM_DISAPPEAR/messages/m_exp2', { id: 'm_exp2', from: CODE1, text: 'Old2', at: OLD_TS, exp: '2026-11-01T11:00:00.000Z' })
const p1 = await countReads(() => purgeExpired(new Date().toISOString()))
assert.equal(p1.result.removed, 1, 'Should remove 1 expired message')
assert.equal((await db.doc('threads/DM_DISAPPEAR/messages/m_live').get()).exists, true, 'Non-expired message must not be deleted')
assert.equal(p1.result.scanned, 2, 'First purge scans both threads')
const p2 = await countReads(() => purgeExpired(new Date().toISOString()))
assert.equal(p2.result.removed, 0)
assert.equal(p2.result.scanned, 1, 'Second purge must skip DM_CLEAN via expClean')
console.log(`[purgeExpired] run1=${p1.reads} reads (scanned=2, removed=1), run2=${p2.reads} reads (scanned=1, removed=0)`)

// ---------- 4. tick: stale signal.open cleared, idle tick is 2 reads, real work detected ----------
const t1 = await countReads(() => dispatch('tick', null, [], {}))
assert.equal(t1.result.work, false, 'Stale signal.open with no real work returns work:false')
const u2After = (await db.doc(`users/${U2}`).get()).data()
assert.equal(u2After.signal.open, false, 'Stale signal.open must be cleared so it does not reload every 15 min')

const t2 = await countReads(() => dispatch('tick', null, [], {}))
assert.equal(t2.result.work, false)
assert.equal(t2.reads, 2, `Idle tick must be 2 reads (lock + empty query), got ${t2.reads}`)
console.log(`[tick] stale-clear=${t1.reads} reads, subsequent idle tick=${t2.reads} reads`)

// Now add real work (a pending meal on U1) and verify tick detects it with bounded reads (NOT reading 35 nlogs + 30 media!)
const mealTs = new Date().toISOString()
await putKeyDoc(U1, 'days', TODAY, { meals: [{ id: 'm_new', title: 'Chicken', status: 'pending' }], gym: [], workouts: [] }, mealTs, 'user')
await db.doc(`users/${U1}`).set({ signal: { open: true, chat: 0, hello: false, at: mealTs } }, { merge: true })

const tWork = await countReads(() => dispatch('tick', null, [], { peek: true }))
assert.equal(tWork.result.work, true)
assert.equal(tWork.result.users.length, 1)
assert.equal(tWork.result.users[0].meals, 1)
console.log(`[tick with real work] reads=${tWork.reads} (vs >110 for full loadBag)`)
assert.ok(tWork.reads < 35, `Bounded tick should read < 35 docs, got ${tWork.reads}`)

// Test tick --mark bounded prefix lookup
const tMark = await countReads(() => dispatch('tick', null, [], {}, { mark: [U1.slice(0, 8)] }))
assert.deepEqual(tMark.result.marked, [U1.slice(0, 8)])
assert.equal(tMark.reads, 1, 'tick --mark prefix lookup should be 1 read')

// Test resolveId prefix lookup
const resId = await countReads(() => resolveId({ user: U1.slice(0, 8) }))
assert.equal(resId.result, U1)
assert.equal(resId.reads, 1, 'resolveId prefix lookup should be 1 read')

console.log('ALL QUOTA & PARITY TESTS PASSED!')
process.exit(0)
