// here.now → Firestore/S3 migration against the Firestore emulator, with a fixture built in the exact here.now
// format (AES-GCM records in `ops`, encrypted chunks in `blobs`, same key derivation as the old app).
//   npx firebase emulators:exec --only firestore --project demo-fitness-coach "node --experimental-strip-types scripts/migrate.test.mjs"
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { keysFor, spaceKeys, encryptJson, encryptBytes, shareCodeOf, canonCode } from '../app/api/_lib/herenow/crypto.mjs'
import { buildPlan, applyPlan, claimedResolver, legacyCodes, remapPlan } from '../app/api/_lib/herenow/migrate.mjs'

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080'
process.env.MEDIA_DRIVER = 'memory'
const { admin, db } = await import('../app/api/_lib/admin.ts')
const { claimLegacy } = await import('../app/api/_lib/delete.ts')
const { canAccess } = await import('../app/api/_lib/media-access.ts')
const FieldValue = admin.firestore.FieldValue

// ---------- fixture ----------
const ALPHA = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
const sid = () => 'FIT-' + [0, 1, 2].map(() => Array.from(randomBytes(4), (b) => ALPHA[b % ALPHA.length]).join('')).join('-')
const SID = { omar: sid(), mariam: sid(), sara: sid(), lina: sid() }
const CODE = {}; for (const [k, s] of Object.entries(SID)) CODE[k] = await shareCodeOf(s)
const C = Object.fromEntries(Object.entries(CODE).map(([k, v]) => [k, canonCode(v)]))
const DAN = 'FC-DDDDD-EEEEE'
const FAM = 'FAM-TEST1-FAMLY', GRP = 'GRP-TEST1-SQUAD'
const ops = [], blobs = new Map()
let clock = Date.parse('2026-11-01T08:00:00Z')
const ts = () => new Date((clock += 60_000)).toISOString()
const rid = () => randomBytes(8).toString('hex')
async function put(keys, k, v) { ops.push({ id: rid(), createdAt: ts(), data: { o: keys.owner, e: await encryptJson(keys.key, { k, v, ts: clock, d: 'dev' }) } }) }
async function bytes(keys, buf, parts = 2) {
  const ids = []; const n = Math.ceil(buf.length / parts)
  for (let i = 0; i < buf.length; i += n) { const id = rid(); blobs.set(id, { id, createdAt: ts(), data: { o: keys.owner, e: await encryptBytes(keys.key, buf.subarray(i, i + n)) } }); ids.push(id) }
  return ids
}
const JPEG = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(3000)])
const WEBM_AUDIO = () => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('....webm..A_OPUS....'), randomBytes(2000)])
const MP4 = () => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), randomBytes(4000)])

const U = { omar: await keysFor(SID.omar), mariam: await keysFor(SID.mariam), lina: await keysFor(SID.lina) }
const now = '2026-11-10T10:00:00.000Z'
await put(U.omar, 'profile', { name: 'Omar', sex: 'male', onboarded: true, goal: 'Lean', createdAt: now, couple: { code: CODE.mariam, name: 'Mariam', status: 'active', since: now }, family: { code: FAM, name: 'Gasser family', joined: now, owner: true }, groups: [{ code: GRP, name: 'Squad', joined: now, owner: true }] })
await put(U.omar, 'day:2026-11-10', { meals: [{ id: 'm1', title: 'Ful', kcal: 480 }], workouts: [], gym: [] })
const imgFull = await bytes(U.omar, JPEG(), 3), imgThumb = await bytes(U.omar, JPEG(), 1)
await put(U.omar, 'blob:img1', { id: 'img1', kind: 'progress', mime: 'image/jpeg', w: 720, h: 960, bytes: 3004, chunks: imgFull, thumb: imgThumb, date: '2026-11-10', createdAt: now })
await put(U.omar, 'body:2026-11-10', { date: '2026-11-10', photos: ['img1'] })
await put(U.omar, 'cmsg:0001', { id: '0001', from: 'coach', kind: 'text', text: 'Welcome', at: now })
await put(U.omar, 'push:dev1', { sub: { endpoint: 'https://push.example/x', keys: { auth: 'a', p256dh: 'b' } }, at: now })
await put(U.omar, 'tmp:gone', { x: 1 }); await put(U.omar, 'tmp:gone', null)
await put(U.omar, 'bad:nested', { grid: [[1, 2], [3, 4]] })
await put(U.mariam, 'profile', { name: 'Mariam', sex: 'female', onboarded: true, createdAt: now, couple: { code: CODE.omar, status: 'active', since: now }, family: { code: FAM, joined: now }, groups: [{ code: GRP, joined: now }] })
await put(U.mariam, 'day:2026-11-10', { meals: [], workouts: [{ id: 'w1', title: 'Upper', minutes: 30 }] })
await put(U.lina, 'profile', { name: 'Lina', sex: 'female', onboarded: true, createdAt: now })
await put(U.lina, 'day:2026-11-11', { meals: [{ id: 'l1', title: 'Koshary' }] })

const card = (k) => spaceKeys('card', CODE[k])
const avatarChunks = await bytes(await card('omar'), JPEG(), 2)
const avatarHd = { chunks: avatarChunks, w: 512, h: 512, src: 'p1' }
await put(await card('omar'), 'card', { code: CODE.omar, name: 'Omar', sex: 'male', avatar: 'data:image/jpeg;base64,AAAA', avatarHd, at: now })
await put(await card('mariam'), 'card', { code: CODE.mariam, name: 'Mariam', sex: 'female', at: now })
await put(await card('sara'), 'card', { code: CODE.sara, name: 'Sara', sex: 'female', at: now })
await put(await card('lina'), 'card', { code: CODE.lina, name: 'Lina', sex: 'female', at: now })
await put(await spaceKeys('inbox', CODE.mariam), `req:${CODE.omar}`, { from: CODE.omar, name: 'Omar', type: 'couple', at: now })

const shareOf = (k, extra = {}) => ({ v: 1, code: CODE[k], name: k, at: now, date: '2026-11-10', shares: { streaks: true, gym: true, food: false, location: false, snaps: false, weight: false }, streaks: { gym: { days: 3 } }, ...extra })
const [ca, cb] = [C.omar, C.mariam].sort()
const couple = await spaceKeys('circle', `COUPLE${ca}${cb}`)
await put(couple, `share:${CODE.omar}`, shareOf('omar', { avatarHd }))
await put(couple, `share:${CODE.mariam}`, shareOf('mariam'))

const fam = await spaceKeys('circle', FAM)
await put(fam, 'meta', { name: 'Gasser family', createdAt: now })
for (const k of ['omar', 'mariam', 'sara']) await put(fam, `share:${CODE[k]}`, shareOf(k, k === 'omar' ? { avatarHd } : {}))
const famPhoto = await bytes(fam, JPEG(), 2)
await put(fam, 'mem:fm1', { id: 'fm1', by: CODE.mariam, byName: 'Mariam', date: '2026-11-09', title: 'Picnic', photos: [{ kind: 'image', chunks: famPhoto, mime: 'image/jpeg', bytes: 3004, w: 800, h: 600 }], at: now })

const grp = await spaceKeys('group', GRP)
await put(grp, 'meta', { name: 'Squad', desc: 'Morning crew', tier: 'B', icon: 'squad', by: CODE.omar, createdAt: now })
await put(grp, 'image', 'data:image/jpeg;base64,BBBB')
for (const k of ['omar', 'mariam', 'sara']) await put(grp, `share:${CODE[k]}`, shareOf(k))
await put(grp, `role:${C.omar}`, { admin: true, plays: true, by: CODE.omar, at: now })
await put(grp, `role:${C.mariam}`, { admin: false, plays: true, by: CODE.mariam, at: now })
await put(grp, `role:${C.sara}`, { admin: false, plays: true, kicked: true, by: CODE.omar, at: now })
await put(grp, `role:${canonCode(DAN)}`, { admin: false, plays: true, kicked: true, by: CODE.omar, at: now })

const [da, db2] = [C.omar, C.mariam].sort()
const dm = await spaceKeys('dm', `DM${da}${db2}`)
const TID = `DM_${da}_${db2}`
const msg = (id, from, extra) => ({ id, from: CODE[from], name: from, at: ts(), ...extra })
await put(dm, 'm:001', msg('001', 'mariam', { kind: 'text', text: 'You training today?' }))
await put(dm, 'm:002', msg('002', 'omar', { kind: 'media', media: { kind: 'image', chunks: await bytes(dm, JPEG()), mime: 'image/jpeg', bytes: 3004, w: 800, h: 600, thumb: 'data:image/jpeg;base64,CCCC' } }))
await put(dm, 'm:003', msg('003', 'mariam', { kind: 'media', media: { kind: 'voice', chunks: await bytes(dm, WEBM_AUDIO()), mime: 'audio/webm;codecs=opus', bytes: 2024, dur: 4.2 } }))
await put(dm, 'm:004', msg('004', 'omar', { kind: 'media', media: { kind: 'video', chunks: await bytes(dm, MP4(), 3), mime: 'video/mp4', bytes: 4012, w: 720, h: 1280, dur: 6 } }))
await put(dm, 'm:005', msg('005', 'mariam', { kind: 'kiss', text: '💋' }))
await put(dm, `read:${C.omar}`, now); await put(dm, `read:${C.mariam}`, now)
await put(dm, 'mem:dm1', { id: 'dm1', by: CODE.omar, byName: 'Omar', date: '2026-11-08', title: 'First gym day', photos: [{ kind: 'image', chunks: await bytes(dm, JPEG()), mime: 'image/jpeg', bytes: 3004 }], at: now })
await put(dm, 'drive:002', { link: 'https://drive.google.com/x', fileId: 'f1' })
const [sa, sb] = [C.omar, C.sara].sort()
const dmS = await spaceKeys('dm', `DM${sa}${sb}`)
await put(dmS, 'm:s01', msg('s01', 'sara', { kind: 'text', text: 'Salam Omar' }))
// noise: another app's records and garbage must be ignored
ops.push({ id: rid(), createdAt: ts(), data: { o: 'fc-del', e: 'xx' } }, { id: rid(), createdAt: ts(), data: { o: U.omar.owner, e: 'bm90IGVuY3J5cHRlZA==' } })

const source = { ops, getBlob: async (id) => blobs.get(id) || null }
const store = new Map()
const sink = () => ({ db, FieldValue, getBlob: source.getBlob, putObject: async (k, b, t) => { store.set(k, { b, t }) }, hasObject: async (k) => store.has(k) })
const run = async () => { const p = await buildPlan(source, [SID.omar, SID.mariam]); remapPlan(p, await claimedResolver(db, legacyCodes(p))); return { p, out: await applyPlan(p, sink()) } }

let failed = 0
async function check(name, fn) { try { await fn(); console.log('ok', name) } catch (e) { failed++; console.error('FAIL', name, '\n ', e.stack?.split('\n').slice(0, 3).join('\n  ')) } }
const get = async (p) => (await db.doc(p).get()).data()
const L = (k) => `legacy:${C[k]}`

// ---------- tests ----------
let plan
await check('dry run builds a complete plan and writes nothing', async () => {
  plan = await buildPlan(source, [SID.omar, SID.mariam])
  const c = plan.counts
  assert.equal(c.people, 2); assert.equal(c.threads, 2); assert.equal(c.messages, 6); assert.equal(c.memories, 2)
  assert.equal(c.families, 1); assert.equal(c.groups, 1); assert.equal(c.couples, 1); assert.equal(c.requests, 1)
  assert.equal(c['media.chat-image'], 1); assert.equal(c['media.chat-voice'], 1); assert.equal(c['media.chat-video'], 1)
  assert.equal(c['media.family-photo'], 1); assert.equal(c['media.memory-photo'], 1); assert.equal(c['media.avatar'], 1)
  assert.equal(c['media.user-photo'], 1); assert.equal(c['media.user-thumb'], 1)
  assert.equal(plan.skipped.length, 1, 'nested-array key is reported, not written')
  assert.ok(!plan.docs.some((d) => d.path.endsWith('/tmp:gone')), 'a key whose newest write is null stays deleted')
  assert.equal((await db.collection('threads').get()).size, 0)
})
let first
await check('first run writes chats, media with the right types, memories, family, group, couple', async () => {
  first = (await run()).out
  assert.deepEqual(first.errors, [])
  const t = await get(`threads/${TID}`)
  assert.deepEqual([...t.memberUids].sort(), [L('omar'), L('mariam')].sort())
  const msgs = await db.collection(`threads/${TID}/messages`).get()
  assert.equal(msgs.size, 5)
  const m3 = await get(`threads/${TID}/messages/003`)
  assert.equal(m3.uid, L('mariam')); assert.equal(m3.media.chunks.length, 1)
  assert.ok(m3.media.chunks[0].startsWith(`shared/threads/${TID}/media/`))
  assert.equal(store.get(m3.media.chunks[0]).t, 'audio/webm')
  assert.equal(store.get((await get(`threads/${TID}/messages/004`)).media.chunks[0]).t, 'video/mp4')
  const m2 = await get(`threads/${TID}/messages/002`)
  assert.equal(store.get(m2.media.chunks[0]).t, 'image/jpeg'); assert.equal(m2.media.thumb, 'data:image/jpeg;base64,CCCC')
  assert.equal(store.get(m2.media.chunks[0]).b.length, 3004, 'chunks are decrypted and joined')
  assert.equal((await get(`threads/${TID}/reads/${C.omar}`)).uid, L('omar'))
  assert.equal((await get(`threads/${TID}/memories/dm1`)).photos[0].chunks[0].split('/')[1], 'threads')
  assert.ok(await get(`threads/${TID}/drive/002`))
  const ts2 = await get(`threads/DM_${sa}_${sb}`)
  assert.ok(ts2.memberUids.includes(L('sara')), 'a person who never migrated keeps a stand-in')
  const f = await get(`families/${canonCode(FAM)}`)
  assert.equal(f.ownerUid, L('omar')); assert.equal(f.size, 3); assert.ok(f.memberUids.includes(L('sara')))
  const fm = await get(`families/${canonCode(FAM)}/memories/fm1`)
  assert.equal(fm.uid, L('mariam')); assert.equal(store.get(fm.photos[0].chunks[0]).t, 'image/jpeg')
  assert.ok(fm.photos[0].chunks[0].startsWith(`shared/families/${canonCode(FAM)}/media/`))
  const fs = await get(`families/${canonCode(FAM)}/shares/${C.omar}`)
  assert.ok(fs.avatarHd.chunks[0].startsWith(`shared/cards/${C.omar}/avatar/`))
  const g = await get(`groups/${canonCode(GRP)}`)
  assert.equal(g.ownerUid, L('omar')); assert.deepEqual(g.adminUids, [L('omar')])
  assert.deepEqual([...g.memberUids].sort(), [L('omar'), L('mariam')].sort())
  assert.deepEqual([...g.kickedUids].sort(), [L('sara'), `legacy:${canonCode(DAN)}`].sort())
  assert.equal(g.image, 'data:image/jpeg;base64,BBBB'); assert.equal(g.tier, 'B')
  assert.equal((await get(`groups/${canonCode(GRP)}/roles/${C.sara}`)).kicked, true)
  assert.ok(await get(`couples/${ca}_${cb}/shares/${C.mariam}`))
  assert.equal((await get(`cards/${C.omar}`)).uid, L('omar'))
  assert.equal((await get(`inboxes/${C.mariam}/requests/${C.omar}`)).fromUid, L('omar'))
  const media = (await get(`legacy/${SID.omar.replace(/^FIT-/, '').replace(/-/g, '')}/media/img1`)).value
  assert.ok(media.chunks[0].startsWith(`users/legacy-${C.omar}/media/`)); assert.notEqual(media.chunks[0], media.thumb[0])
  assert.equal(store.get(media.chunks[0]).b.length, 3004)
  const root = await get(`legacy/${SID.omar.replace(/^FIT-/, '').replace(/-/g, '')}`)
  assert.equal(root.profile.name, 'Omar'); assert.equal(root.code, CODE.omar)
})
await check('re-run is idempotent: no duplicate media or docs', async () => {
  const before = store.size
  const { out } = await run()
  assert.deepEqual(out.errors, [])
  assert.equal(store.size, before); assert.equal(out.media, 0); assert.equal(out.mediaSkip, before)
  assert.ok(out.ledgerSkip >= 8)
  assert.equal(out.written, 0, 'a re-run with nothing new writes nothing'); assert.ok(out.unchanged > 0)
  assert.equal((await db.collection(`threads/${TID}/messages`).get()).size, 5)
  assert.equal((await get(`families/${canonCode(FAM)}`)).memberUids.length, 3)
})
await check('a message someone deleted is not brought back', async () => {
  await db.doc(`threads/${TID}/messages/005`).delete()
  await run()
  assert.equal((await db.doc(`threads/${TID}/messages/005`).get()).exists, false)
})
const OMAR = 'uid-omar-real'
await check('claiming a Sync ID swaps the stand-in everywhere and unlocks the migrated photos', async () => {
  await db.doc(`users/${OMAR}`).set({ uid: OMAR, code: 'FC-NEWCO-DE123', createdAt: now })
  const r = await claimLegacy(OMAR, SID.omar)
  assert.equal(r.ok, true)
  const u = await get(`users/${OMAR}`)
  assert.equal(u.code, CODE.omar); assert.equal(u.legacyCode, C.omar); assert.equal(u.profile.name, 'Omar')
  assert.ok((await get(`users/${OMAR}/days/2026-11-10`)).value.meals.length)
  assert.ok((await get(`users/${OMAR}/media/img1`)).value.chunks[0].startsWith(`users/legacy-${C.omar}/`))
  const t = await get(`threads/${TID}`); assert.ok(t.memberUids.includes(OMAR)); assert.ok(!t.memberUids.includes(L('omar')))
  assert.equal((await get(`threads/${TID}/messages/002`)).uid, OMAR)
  assert.equal((await get(`threads/${TID}/messages/001`)).uid, L('mariam'))
  assert.equal((await get(`threads/${TID}/reads/${C.omar}`)).uid, OMAR)
  assert.equal((await get(`threads/${TID}/memories/dm1`)).uid, OMAR)
  const f = await get(`families/${canonCode(FAM)}`); assert.equal(f.ownerUid, OMAR); assert.ok(f.memberUids.includes(OMAR))
  assert.equal((await get(`families/${canonCode(FAM)}/shares/${C.omar}`)).uid, OMAR)
  const g = await get(`groups/${canonCode(GRP)}`)
  assert.equal(g.ownerUid, OMAR); assert.deepEqual(g.adminUids, [OMAR]); assert.ok(g.memberUids.includes(OMAR))
  assert.equal((await get(`groups/${canonCode(GRP)}/roles/${C.omar}`)).uid, OMAR)
  assert.ok((await get(`couples/${ca}_${cb}`)).memberUids.includes(OMAR))
  assert.equal((await get(`cards/${C.omar}`)).uid, OMAR)
  assert.equal((await get(`inboxes/${C.mariam}/requests/${C.omar}`)).fromUid, OMAR)
  const key = (await get(`users/${OMAR}/media/img1`)).value.chunks[0]
  assert.equal(await canAccess(OMAR, key, false), true)
  assert.equal(await canAccess(OMAR, key, true), false, 'migrated photos are read-only')
  assert.equal(await canAccess('someone-else', key, false), false)
  assert.equal(await canAccess(OMAR, (await get(`threads/${TID}/messages/003`)).media.chunks[0], false), true)
  assert.equal(await canAccess('someone-else', (await get(`threads/${TID}/messages/003`)).media.chunks[0], false), false)
  assert.equal((await claimLegacy('uid-thief', SID.omar)).error?.includes('already'), true)
})
await check('a re-run after the claim keeps real uids and what the person wrote since', async () => {
  await db.doc(`families/${canonCode(FAM)}/shares/${C.omar}`).set({ uid: OMAR, code: CODE.omar, canon: C.omar, name: 'Omar (new)', deleted: false })
  const { out } = await run()
  assert.deepEqual(out.errors, []); assert.ok(out.claimedSkip > 0)
  assert.equal((await get(`families/${canonCode(FAM)}/shares/${C.omar}`)).name, 'Omar (new)')
  for (const col of ['threads', 'families', 'groups', 'couples']) {
    for (const d of (await db.collection(col).get()).docs) {
      const x = d.data()
      assert.ok(![...(x.memberUids || []), ...(x.adminUids || []), x.ownerUid].includes(L('omar')), `${col}/${d.id} has the stand-in again`)
    }
  }
  assert.equal((await get(`cards/${C.omar}`)).uid, OMAR)
  assert.equal((await get(`threads/${TID}/messages/002`)).uid, OMAR)
})
await check('claim migrates on demand when the coach never ran the script for that person', async () => {
  const r = await claimLegacy('uid-lina', SID.lina, { source: { listOps: async () => ops, getBlob: source.getBlob } })
  assert.equal(r.ok, true); assert.equal(r.name, 'Lina')
  assert.equal((await get('users/uid-lina')).legacyCode, C.lina)
  assert.ok((await get('users/uid-lina/days/2026-11-11')).value.meals.length)
  assert.equal((await get(`cards/${C.lina}`)).uid, 'uid-lina')
  const none = await claimLegacy('uid-x', sid(), { source: { listOps: async () => ops, getBlob: source.getBlob } })
  assert.ok(none.error, 'an unknown Sync ID creates nothing')
})

console.log(failed ? `${failed} failed` : 'migration ok')
process.exit(failed ? 1 : 0)
