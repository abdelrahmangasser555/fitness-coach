#!/usr/bin/env node
// Coach CLI: read/write a user's Fitness Coach data in here.now Site Data (owner API) from the box.
// Same encryption + event-sourced KV format as the app (see ../COACH_API.md).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'
import { webcrypto as crypto } from 'node:crypto'
const HOME = path.join(os.homedir(), '.fitness-coach')
const cfg = fs.existsSync(path.join(HOME, 'config.json')) ? JSON.parse(fs.readFileSync(path.join(HOME, 'config.json'))) : {}
const args = process.argv.slice(2)
const flag = (n, d) => { const i = args.indexOf('--' + n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v }
const bool = (n) => { const i = args.indexOf('--' + n); if (i < 0) return false; args.splice(i, 1); return true }
const SID = flag('sid', process.env.FC_SID || cfg.sid)
const SLUG = flag('slug', process.env.FC_SLUG || cfg.slug || 'blissful-sonnet-qjq8')
const KEY = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.herenow/config.json'))).apiKey
const API = `https://here.now/api/v1/publishes/${SLUG}/data`
const H = { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }
const enc = new TextEncoder(), dec = new TextDecoder()
const canon = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^FIT/, '')
const TZ = 'Africa/Cairo'
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
const nowHM = () => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)

async function keys(sid) {
  const c = canon(sid)
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('fc-owner:' + c)))
  const owner = Buffer.from(h.slice(0, 16)).toString('hex')
  const base = await crypto.subtle.importKey('raw', enc.encode(c), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('fc-salt-v1'), iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { owner, key }
}
async function encB(k, data) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, data)); return Buffer.concat([iv, ct]).toString('base64') }
async function decB(k, s) { const raw = Buffer.from(s, 'base64'); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, k, raw.subarray(12))) }

async function req(url, opt = {}) {
  for (let t = 0; t < 5; t++) {
    const r = await fetch(url, { ...opt, headers: { ...H, ...(opt.headers || {}) } })
    if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 1500 * (t + 1))); continue }
    const j = r.status === 204 ? {} : await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j)}`)
    return j
  }
  throw new Error('here.now API unavailable')
}

let K
async function load() {
  if (!SID) throw new Error('No Sync ID: pass --sid FIT-XXXX-XXXX-XXXX or set ~/.fitness-coach/config.json {"sid": ...}')
  K = await keys(SID)
  const recs = []; let cursor = null
  do { const j = await req(`${API}/ops?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); recs.push(...j.records); cursor = j.nextCursor } while (cursor)
  const state = {}; const all = {}
  for (const r of recs.reverse()) {
    if (r.data?.o !== K.owner) continue
    try { const p = JSON.parse(dec.decode(await decB(K.key, r.data.e))); const t = `${r.createdAt}|${r.id}`; (all[p.k] ||= []).push(r.id); if (!state[p.k] || t > state[p.k].t) state[p.k] = { v: p.v, t, id: r.id } } catch {}
  }
  return { state, all }
}
const val = (s, k) => s.state[k]?.v ?? undefined
async function put(k, v) {
  const e = await encB(K.key, enc.encode(JSON.stringify({ k, v, ts: Date.now(), d: 'coach' })))
  if (e.length > 15200) throw new Error(`value for ${k} too large (${e.length})`)
  return (await req(`${API}/ops`, { method: 'POST', body: JSON.stringify({ o: K.owner, e }) })).record.id
}
async function putBytes(bytes) {
  const ids = []
  for (let i = 0; i < bytes.length; i += 10800) { const e = await encB(K.key, bytes.subarray(i, i + 10800)); ids.push((await req(`${API}/blobs`, { method: 'POST', body: JSON.stringify({ o: K.owner, e }) })).record.id) }
  return ids
}
async function getBytes(ids) { const parts = []; for (const id of ids) { const j = await req(`${API}/blobs/${id}`); parts.push(Buffer.from(await decB(K.key, j.record.data.e))) } return Buffer.concat(parts) }
const readJson = (s) => JSON.parse(s.startsWith('@') ? fs.readFileSync(s.slice(1), 'utf8') : s)
const out = (x) => console.log(JSON.stringify(x, null, 2))

async function webpush(subs, payload) {
  const _wpm = await import('web-push'); const wp = _wpm.default || _wpm
  const v = JSON.parse(fs.readFileSync(path.join(HOME, 'vapid.json')))
  wp.setVapidDetails(v.subject, v.publicKey, v.privateKey)
  const res = []
  for (const [k, s] of subs) { try { await wp.sendNotification(s.sub, JSON.stringify(payload), { TTL: 3600 }); res.push({ k, ok: true }) } catch (e) { res.push({ k, ok: false, status: e.statusCode }); if (e.statusCode === 404 || e.statusCode === 410) await put(k, null) } }
  return res
}

const L = await import(new URL('../app/src/lib/logic.ts', import.meta.url).href)
const DRIVE_FILE = new URL('../DRIVE.json', import.meta.url)
const drive = () => JSON.parse(fs.readFileSync(DRIVE_FILE, 'utf8'))
const saveDrive = (d) => fs.writeFileSync(DRIVE_FILE, JSON.stringify(d, null, 2) + '\n')
const prettySid = (sid) => { const c = canon(sid); return `FIT-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}` }
const SUBS = { body: 'bodyProgress', food: 'food', scan: 'bodyScans', gym: 'gymCheckins', profile: 'profile' }
const SUB_NAMES = { bodyProgress: 'Body Progress', food: 'Food', bodyScans: 'Body Scans', gymCheckins: 'Gym Check-ins', profile: 'Profile' }
/** Where a blob belongs in Drive: Fitness Coach/<SyncID>/<Sub>[/<date> for body photos]. folderId null = create it first. */
function driveTarget(m) {
  const u = drive().users?.[prettySid(SID)]; const sub = SUBS[m.kind] || 'food'
  const dated = m.kind === 'body' ? (m.date || today()) : null
  return { path: `Fitness Coach/${prettySid(SID)}/${SUB_NAMES[sub]}${dated ? '/' + dated : ''}`, sub, dated, folderId: dated ? (u?.dated?.[`${sub}_${dated}`] ?? null) : (u?.[sub] ?? null), parentId: dated ? (u?.[sub] ?? null) : (u?.folder ?? null) }
}
const dayKeys = (S) => Object.keys(S.state).filter((k) => k.startsWith('day:') && S.state[k].v).sort()
const startDate = (S, p) => [p?.startDate, ...Object.keys(S.state).filter((k) => (k.startsWith('day:') || k.startsWith('body:')) && S.state[k].v).map((k) => k.split(':')[1])].filter(Boolean).sort()[0] || today()
function streaksOf(S, t = today()) {
  const p = val(S, 'profile'); const base = p?.targets?.kcal ?? L.autoTargets(p || {}).kcal
  return L.allStreaks({ today: t, start: startDate(S, p), day: (d) => val(S, `day:${d}`), body: (d) => val(S, `body:${d}`), kcalTarget: (d) => val(S, `plan:${d}`)?.targets?.kcal ?? base })
}
const locDays = (S) => Object.keys(S.state).filter((k) => k.startsWith('loc:') && S.state[k].v).map((k) => S.state[k].v)
const patternsOf = (S) => L.computePatterns(locDays(S), val(S, 'profile') || {}, today())
const brief = (st) => ({ gym: { days: st.gym.days, sessions: st.gym.sessions, pending: st.gym.pending, alive: st.gym.alive, atRisk: st.gym.atRisk, daysLeft: st.gym.daysLeft, best: st.gym.best, last: st.gym.last, doneToday: st.gym.doneToday }, snap: { days: st.snap.days, pending: st.snap.pending, alive: st.snap.alive, atRisk: st.snap.atRisk, doneToday: st.snap.doneToday, best: st.snap.best }, food: { weeks: st.food.weeks, best: st.food.best, atRisk: st.food.atRisk, current: st.food.current } })
function findItem(S, id) {
  if (id.startsWith('snap:')) { const d = id.slice(5); const b = val(S, `body:${d}`); return b ? { type: 'snap', key: `body:${d}`, date: d, v: b } : null }
  for (const k of dayKeys(S)) { const v = S.state[k].v
    const m = (v.meals || []).find((x) => x.id === id); if (m) return { type: 'meal', key: k, date: k.slice(4), v, item: m }
    const g = (v.gym || []).find((x) => x.id === id); if (g) return { type: 'gym', key: k, date: k.slice(4), v, item: g } }
  return null
}
function unverifiedOf(S, days = 21) {
  const from = L.addDays(today(), -days); const items = []
  for (const k of dayKeys(S)) { const d = k.slice(4); if (d < from) continue; const v = S.state[k].v
    for (const m of v.meals || []) if (L.mealV(m) === 'pending') items.push({ id: m.id, type: 'meal', date: d, title: m.title, text: m.text, photo: m.photo, userEntered: !!m.userEntered, kcal: m.kcal, protein: m.protein, source: m.source, place: m.place, time: m.time })
    for (const g of v.gym || []) if (L.reviewV(g) === 'pending') items.push({ id: g.id, type: 'gym', date: d, at: g.at, photo: g.photo, endedAt: g.endedAt, minutes: g.minutes }) }
  for (const k of Object.keys(S.state).filter((k) => k.startsWith('body:') && S.state[k].v).sort()) { const b = S.state[k].v; if (b.date < from) continue
    if (b.photos?.length && L.reviewV(b) === 'pending') items.push({ id: `snap:${b.date}`, type: 'snap', date: b.date, photos: b.photos, weightKg: b.weightKg, waistCm: b.waistCm }) }
  return items.sort((a, b) => a.date.localeCompare(b.date))
}
async function listAll(col) { const recs = []; let cursor = null; do { const j = await req(`${API}/${col}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); recs.push(...j.records); cursor = j.nextCursor } while (cursor); return recs }
async function decryptDeletion(e) {
  const kp = JSON.parse(fs.readFileSync(path.join(HOME, 'deletion-key.json'))).privateKey
  const k = await crypto.subtle.importKey('jwk', kp, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt'])
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, k, Buffer.from(e, 'base64'))))
}

const cmd = args.shift()
const NO_LOAD = ['new-id', 'pending-deletions', 'deletion-done', 'drive-folders', 'drive-set', undefined]
const S = !NO_LOAD.includes(cmd) ? await load() : null
switch (cmd) {
  case 'new-id': { const A = '23456789ABCDEFGHJKMNPQRSTVWXYZ'; const r = crypto.getRandomValues(new Uint8Array(12)); const c = Array.from(r, (b) => A[b % A.length]).join(''); console.log(`FIT-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`); break }
  case 'keys': out(Object.keys(S.state).filter((k) => S.state[k].v != null).sort()); break
  case 'dump': { const o = {}; for (const k of Object.keys(S.state).sort()) if (S.state[k].v != null) o[k] = S.state[k].v; out(o); break }
  case 'get': out(val(S, args[0]) ?? null); break
  case 'put': out({ id: await put(args[0], readJson(args[1])) }); break
  case 'del': out({ id: await put(args[0], null) }); break
  case 'pending': {
    const meals = []; const blobs = []
    for (const k of Object.keys(S.state)) {
      const v = S.state[k].v; if (!v) continue
      if (k.startsWith('day:')) for (const m of v.meals || []) if (m.status === 'pending') meals.push({ date: k.slice(4), ...m })
      if (k.startsWith('blob:') && v.drive?.status !== 'done') blobs.push({ id: v.id, kind: v.kind, date: v.date, pose: v.pose, bytes: v.bytes, createdAt: v.createdAt, target: driveTarget(v) })
    }
    if (val(S, 'account:deleted')) { out({ deleted: true, note: 'Account deletion requested: run pending-deletions instead' }); break }
    out({ meals, blobs, unverified: unverifiedOf(S).length, now: new Date().toISOString() }); break
  }
  case 'export-blob': { const m = val(S, `blob:${args[0]}`); if (!m) throw new Error('no such blob'); const b = await getBytes(bool('thumb') ? m.thumb : m.chunks); fs.writeFileSync(args[1], b); out({ file: args[1], bytes: b.length, kind: m.kind, date: m.date, pose: m.pose }); break }
  case 'import-image': {
    const file = args[0]; const kind = flag('kind', 'body'); const date = flag('date', today()); const pose = flag('pose'); const attach = !bool('no-attach'); const driveId = flag('drive-id'); const driveLink = flag('drive-link')
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-'))
    execFileSync('python3', ['-c', `import sys\nfrom PIL import Image, ImageOps\nim=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB')\nf=im.copy();f.thumbnail((int(sys.argv[4]),int(sys.argv[4])));f.save(sys.argv[2],'JPEG',quality=80)\nt=im.copy();t.thumbnail((360,360));t.save(sys.argv[3],'JPEG',quality=72)\nprint(f.size[0],f.size[1])`, file, `${tmp}/f.jpg`, `${tmp}/t.jpg`, kind === 'body' ? '1280' : '1080'])
    const full = fs.readFileSync(`${tmp}/f.jpg`); const th = fs.readFileSync(`${tmp}/t.jpg`)
    const dims = execFileSync('python3', ['-c', 'import sys;from PIL import Image;print(*Image.open(sys.argv[1]).size)', `${tmp}/f.jpg`]).toString().trim().split(' ').map(Number)
    const id = uid()
    const meta = { id, kind, mime: 'image/jpeg', w: dims[0], h: dims[1], bytes: full.length, thumb: await putBytes(th), chunks: await putBytes(full), date, pose, drive: driveId ? { status: 'done', fileId: driveId, link: driveLink } : { status: 'pending' }, createdAt: new Date().toISOString(), name: path.basename(file) }
    await put(`blob:${id}`, meta)
    if (attach && kind === 'body') { const b = val(S, `body:${date}`) || { date, photos: [] }; b.photos = [...(b.photos || []), id]; await put(`body:${date}`, b); S.state[`body:${date}`] = { v: b } }
    out({ id, chunks: meta.chunks.length, bytes: full.length }); break
  }
  case 'mark-drive': { const m = val(S, `blob:${args[0]}`); if (!m) throw new Error('no such blob'); m.drive = { status: 'done', fileId: args[1], link: args[2] }; out({ id: await put(`blob:${args[0]}`, m) }); break }
  case 'meal-update': {
    const [date, mealId, json] = args; const d = val(S, `day:${date}`); if (!d) throw new Error('no day'); const patch = readJson(json)
    d.meals = d.meals.map((m) => m.id === mealId ? { ...m, ...patch, status: patch.status || 'analysed', verified: patch.verified ?? true, rejected: patch.verified === false ? true : undefined, verifiedAt: new Date().toISOString() } : m)
    out({ id: await put(`day:${date}`, d) }); break
  }
  case 'note': { const kind = flag('kind', 'tip'); const n = val(S, 'coach:notes') || []; n.push({ id: uid(), date: today(), title: args[0], body: args[1], kind }); out({ id: await put('coach:notes', n.slice(-30)) }); break }
  case 'plan': { const p = readJson(args[1]); p.date = args[0]; p.by = 'coach'; p.updatedAt = new Date().toISOString(); out({ id: await put(`plan:${args[0]}`, p) }); break }
  case 'profile-patch': { const p = { ...(val(S, 'profile') || {}), ...readJson(args[0]) }; out({ id: await put('profile', p) }); break }
  case 'summary': {
    const date = flag('date', today()); const p = val(S, 'profile'); const day = val(S, `day:${date}`) || { meals: [], workouts: [] }
    const sum = (day.meals || []).reduce((a, m) => ({ kcal: a.kcal + (m.kcal || 0), protein: a.protein + (m.protein || 0) }), { kcal: 0, protein: 0 })
    const loc = val(S, `loc:${date}`) || null; const pats = val(S, 'patterns') || patternsOf(S)
    out({ date, profile: p, day, eaten: sum, plan: val(S, `plan:${date}`) || null, pantry: val(S, 'pantry') || null, body: val(S, `body:${date}`) || null, scans: val(S, 'scans') || [], expenses: val(S, `exp:${date.slice(0, 7)}`) || [],
      location: { now: L.currentLoc(loc)?.state ?? null, events: loc?.events ?? [] }, patterns: { ready: pats.ready, observedDays: pats.observedDays, needed: pats.needed, today: pats.ready ? pats.weekdays[L.dow(date)] : null },
      streaks: brief(streaksOf(S, date)), unverified: unverifiedOf(S).map((x) => ({ id: x.id, type: x.type, date: x.date })), reminders: L.reminderPlan(p?.reminders || { photo: '08:00', workout: '15:30', meals: [] }, val(S, 'patterns'), date), deleted: !!val(S, 'account:deleted') }); break
  }
  case 'push': { const subs = Object.keys(S.state).filter((k) => k.startsWith('push:') && S.state[k].v).map((k) => [k, S.state[k].v]); out(await webpush(subs, { title: args[0], body: args[1], url: flag('url', '#/today'), icon: flag('icon', 'icons/n-today.png') })); break }
  case 'remind': {
    const dry = bool('dry'); const p = val(S, 'profile'); if (!p?.reminders?.enabled) { out({ skipped: 'reminders off' }); break }
    if (val(S, 'account:deleted')) { out({ skipped: 'account deleted' }); break }
    const d = today(), t = nowHM(); const sf = path.join(HOME, `sent-${K.owner}.json`); const sent = fs.existsSync(sf) ? JSON.parse(fs.readFileSync(sf)) : {}
    const day = val(S, `day:${d}`) || { meals: [], workouts: [] }; const body = val(S, `body:${d}`)
    const plan = L.reminderPlan(p.reminders, val(S, 'patterns'), d); const st = streaksOf(S, d)
    const here = L.currentLoc(val(S, `loc:${d}`))?.state ?? day.location
    const trained = !!((day.workouts || []).length || (day.gym || []).length)
    const gymOk = plan.source === 'fixed' || here === 'home' // learned routine: only nudge the gym while home (gym is 5 min away)
    const win = (at) => { const [h, m] = at.split(':').map(Number); const [H2, M2] = t.split(':').map(Number); const diff = H2 * 60 + M2 - (h * 60 + m); return diff >= 0 && diff < 90 }
    const gymRisk = st.gym.atRisk && !trained, snapRisk = st.snap.atRisk && !body?.photos?.length
    const jobs = [['photo', plan.photo, !body?.photos?.length, 'Daily snap 📸', st.snap.days ? `Keep your ${st.snap.days}-day snap streak going. 10 seconds, same spot, same light.` : 'Snap today’s progress photo. 10 seconds, same spot, same light.', '#/progress?photo=1', 'icons/n-photo-checkin.png'],
      ['workout', plan.workout, !trained && gymOk, gymRisk ? 'Gym streak at risk 🔥' : 'Time to train 💪', gymRisk ? `Train today or your ${st.gym.days}-day gym streak resets.` : plan.source === 'patterns' ? 'You’re usually free now. Tap Start training and snap your check-in.' : 'Your session is ready. Even 20 minutes counts.', '#/today?train=1', 'icons/n-workout.png'],
      ['streak', plan.streakCheck, gymRisk || snapRisk, 'Streak at risk 🔥', gymRisk ? `Your ${st.gym.days}-day gym streak ends tonight. A quick session still counts.` : `Your ${st.snap.days}-day snap streak ends at midnight. One photo saves it.`, gymRisk ? '#/today?train=1' : '#/progress?photo=1', 'icons/n-workout.png'],
      ...(p.reminders.meals || []).map((m, i) => [`meal${i}`, m, true, 'Log your meals 🍽️', 'Just snap what you ate. I’ll count it.', '#/food?add=1', 'icons/n-food.png'])]
    const subs = Object.keys(S.state).filter((k) => k.startsWith('push:') && S.state[k].v).map((k) => [k, S.state[k].v])
    const res = []
    for (const [k, at, need, title, body2, url, icon] of jobs) {
      if (!need || !win(at) || sent[k] === d) continue
      res.push({ k, at, title, ...(dry ? { dry: true, body: body2 } : { result: await webpush(subs, { title, body: body2, url, icon, tag: k }) }) })
      if (!dry) sent[k] = d
    }
    if (!dry) fs.writeFileSync(sf, JSON.stringify(sent))
    out({ now: t, date: d, devices: subs.length, plan, here: here ?? null, streaks: brief(st), sent: res }); break
  }
  case 'compact': {
    const dry = bool('dry'); let n = 0
    for (const [k, ids] of Object.entries(S.all)) for (const id of ids) if (id !== S.state[k].id || S.state[k].v == null) { n++; if (!dry) await req(`${API}/ops/${id}`, { method: 'DELETE' }) }
    out({ deleted: n, dry }); break
  }
  case 'purge': {
    if (!bool('yes')) { out({ error: 'Deletes ALL data for this Sync ID. Re-run with --yes' }); break }
    let n = 0
    for (const col of ['ops', 'blobs']) { let cursor = null; const ids = []
      do { const j = await req(`${API}/${col}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); for (const r of j.records) if (r.data?.o === K.owner) ids.push(r.id); cursor = j.nextCursor } while (cursor)
      for (const id of ids) { await req(`${API}/${col}/${id}`, { method: 'DELETE' }); n++ } }
    out({ deleted: n }); break
  }
  case 'gc-blobs': {
    // delete blob chunks no longer referenced by any blob:* meta of this owner
    const live = new Set(); for (const k of Object.keys(S.state)) if (k.startsWith('blob:') && S.state[k].v) { for (const id of [...S.state[k].v.chunks, ...(S.state[k].v.thumb || [])]) live.add(id) }
    let cursor = null; const dead = []
    do { const j = await req(`${API}/blobs?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); for (const r of j.records) if (r.data?.o === K.owner && !live.has(r.id)) dead.push(r.id); cursor = j.nextCursor } while (cursor)
    if (!bool('dry')) for (const id of dead) await req(`${API}/blobs/${id}`, { method: 'DELETE' })
    out({ orphanChunks: dead.length }); break
  }
  case 'unverified': { const items = unverifiedOf(S, +flag('days', 21)); out({ count: items.length, items }); break }
  case 'verify': {
    const [id, json] = args; const patch = json ? readJson(json) : {}; const f = findItem(S, id); if (!f) throw new Error(`no meal, gym check-in or snap with id ${id}`)
    const ok = patch.verified !== false; const now = new Date().toISOString()
    const { verified: _v, reason, ...rest } = patch
    const stamp = { verified: ok, rejected: ok ? undefined : true, reviewNote: reason ?? patch.reviewNote, verifiedAt: now }
    if (f.type === 'snap') { await put(f.key, { ...f.v, ...rest, ...stamp }); out({ ok: true, type: 'snap', date: f.date, verified: ok }); break }
    const v = f.v
    if (f.type === 'meal') v.meals = v.meals.map((m) => m.id === id ? { ...m, ...rest, ...stamp, status: ok ? 'analysed' : m.status === 'pending' ? 'analysed' : m.status } : m)
    else v.gym = v.gym.map((g) => g.id === id ? { ...g, ...rest, ...stamp } : g)
    await put(f.key, v); out({ ok: true, type: f.type, date: f.date, id, verified: ok }); break
  }
  case 'location-log': {
    const n = +(args[0] || 7); const res = []
    for (let i = n - 1; i >= 0; i--) { const d = L.addDays(today(), -i); const ld = val(S, `loc:${d}`); if (!ld) continue
      const ev = [...ld.events].sort((a, b) => a.at.localeCompare(b.at))
      res.push({ date: d, weekday: L.dow(d), observed: L.observed(ld), events: ev.map((e, k) => ({ state: e.state, at: e.at, local: L.hm(L.minOfDay(e.at)), auto: !!e.auto, minutes: k + 1 < ev.length ? Math.round((new Date(ev[k + 1].at) - new Date(e.at)) / 60000) : null })) }) }
    out({ days: res, learning: { observedDays: locDays(S).filter((d) => L.observed(d) && d.date !== today()).length, needed: L.PATTERN_DAYS } }); break
  }
  case 'patterns': { const pt = patternsOf(S); if (bool('save')) await put('patterns', pt); out({ stored: val(S, 'patterns')?.updatedAt ?? null, ...pt }); break }
  case 'streaks': { const st = streaksOf(S); const from = L.addDays(today(), -34); const cut = (c) => Object.fromEntries(Object.entries(c).filter(([d]) => d >= from)); out({ ...brief(st), food: { ...brief(st).food, history: st.food.history }, gymCalendar: cut(st.gym.cal), snapCalendar: cut(st.snap.cal) }); break }
  case 'drive-folders': {
    const d = drive(); const sid = prettySid(SID); const u = d.users?.[sid]
    out(u ? { sid, root: d.root.id, ...u } : { sid, root: d.root.id, missing: true, create: { folder: `${sid} under root ${d.root.id}`, subfolders: Object.values(SUB_NAMES) }, then: `drive-set --sid ${sid} '{"folder":"…","bodyProgress":"…","food":"…","bodyScans":"…","gymCheckins":"…","profile":"…"}'` }); break
  }
  case 'drive-set': {
    const d = drive(); const sid = prettySid(SID); const patch = readJson(args[0]); d.users ||= {}
    const cur = d.users[sid] || { dated: {} }; d.users[sid] = { ...cur, ...patch, dated: { ...(cur.dated || {}), ...(patch.dated || {}) } }
    saveDrive(d); out({ sid, ...d.users[sid] }); break
  }
  case 'pending-deletions': {
    const purge = bool('purge'); const recs = (await listAll('ops')).filter((r) => r.data?.o === 'fc-deletions'); const res = []
    for (const r of recs) {
      let req0; try { req0 = await decryptDeletion(r.data.e) } catch { res.push({ recordId: r.id, error: 'cannot decrypt (not ours); safe to drop with deletion-done' }); continue }
      const sid = prettySid(req0.sid); const owner = (await keys(sid)).owner; const u = drive().users?.[sid]
      const item = { recordId: r.id, sid, requestedAt: req0.at, owner, driveFolder: u?.folder ?? null }
      if (purge) { let n = 0
        for (const col of ['ops', 'blobs']) for (const x of await listAll(col)) if (x.data?.o === owner) { await req(`${API}/${col}/${x.id}`, { method: 'DELETE' }); n++ }
        item.purgedRecords = n
        for (const f of fs.readdirSync(HOME)) if (f === `sent-${owner}.json`) fs.unlinkSync(path.join(HOME, f)) }
      res.push(item)
    }
    out({ count: res.length, requests: res, next: res.length ? 'purge with --purge, delete each driveFolder via the Drive connector, then deletion-done <recordId>' : null }); break
  }
  case 'deletion-done': {
    const id = args[0]; const recs = (await listAll('ops')).filter((r) => r.id === id && r.data?.o === 'fc-deletions'); if (!recs.length) throw new Error('no such deletion request')
    let sid = null; try { sid = prettySid((await decryptDeletion(recs[0].data.e)).sid) } catch {}
    await req(`${API}/ops/${id}`, { method: 'DELETE' })
    if (sid) { const d = drive(); if (d.users?.[sid]) { delete d.users[sid]; saveDrive(d) } }
    out({ done: id, sid }); break
  }
  default:
    console.log(`Usage: node coach.mjs <cmd> [--sid FIT-…]\n  keys | dump | get <key> | put <key> <json|@file> | del <key>\n  pending | export-blob <id> <out.jpg> [--thumb] | import-image <file> --kind body|food|scan --date YYYY-MM-DD [--pose front] [--drive-id ID --drive-link URL]\n  mark-drive <blobId> <driveFileId> <link> | meal-update <date> <mealId> <json>\n  note <title> <body> [--kind tip|plan|win|warn] | plan <date> <json|@file> | profile-patch <json>\n  summary [--date] | push <title> <body> [--url #/x] | remind [--dry] | compact [--dry] | gc-blobs [--dry] | purge --yes | new-id\n  unverified [--days 21] | verify <mealId|gymId|snap:DATE> [json] | location-log [days] | patterns [--save] | streaks\n  drive-folders | drive-set <json> | pending-deletions [--purge] | deletion-done <recordId>`)
}
