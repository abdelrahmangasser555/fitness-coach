#!/usr/bin/env node
// Copy here.now accounts into Firestore/Storage under legacy/{syncId}.
// Run later on the coach machine, which has ~/.herenow/config.json and the Sync IDs.
// Idempotent. Supports --dry-run. Does not delete anything on here.now.
//
//   node scripts/migrate-herenow-to-firebase.mjs --dry-run
//   node scripts/migrate-herenow-to-firebase.mjs --sid FIT-… [--sid FIT-…]
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/migrate-herenow-to-firebase.mjs --sid FIT-…
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { keysFor, spaceKeys, decryptJson, decryptBytes, shareCodeOf, canon, canonCode } from './herenow-crypto.mjs'

const args = process.argv.slice(2)
const dry = args.includes('--dry-run')
const sids = []
for (let i = 0; i < args.length; i++) if (args[i] === '--sid') sids.push(args[++i])
const home = path.join(os.homedir(), '.fitness-coach')
const cfg = fs.existsSync(path.join(home, 'config.json')) ? JSON.parse(fs.readFileSync(path.join(home, 'config.json'), 'utf8')) : {}
if (!sids.length && cfg.sid) sids.push(cfg.sid)
for (const u of cfg.users || []) if (u.sid) sids.push(u.sid)
const here = path.join(os.homedir(), '.herenow/config.json')
if (!fs.existsSync(here)) {
  console.error('Missing ~/.herenow/config.json. Run this on the coach machine that still has the here.now key. Nothing was changed.')
  process.exit(1)
}
if (!sids.length) { console.error('Pass --sid FIT-… or set sid in ~/.fitness-coach/config.json'); process.exit(1) }
const { apiKey } = JSON.parse(fs.readFileSync(here, 'utf8'))
const slug = process.env.FC_SLUG || cfg.slug || 'blissful-sonnet-qjq8'
const API = `https://here.now/api/v1/publishes/${slug}/data`
const H = { authorization: `Bearer ${apiKey}` }

async function listAll(col) {
  const recs = []; let cursor = null
  do {
    const res = await fetch(`${API}/${col}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { headers: H })
    if (!res.ok) throw new Error(`here.now ${col} ${res.status}`)
    const j = await res.json()
    recs.push(...(j.records || []))
    cursor = j.nextCursor
  } while (cursor)
  return recs
}

const COLS = [['day:', 'days'], ['plan:', 'plans'], ['body:', 'snaps'], ['loc:', 'locations'], ['session:', 'sessions'], ['blob:', 'media'], ['exp:', 'expenses'], ['nlog:', 'nlogs'], ['cmsg:', 'messages'], ['creact:', 'reactions'], ['push:', 'devices'], ['nack:', 'nacks']]
function locate(k) {
  for (const [pre, col] of COLS) if (k.startsWith(pre)) return { col, id: k.slice(pre.length) }
  return { col: 'state', id: k }
}

const ops = await listAll('ops')
console.log(`read ${ops.length} ops ${dry ? '(dry-run)' : ''}`)

let admin, db
if (!dry) {
  const mod = await import('firebase-admin')
  admin = mod.default
  if (!admin.apps.length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
      const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
      admin.initializeApp({ credential: admin.credential.cert(sa), projectId: sa.project_id })
    } else admin.initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || 'demo-fitness-coach' })
  }
  db = admin.firestore()
}

const summary = []
for (const sid of [...new Set(sids)]) {
  const { owner, key } = await keysFor(sid)
  const state = {}
  for (const r of ops) {
    if (r.data?.o !== owner) continue
    try {
      const p = await decryptJson(key, r.data.e)
      const t = `${r.createdAt}|${r.id}`
      if (!state[p.k] || t > state[p.k].t) state[p.k] = { v: p.v, t }
    } catch { /* not this key */ }
  }
  const code = await shareCodeOf(sid)
  const canonSid = canon(sid)
  const profile = state.profile?.v || null
  const legacyId = `legacy:${canonSid}`
  const counts = { keys: Object.keys(state).length, blobs: 0, spaces: 0 }
  if (!dry) {
    const ref = db.doc(`legacy/${canonSid}`)
    await ref.set({ syncId: sid, code, profile, uid: legacyId, claimedBy: null, migratedAt: new Date().toISOString() }, { merge: true })
    for (const [k, e] of Object.entries(state)) {
      if (k === 'profile' || e.v == null) continue
      const where = locate(k)
      await ref.collection(where.col).doc(where.id).set({ value: e.v, updatedAt: e.t, by: 'migration' })
    }
    await db.doc(`cards/${canonCode(code)}`).set({ code, uid: legacyId, name: profile?.name || 'Me', sex: profile?.sex || null, coachName: profile?.coachName || null, at: new Date().toISOString() }, { merge: true })
  }
  // shared spaces this person belongs to
  const spaces = [['card', code], ['inbox', code]]
  if (profile?.couple?.code) spaces.push(['circle', 'COUPLE' + [canonCode(code), canonCode(profile.couple.code)].sort().join('')])
  if (profile?.family?.code) spaces.push(['circle', profile.family.code])
  for (const g of profile?.groups || []) spaces.push(['group', g.code])
  for (const [label, secret] of spaces) {
    const sk = await spaceKeys(label === 'circle' ? 'circle' : label, secret)
    const entries = {}
    for (const r of ops) {
      if (r.data?.o !== sk.owner) continue
      try {
        const p = await decryptJson(sk.key, r.data.e)
        const t = `${r.createdAt}|${r.id}`
        if (!entries[p.k] || t > entries[p.k].t) entries[p.k] = p.v
      } catch { /* ignore */ }
    }
    counts.spaces++
    if (dry) continue
    if (label === 'card' && entries.card) await db.doc(`cards/${canonCode(code)}`).set({ ...entries.card, uid: legacyId }, { merge: true })
    if (label === 'inbox') for (const [k, v] of Object.entries(entries)) if (k.startsWith('req:') && v) await db.doc(`inboxes/${canonCode(code)}/requests/${canonCode(k.slice(4))}`).set({ ...v, fromUid: legacyId }, { merge: true })
    if (label === 'group') {
      const id = canonCode(secret)
      if (entries.meta) await db.doc(`groups/${id}`).set({ ...entries.meta, ownerUid: legacyId, memberUids: admin.firestore.FieldValue.arrayUnion(legacyId), adminUids: entries.meta.by && canonCode(entries.meta.by) === canonCode(code) ? admin.firestore.FieldValue.arrayUnion(legacyId) : [], image: entries.image || null, size: 1 }, { merge: true })
      for (const [k, v] of Object.entries(entries)) {
        if (k.startsWith('share:') && v) await db.doc(`groups/${id}/shares/${canonCode(k.slice(6))}`).set({ ...v, uid: legacyId }, { merge: true })
        if (k.startsWith('role:') && v) await db.doc(`groups/${id}/roles/${k.slice(5)}`).set({ ...v, uid: legacyId }, { merge: true })
      }
    }
    if (label === 'circle' && String(secret).toUpperCase().includes('FAM')) {
      const id = canonCode(secret)
      if (entries.meta) await db.doc(`families/${id}`).set({ name: entries.meta.name, createdAt: entries.meta.createdAt, ownerUid: profile?.family?.owner ? legacyId : null, memberUids: admin.firestore.FieldValue.arrayUnion(legacyId), size: 1 }, { merge: true })
      for (const [k, v] of Object.entries(entries)) if (k.startsWith('share:') && v) await db.doc(`families/${id}/shares/${canonCode(k.slice(6))}`).set({ ...v, uid: canonCode(k.slice(6)) === canonCode(code) ? legacyId : `legacy:code:${canonCode(k.slice(6))}` }, { merge: true })
    }
    if (label === 'circle' && String(secret).startsWith('COUPLE')) {
      const id = [canonCode(code), canonCode(profile.couple.code)].sort().join('_')
      await db.doc(`couples/${id}`).set({ codes: [canonCode(code), canonCode(profile.couple.code)], memberUids: admin.firestore.FieldValue.arrayUnion(legacyId), createdAt: new Date().toISOString() }, { merge: true })
      for (const [k, v] of Object.entries(entries)) if (k.startsWith('share:') && v) await db.doc(`couples/${id}/shares/${canonCode(k.slice(6))}`).set({ ...v, uid: canonCode(k.slice(6)) === canonCode(code) ? legacyId : `legacy:code:${canonCode(k.slice(6))}` }, { merge: true })
    }
  }
  // media bytes: one file per blob, referenced by the copied meta
  if (!dry) {
    for (const [k, e] of Object.entries(state)) {
      if (!k.startsWith('blob:') || !e.v?.chunks?.length) continue
      try {
        const parts = []
        for (const id of e.v.chunks) {
          const res = await fetch(`${API}/blobs/${id}`, { headers: H })
          if (!res.ok) continue
          const j = await res.json()
          parts.push(Buffer.from(await decryptBytes(key, j.record.data.e)))
        }
        if (!parts.length) continue
        const buf = Buffer.concat(parts)
        const storagePath = `users/legacy-${canonSid}/media/${e.v.id}.jpg`
        if (process.env.S3_BUCKET && process.env.AWS_ACCESS_KEY_ID) {
          const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3')
          const client = new S3Client({ region: process.env.AWS_REGION || 'eu-central-1' })
          await client.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: storagePath, Body: buf, ContentType: 'image/jpeg' }))
        } else console.error(`blob ${e.v.id}: AWS credentials not set, key recorded, bytes not uploaded`)
        await db.doc(`legacy/${canonSid}/media/${e.v.id}`).set({ value: { ...e.v, chunks: [storagePath], thumb: [storagePath] }, updatedAt: e.t, by: 'migration' })
        counts.blobs++
      } catch (err) { console.error('blob', k, err.message) }
    }
  }
  summary.push({ sid, ...counts, dry })
  console.log(JSON.stringify(summary.at(-1)))
}
console.log(JSON.stringify({ ok: true, dry, accounts: summary.length, note: 'here.now was not modified' }, null, 2))
