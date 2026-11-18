#!/usr/bin/env node
// Copy here.now accounts into Firestore + S3. Reads here.now only (list ops, fetch blobs); never writes to it.
//
//   node scripts/migrate-herenow-to-firebase.mjs --dry-run                 # counts only, touches nothing
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/migrate-herenow-to-firebase.mjs   # emulator, media to a local folder
//   node scripts/migrate-herenow-to-firebase.mjs --write-production        # real Firestore + S3 (only after review)
//
// Accounts: ~/.fitness-coach/config.json `sid` + users.json (minus `ignore`), or --sid FIT-… (repeatable).
// Idempotent: deterministic ids and S3 keys, write-once messages/memories (a deleted one is not restored),
// claimed accounts are never overwritten, and people who already claimed get their real uid, not a stand-in.
// Output never includes Sync IDs or secrets.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildPlan, applyPlan, claimedResolver, legacyCodes, remapPlan } from './herenow-migrate-lib.mjs'

const args = process.argv.slice(2)
const dry = args.includes('--dry-run')
const prod = args.includes('--write-production')
const asJson = args.includes('--json')
const sids = []
for (let i = 0; i < args.length; i++) if (args[i] === '--sid') sids.push(args[++i])
const home = path.join(os.homedir(), '.fitness-coach')
const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null)
const cfg = readJson(path.join(home, 'config.json')) || {}
if (!sids.length) {
  if (cfg.sid) sids.push(cfg.sid)
  for (const u of cfg.users || []) sids.push(u.sid || u)
  const users = readJson(path.join(home, 'users.json'))
  const ignore = new Set((users?.ignore || []).map((s) => String(s).toUpperCase()))
  for (const sid of Object.keys(users?.users || {})) if (!ignore.has(sid.toUpperCase())) sids.push(sid)
}
const here = readJson(path.join(os.homedir(), '.herenow/config.json'))
if (!here?.apiKey) { console.error('Missing ~/.herenow/config.json. Run this on the coach box. Nothing was changed.'); process.exit(1) }
if (!sids.length) { console.error('No accounts: pass --sid FIT-… or set them in ~/.fitness-coach.'); process.exit(1) }
const emulator = !!process.env.FIRESTORE_EMULATOR_HOST
if (!dry && !emulator && !prod) { console.error('Refusing to write: use --dry-run, set FIRESTORE_EMULATOR_HOST, or pass --write-production.'); process.exit(1) }

const slug = process.env.FC_SLUG || cfg.slug || 'blissful-sonnet-qjq8'
const API = `https://here.now/api/v1/publishes/${slug}/data`
const H = { authorization: `Bearer ${here.apiKey}` }
async function listAll(col) {
  const recs = []; let cursor = null
  do {
    const res = await fetch(`${API}/${col}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { headers: H })
    if (!res.ok) throw new Error(`here.now ${col} ${res.status}`)
    const j = await res.json()
    recs.push(...(j.records || [])); cursor = j.nextCursor
  } while (cursor)
  return recs
}
async function getBlob(id) {
  const res = await fetch(`${API}/blobs/${encodeURIComponent(id)}`, { headers: H })
  if (!res.ok) return null
  return (await res.json()).record
}

const ops = await listAll('ops')
const plan = await buildPlan({ ops, getBlob }, sids)
const summary = { dry, target: dry ? 'none' : emulator ? 'emulator' : 'production', opsRead: ops.length, users: plan.users.map((u, i) => ({ n: i + 1, keys: u.keys, onboarded: u.onboarded })), counts: plan.counts, skipped: plan.skipped.map((s) => ({ col: s.path.split('/')[0], why: s.why })) }

if (!dry) {
  const admin = (await import('firebase-admin')).default
  if (!admin.apps.length) {
    if (emulator) admin.initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || 'demo-fitness-coach' })
    else {
      const sa = process.env.FIREBASE_SERVICE_ACCOUNT ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT) : readJson(path.join(home, 'firebase-admin.json'))
      admin.initializeApp({ credential: admin.credential.cert(sa), projectId: sa.project_id })
    }
  }
  const db = admin.firestore(); db.settings({ ignoreUndefinedProperties: true })
  remapPlan(plan, await claimedResolver(db, legacyCodes(plan)))
  let putObject, hasObject
  if (prod) {
    const { S3Client, PutObjectCommand, HeadObjectCommand } = await import('@aws-sdk/client-s3')
    const c = readJson(path.join(home, 'aws-app-credentials.json')) || {}
    const s3 = new S3Client({ region: process.env.AWS_REGION || c.region || 'eu-central-1', credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID || c.aws_access_key_id, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || c.aws_secret_access_key } })
    const Bucket = process.env.S3_BUCKET || c.bucket || 'fitness-coach-media-euc1'
    putObject = (Key, Body, ContentType) => s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType }))
    hasObject = (Key) => s3.send(new HeadObjectCommand({ Bucket, Key })).then(() => true, () => false)
  } else {
    const dir = process.env.MIGRATION_MEDIA_DIR || '/tmp/fc-migration-media'
    putObject = async (key, body, type) => { const f = path.join(dir, key); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); fs.writeFileSync(f + '.type', type) }
    hasObject = async (key) => fs.existsSync(path.join(dir, key))
  }
  summary.result = await applyPlan(plan, { db, FieldValue: admin.firestore.FieldValue, getBlob, putObject, hasObject })
}
console.log(asJson ? JSON.stringify(summary) : JSON.stringify(summary, null, 2))
console.log('here.now was not modified')
