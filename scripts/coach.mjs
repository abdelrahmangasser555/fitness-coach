#!/usr/bin/env node
// Coach CLI: read/write a user's Fitness Coach data in here.now Site Data (owner API) from the box.
// Same encryption + event-sourced KV format as the app (see ../COACH_API.md).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'
import { webcrypto as crypto, createHash } from 'node:crypto'
const HOME = path.join(os.homedir(), '.fitness-coach')
const cfg = fs.existsSync(path.join(HOME, 'config.json')) ? JSON.parse(fs.readFileSync(path.join(HOME, 'config.json'))) : {}
const args = process.argv.slice(2)
const flag = (n, d) => { const i = args.indexOf('--' + n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v }
const bool = (n) => { const i = args.indexOf('--' + n); if (i < 0) return false; args.splice(i, 1); return true }
const SID_ARG = args.includes('--sid') || !!process.env.FC_SID
let SID = flag('sid', process.env.FC_SID || cfg.sid)
const USER = flag('user') // owner-hash prefix printed by `tick` (so Sync IDs never appear in routine logs)
const SIDS = flag('sids') // comma list overriding the user list for tick (testing with throwaway IDs)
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
let RECS = null // every ops record, newest first; fetched once per run and shared by all users / spaces
async function allOps() { if (!RECS) RECS = await listAll('ops'); return RECS }
async function load() {
  if (!SID) throw new Error('No Sync ID: pass --sid FIT-XXXX-XXXX-XXXX or set ~/.fitness-coach/config.json {"sid": ...}')
  K = await keys(SID)
  const recs = await allOps()
  const state = {}; const all = {}
  for (const r of [...recs].reverse()) {
    if (r.data?.o !== K.owner) continue
    try { const p = JSON.parse(dec.decode(await decB(K.key, r.data.e))); const t = `${r.createdAt}|${r.id}`; (all[p.k] ||= []).push(r.id); if (!state[p.k] || t > state[p.k].t) state[p.k] = { v: p.v, t, id: r.id, d: p.d } } catch {}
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
const SUBS = { body: 'bodyProgress', food: 'food', scan: 'bodyScans', gym: 'gymCheckins', profile: 'profile', chat: 'chatMedia', memory: 'memories' }
const SUB_NAMES = { bodyProgress: 'Body Progress', food: 'Food', bodyScans: 'Body Scans', gymCheckins: 'Gym Check-ins', profile: 'Profile', chatMedia: 'Chat media', memories: 'Memories' }
/** Where a blob belongs in Drive: Fitness Coach/<SyncID>/<Sub>[/<date> for body photos]. folderId null = create it first. */
function driveTarget(m) {
  const u = drive().users?.[prettySid(SID)]; const sub = SUBS[m.kind] || 'food'
  const dated = m.kind === 'body' ? (m.date || today()) : null
  return { path: `Fitness Coach/${u?.folderName || prettySid(SID)}/${SUB_NAMES[sub]}${dated ? '/' + dated : ''}`, sub, dated, folderId: dated ? (u?.dated?.[`${sub}_${dated}`] ?? null) : (u?.[sub] ?? null), parentId: dated ? (u?.[sub] ?? null) : (u?.folder ?? null) }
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
  if (id.startsWith('session:')) { const x = val(S, id); return x ? { type: 'session', key: id, date: x.date, v: x } : null }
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
    for (const g of v.gym || []) if (!g.session && L.reviewV(g) === 'pending') items.push({ id: g.id, type: 'gym', date: d, at: g.at, photo: g.photo, endedAt: g.endedAt, minutes: g.minutes }) }
  for (const k of Object.keys(S.state).filter((k) => k.startsWith('body:') && S.state[k].v).sort()) { const b = S.state[k].v; if (b.date < from) continue
    if (b.photos?.length && L.reviewV(b) === 'pending') items.push({ id: `snap:${b.date}`, type: 'snap', date: b.date, photos: b.photos, weightKg: b.weightKg, waistCm: b.waistCm }) }
  for (const x of sessionsOf(S, days)) if (x.endedAt && T.sessionV(x) === 'pending') items.push({ id: `session:${x.id}`, type: 'session', date: x.date, place: x.place, title: x.title, minutes: x.minutes, photos: x.proof?.photos ?? [], text: x.proof?.text || null, ...T.sessionStats(x) })
  return items.sort((a, b) => a.date.localeCompare(b.date))
}
async function listAll(col) { const recs = []; let cursor = null; do { const j = await req(`${API}/${col}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); recs.push(...j.records); cursor = j.nextCursor } while (cursor); return recs }
async function decryptDeletion(e) {
  const kp = JSON.parse(fs.readFileSync(path.join(HOME, 'deletion-key.json'))).privateKey
  const k = await crypto.subtle.importKey('jwk', kp, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt'])
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, k, Buffer.from(e, 'base64'))))
}

// ---------------- users (tick / --user) ----------------
const USERS_FILE = path.join(HOME, 'users.json') // accounts that introduced themselves (fc-hello); box-only, never committed
const usersDb = () => (fs.existsSync(USERS_FILE) ? JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')) : { users: {}, ignore: [] })
const saveUsers = (d) => fs.writeFileSync(USERS_FILE, JSON.stringify(d, null, 2), { mode: 0o600 })
function userList() {
  if (SIDS) return SIDS.split(',').map((x) => x.trim()).filter(Boolean).map(prettySid)
  const u = new Set(); if (cfg.sid) u.add(prettySid(cfg.sid)); for (const x of cfg.users || []) u.add(prettySid(x))
  try { for (const x of Object.keys(drive().users || {})) u.add(prettySid(x)) } catch { /* no DRIVE.json */ }
  const db = usersDb(); for (const x of Object.keys(db.users || {})) u.add(prettySid(x))
  for (const x of db.ignore || []) u.delete(prettySid(x))
  return [...u]
}
/** Read fc-hello records (RSA, coach key): add each Sync ID to users.json, then delete the record. */
async function scanHellos() {
  const recs = (await allOps()).filter((r) => r.data?.o === 'fc-hello'); if (!recs.length) return []
  const db = usersDb(); db.users ||= {}; const added = []
  for (const r of recs) { try { const h = await decryptDeletion(r.data.e); const sid = prettySid(h.sid); if (!db.users[sid] && !(db.ignore || []).includes(sid)) { db.users[sid] = { at: h.at, record: r.id }; added.push((await keys(sid)).owner.slice(0, 8)) } } catch { /* not ours */ }
    await req(`${API}/ops/${r.id}`, { method: 'DELETE' }).catch(() => {}) }
  saveUsers(db); RECS = RECS.filter((r) => r.data?.o !== 'fc-hello'); return added
}
async function resolveUser(prefix) { for (const sid of userList()) if ((await keys(sid)).owner.startsWith(prefix)) return sid; throw new Error(`no known user ${prefix}`) }

// ---------------- together (couples / family) ----------------
const ALPHA = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
const canonCode = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))
async function shareCodeOf(sid) { const h = await sha('fc-share:' + canon(sid)); const c = Array.from(h.slice(0, 10), (b) => ALPHA[b % ALPHA.length]).join(''); return `FC-${c.slice(0, 5)}-${c.slice(5)}` }
async function spaceKeys(label, secret) {
  const s = canonCode(secret); const owner = Buffer.from((await sha(`fc-${label}:${s}`)).slice(0, 16)).toString('hex')
  const base = await crypto.subtle.importKey('raw', enc.encode(s), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode(`fc-${label}-v1`), iterations: 60000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { owner, key }
}
const coupleSecret = (a, b) => 'COUPLE' + [canonCode(a), canonCode(b)].sort().join('')
async function readSpace(sk) {
  const entries = {}; const ids = {}
  for (const r of [...await allOps()].reverse()) { if (r.data?.o !== sk.owner) continue
    try { const p = JSON.parse(dec.decode(await decB(sk.key, r.data.e))); const t = `${r.createdAt}|${r.id}`; (ids[p.k] ||= []).push(r.id); if (!entries[p.k] || t > entries[p.k].t) entries[p.k] = { v: p.v, t } } catch { /* not ours */ } }
  return { entries, ids }
}
const img = (x) => (x ? (String(x).startsWith('data:') ? 'image' : x) : undefined)
const slimShare = (x) => x && { name: x.name, sex: x.sex, coachName: x.coachName, at: x.at, date: x.date, shares: x.shares, streaks: x.streaks, gym: x.gym, food: x.food, weight: x.weight, location: x.location, avatar: img(x.avatar), snaps: x.snaps ? { last: x.snaps.last, count: x.snaps.count, thumb: img(x.snaps.thumb) } : undefined }
/** Couple / family view. Codes are semi-private and never printed: only names and what each person chose to share. */
async function togetherOf(S) {
  const p = val(S, 'profile') || {}; const code = await shareCodeOf(SID)
  const inbox = await readSpace(await spaceKeys('inbox', code))
  const requests = Object.entries(inbox.entries).filter(([k, e]) => k.startsWith('req:') && e.v && e.v.from !== p.couple?.code).map(([, e]) => ({ name: e.v.name, sex: e.v.sex ?? null, at: e.v.at }))
  let couple = null
  if (p.couple?.code) {
    const c = await readSpace(await spaceKeys('circle', coupleSecret(code, p.couple.code))); const e = c.entries[`share:${p.couple.code}`]
    const card = (await readSpace(await spaceKeys('card', p.couple.code))).entries.card?.v
    couple = { status: e && e.v === null ? 'left' : p.couple.status === 'active' || e?.v ? 'active' : 'pending', name: e?.v?.name ?? p.couple.name ?? card?.name ?? null, sex: p.couple.sex ?? card?.sex ?? null, since: p.couple.since, iShare: !!c.entries[`share:${code}`]?.v, partner: slimShare(e?.v) ?? null }
  }
  let family = null
  if (p.family?.code) {
    const c = await readSpace(await spaceKeys('circle', p.family.code))
    family = { name: c.entries.meta?.v?.name ?? p.family.name ?? 'Family', owner: !!p.family.owner, iShare: !!c.entries[`share:${code}`]?.v, members: Object.entries(c.entries).filter(([k, e]) => k.startsWith('share:') && e.v && k !== `share:${code}`).map(([, e]) => slimShare(e.v)) }
  }
  // groups: open-ended teams ranked on verified weekly points (meta / image / role:<code> / share:<code> in a "group" space)
  const groups = []
  for (const g of p.groups || []) {
    const c = await readSpace(await spaceKeys('group', g.code)); const meta = c.entries.meta?.v || {}
    const role = (k) => c.entries[`role:${canonCode(k)}`]?.v || {}
    const members = Object.entries(c.entries).filter(([k, e]) => k.startsWith('share:') && e.v && !role(e.v.code).kicked).map(([, e]) => ({ me: e.v.code === code, admin: canonCode(meta.by || '') === canonCode(e.v.code) || !!role(e.v.code).admin, competing: role(e.v.code).plays !== false, ...slimShare(e.v) }))
    const ranked = members.filter((m) => m.competing).sort((a, b) => (b.streaks?.week?.score ?? -1) - (a.streaks?.week?.score ?? -1) || (b.streaks?.gym?.days ?? -1) - (a.streaks?.gym?.days ?? -1))
    const mine = role(code)
    groups.push({ name: meta.name ?? g.name ?? 'Group', desc: meta.desc || null, tier: meta.tier || 'C', creator: canonCode(meta.by || '') === canonCode(code), admin: canonCode(meta.by || '') === canonCode(code) || !!mine.admin, competing: mine.plays !== false, removed: !!mine.kicked,
      myRank: ranked.findIndex((m) => m.me) + 1 || null, size: members.length, leaderboard: ranked.map((m, i) => ({ rank: i + 1, name: m.me ? 'You' : m.name, weekScore: m.streaks?.week?.score ?? null, gymDays: m.streaks?.gym?.days ?? null, trainingNow: !!m.gym?.active })), members: members.filter((m) => !m.me) })
  }
  return { sex: p.sex ?? null, canLink: !!p.sex, requests, couple, family, groups }
}
const togetherBrief = (t) => ({ canLink: t.canLink, requests: t.requests.length,
  couple: t.couple && { status: t.couple.status, name: t.couple.name, gymDays: t.couple.partner?.streaks?.gym.days, trainingNow: t.couple.partner?.gym?.active, kcal: t.couple.partner?.food?.kcal, kcalTarget: t.couple.partner?.food?.target, location: t.couple.partner?.location?.now, updated: t.couple.partner?.at },
  family: t.family && { name: t.family.name, members: t.family.members.map((m) => ({ name: m.name, gymDays: m.streaks?.gym.days, weekScore: m.streaks?.week?.score, kcal: m.food?.kcal, trainingNow: m.gym?.active })) },
  groups: (t.groups || []).map((g) => ({ name: g.name, tier: g.tier, admin: g.admin, competing: g.competing, myRank: g.myRank, size: g.size, top: g.leaderboard.slice(0, 3) })) })
/** Delete a user's card, inbox, their share in each circle and requests they sent. Call before deleting their own records. */
async function purgeSpaces(sid, p) {
  const code = await shareCodeOf(sid); let n = 0; const del = async (id) => { await req(`${API}/ops/${id}`, { method: 'DELETE' }); n++ }
  for (const label of ['card', 'inbox']) { const sk = await spaceKeys(label, code); for (const r of await allOps()) if (r.data?.o === sk.owner) await del(r.id) }
  const circles = []; if (p?.couple?.code) circles.push(coupleSecret(code, p.couple.code)); if (p?.family?.code) circles.push(p.family.code)
  for (const sec of circles) { const sp = await readSpace(await spaceKeys('circle', sec)); for (const id of sp.ids[`share:${code}`] || []) await del(id) }
  for (const g of p?.groups || []) { const sp = await readSpace(await spaceKeys('group', g.code)); for (const id of [...(sp.ids[`share:${code}`] || []), ...(sp.ids[`role:${canonCode(code)}`] || [])]) await del(id) }
  if (p?.couple?.code) { const sp = await readSpace(await spaceKeys('inbox', p.couple.code)); for (const id of sp.ids[`req:${code}`] || []) await del(id) }
  return n
}

// ---------------- training sessions ----------------
// ---------------- partner / family messages (dm spaces) and memories ----------------
const dmSecret = (a, b) => 'DM' + [canonCode(a), canonCode(b)].sort().join('')
/** The current user's share code, their partner/family codes, and the spaces holding their chats and memories. */
async function peerSpaces(S) {
  const p = val(S, 'profile') || {}; const me = await shareCodeOf(SID); const peers = new Map()
  if (p.couple?.code && p.couple.status !== 'left') peers.set(canonCode(p.couple.code), { code: p.couple.code, rel: 'partner', name: p.couple.name })
  let fam = null
  if (p.family?.code) { const fk = await spaceKeys('circle', p.family.code); fam = { sk: fk, sp: await readSpace(fk), scope: 'fam' }
    for (const [k, e] of Object.entries(fam.sp.entries)) if (k.startsWith('share:') && e.v && canonCode(k.slice(6)) !== canonCode(me) && !peers.has(canonCode(k.slice(6)))) peers.set(canonCode(k.slice(6)), { code: k.slice(6), rel: 'family', name: e.v.name }) }
  const dms = []
  for (const peer of peers.values()) { const sk = await spaceKeys('dm', dmSecret(me, peer.code)); const sp = await readSpace(sk); const card = peer.name ? null : (await readSpace(await spaceKeys('card', peer.code))).entries.card?.v
    dms.push({ peer: { ...peer, name: peer.name || card?.name || 'Partner' }, sk, sp, scope: 'dm' }) }
  return { me, dms, fam }
}
const msgsIn = (sp) => Object.entries(sp.entries).filter(([k, e]) => k.startsWith('m:') && e.v).map(([, e]) => e.v).sort((a, b) => a.at.localeCompare(b.at))
const memsIn = (sp) => Object.entries(sp.entries).filter(([k, e]) => k.startsWith('mem:') && e.v).map(([, e]) => e.v)
async function getSpaceBytes(sk, ids) { const parts = []; for (const id of ids) { const j = await req(`${API}/blobs/${id}`); parts.push(Buffer.from(await decB(sk.key, j.record.data.e))) } return Buffer.concat(parts) }
async function putSpace(sk, k, v) { const e = await encB(sk.key, enc.encode(JSON.stringify({ k, v, ts: Date.now(), d: 'coach' }))); return (await req(`${API}/ops`, { method: 'POST', body: JSON.stringify({ o: sk.owner, e }) })).record.id }
const EXT = (mime = '') => (mime.includes('png') ? 'png' : mime.includes('webm') ? 'webm' : mime.includes('mp4') ? (mime.startsWith('audio') ? 'm4a' : 'mp4') : mime.includes('ogg') ? 'ogg' : 'jpg')
/** Media this user sent in chats, or added to memories, that is not in their Drive yet. ref = <space8>:<key>[:<photo#>] */
async function chatMediaOf(S) {
  const { me, dms, fam } = await peerSpaces(S); const items = []; const mine = (c) => canonCode(c || '') === canonCode(me)
  for (const d of dms) { for (const m of msgsIn(d.sp)) if (m.kind === 'media' && m.media && mine(m.from) && !d.sp.entries[`drive:${m.id}`]?.v)
      items.push({ ref: `${d.sk.owner.slice(0, 8)}:m:${m.id}`, kind: m.media.kind, mime: m.media.mime, bytes: m.media.bytes, dur: m.media.dur ?? null, at: m.at, with: d.peer.name, caption: m.text || null, target: { ...driveTarget({ kind: 'chat' }), file: `${m.at.slice(0, 10)} ${m.media.kind} with ${d.peer.name} ${m.id.slice(-5)}.${EXT(m.media.mime)}` } }) }
  for (const sc of [...dms, ...(fam ? [fam] : [])]) for (const mem of memsIn(sc.sp)) if (mine(mem.by)) (mem.photos || []).forEach((ph, i) => { if (!sc.sp.entries[`drive:${mem.id}:${i}`]?.v)
      items.push({ ref: `${sc.sk.owner.slice(0, 8)}:mem:${mem.id}:${i}`, kind: ph.kind || 'image', mime: ph.mime, bytes: ph.bytes, at: mem.at, date: mem.date, memory: mem.title, scope: sc.scope === 'fam' ? 'family' : `with ${sc.peer.name}`, target: { ...driveTarget({ kind: 'memory' }), file: `${mem.date} ${String(mem.title || 'memory').replace(/[\\/:*?"<>|]/g, '').slice(0, 40)} ${i + 1}.${EXT(ph.mime)}` } }) })
  return { items, dms, fam }
}
function findRef(ctx, ref) {
  const [own, ...rest] = ref.split(':'); const sc = [...ctx.dms, ...(ctx.fam ? [ctx.fam] : [])].find((x) => x.sk.owner.startsWith(own)); if (!sc) throw new Error('no such space for this user')
  if (rest[0] === 'm') { const m = sc.sp.entries[`m:${rest[1]}`]?.v; if (!m?.media) throw new Error('no such message'); return { sc, media: m.media, mark: `drive:${m.id}` } }
  const mem = sc.sp.entries[`mem:${rest[1]}`]?.v; const ph = mem?.photos?.[+rest[2]]; if (!ph) throw new Error('no such memory photo'); return { sc, media: ph, mark: `drive:${mem.id}:${rest[2]}` }
}
/** Mechanical pushes for partner/family activity: kisses, nudges and new messages the recipient has not read yet. */
async function peerPushes(S, u, now) {
  const subs = Object.keys(S.state).filter((k) => k.startsWith('push:') && S.state[k].v).map((k) => [k, S.state[k].v]); if (!subs.length) return []
  const { me, dms } = await peerSpaces(S); const sent = []; u.dm ||= {}
  for (const d of dms) { const key = d.sk.owner.slice(0, 8); const myRead = d.sp.entries[`read:${canonCode(me)}`]?.v || ''
    const mark = u.dm[key] || new Date(now - 30 * 60_000).toISOString()
    const fresh = msgsIn(d.sp).filter((m) => canonCode(m.from) !== canonCode(me) && m.at > mark && m.at > myRead); if (!fresh.length) continue
    u.dm[key] = fresh[fresh.length - 1].at
    const who = fresh[fresh.length - 1].name || d.peer.name; const last = fresh[fresh.length - 1]
    const kiss = fresh.some((m) => m.kind === 'kiss'); const nudge = fresh.some((m) => m.kind === 'nudge'); const texts = fresh.filter((m) => m.kind === 'text' || m.kind === 'media')
    const payload = kiss && !texts.length ? { title: `💋 ${who} sent you a kiss`, body: 'Open to send one back', url: `#/dm?c=${encodeURIComponent(d.peer.code)}` }
      : nudge && !texts.length ? { title: `📸 ${who} nudged you`, body: 'Time for your daily snap. 10 seconds.', url: '#/progress?photo=1' }
      : { title: who, body: texts.length > 1 ? `${texts.length} new messages` : last.kind === 'media' ? ({ image: '📷 Photo', video: '🎬 Video', voice: '🎤 Voice note' }[last.media?.kind] || 'Media') + (last.text ? `: ${last.text}` : '') : String(last.text || '').slice(0, 140), url: `#/dm?c=${encodeURIComponent(d.peer.code)}` }
    const r = await webpush(subs, { ...payload, icon: 'icons/n-today.png', tag: `dm-${key}` }); sent.push({ k: texts.length ? 'dm' : kiss ? 'kiss' : 'nudge', ok: r.some((x) => x.ok) }) }
  return sent
}
// ---------------- talk to coach ----------------
/** 👍/👎 on one of the user's coach-chat messages: `creact:<msgId>` {r, at}; pushes "<Coach> liked your message". */
async function reactTo(S, m, r, quiet) {
  const at = new Date().toISOString(); await put(`creact:${m.id}`, { r, at })
  const coach = (val(S, 'profile')?.coachName || 'Coach').trim(); const subs = Object.keys(S.state).filter((k) => k.startsWith('push:') && S.state[k].v).map((k) => [k, S.state[k].v])
  const pushed = quiet || !subs.length ? false : (await webpush(subs, { title: `${coach} ${r === 'like' ? '👍 liked' : '👎 disliked'} your message`, body: String(m.text || 'Photo').slice(0, 140), url: '#/talk', icon: 'icons/n-today.png', tag: `react-${m.id}` })).some((x) => x.ok)
  return { at, pushed }
}
const chatMsgs = (S) => Object.keys(S.state).filter((k) => k.startsWith('cmsg:') && S.state[k].v).map((k) => S.state[k].v).sort((a, b) => a.at.localeCompare(b.at))
const chatAnswered = (S) => val(S, 'coach:chat')?.answered || ''
const chatPending = (S) => chatMsgs(S).filter((m) => m.from === 'me' && m.at > chatAnswered(S))
/** ar = Arabic script, franco = Arabic in Latin letters / numerals (3, 7, 2...), en = English. Reply in the same. */
function langOf(text) {
  const t = String(text || ''); if (/[\u0600-\u06FF]/.test(t)) return 'ar'
  const franco = /\b\w*[a-z][2357893]\w*\b|\b[2357893][a-z]\w*\b/i.test(t) || /\b(ana|enta|enty|inta|ezay|izay|ezzay|keda|kda|mesh|msh|mish|3ayez|3ayz|3awz|el7|yalla|yala|habibi|ya3ni|bas|kamn|kaman|leh|eh|delwa2ty|dlw2ty|tamam|inshallah|isa|wallahi|bgd|begad)\b/i.test(t)
  return franco ? 'franco' : 'en'
}
const T = await import(new URL('../app/src/lib/training.ts', import.meta.url).href)
const P = await import(new URL('../app/src/lib/pantry.ts', import.meta.url).href)
const sessionsOf = (S, days = 30) => { const from = L.addDays(today(), -days); return Object.keys(S.state).filter((k) => k.startsWith('session:') && S.state[k].v && S.state[k].v.date >= from).map((k) => S.state[k].v).sort((a, b) => b.startedAt.localeCompare(a.startedAt)) }
const sessionBrief = (x) => ({ id: x.id, date: x.date, place: x.place, workout: x.workout, title: x.title, startedAt: x.startedAt, endedAt: x.endedAt ?? null, minutes: x.minutes ?? null, kcal: x.kcal ?? null, status: x.endedAt ? T.sessionV(x) : 'active', ...T.sessionStats(x), photos: x.proof?.photos ?? [], text: x.proof?.text || null, foods: x.foods ?? [], note: x.note || null, reviewNote: x.reviewNote || null,
  exercises: x.exercises.map((e) => ({ id: e.id, name: e.name, done: !!e.done, sets: e.sets.filter((z) => z.done).map((z) => T.fmtSet(e.kind, z)) })) })

// ---------------- notifications: engagement + habits ----------------
const QUIET = (k) => /^(push:|nlog:|nack:|loc:|coach:|chat:read$|notif:read$|train:active$|patterns$)/.test(k)
const nid = () => 'n' + uid()
const withN = (url, n) => `${url}${url.includes('?') ? '&' : '?'}n=${n}`
const minOf = (iso) => L.minOfDay(iso)
function opensOf(S, d) { const o = new Set(); for (const k of Object.keys(S.state)) if (k.startsWith(`nack:${d}:`)) for (const x of S.state[k].v || []) o.add(x.id); return o }
/** Did the user do the thing after the nudge? Derived from data, never asked. */
function actedOn(S, kind, d, at) {
  const day = val(S, `day:${d}`) || {}
  if (kind === 'photo' || kind === 'streak-snap') return (val(S, `body:${d}`)?.photos || []).some((id) => (val(S, `blob:${id}`)?.createdAt || '') > at)
  if (kind === 'workout' || kind === 'streak') return sessionsOf(S, 1).some((x) => x.startedAt > at) || (day.gym || []).some((g) => g.at > at) || (day.workouts || []).some((w) => (w.at || w.time || '') > at)
  if (kind.startsWith('meal')) return (day.meals || []).some((m) => m.time > at)
  return false
}
function engagementOf(S, days = 14) {
  const by = {}; const hours = {}
  for (let i = 0; i < days; i++) { const d = L.addDays(today(), -i); const log = val(S, `nlog:${d}`) || []; const opens = opensOf(S, d)
    for (const n of log) { const kind = n.k.replace(/\d+$/, '').replace(/^tip.*/, 'tip'); const b = (by[kind] ||= { sent: 0, opened: 0, acted: 0 }); b.sent++
      const o = opens.has(n.id); const a = actedOn(S, n.k, d, n.at); if (o) b.opened++; if (a) b.acted++
      const h = L.hm(minOf(n.at)).slice(0, 2); const hh = (hours[h] ||= { sent: 0, hit: 0 }); hh.sent++; if (o || a) hh.hit++ } }
  const best = Object.entries(hours).filter(([, v]) => v.sent >= 2).sort((a, b) => b[1].hit / b[1].sent - a[1].hit / a[1].sent)[0]
  return { days, byKind: by, bestHour: best ? `${best[0]}:30` : null }
}
function habitsOf(S, days = 21) {
  const from = L.addDays(today(), -days); const snap = [], train = [], meals = []
  for (const k of Object.keys(S.state)) { const v = S.state[k].v; if (!v) continue
    if (k.startsWith('blob:') && v.kind === 'body' && v.createdAt && v.date >= from) snap.push(minOf(v.createdAt))
    if (k.startsWith('session:') && v.date >= from && v.startedAt) train.push(minOf(v.startedAt))
    if (k.startsWith('day:') && k.slice(4) >= from) { for (const m of v.meals || []) if (m.time && m.source !== 'coach') meals.push(minOf(m.time)); for (const g of v.gym || []) if (!g.session && g.at) train.push(minOf(g.at)) } }
  return L.learnHabits({ snap, train, meals })
}
const inWin = (t, at, len = 90) => { const [h, m] = at.split(':').map(Number); const [H, M] = t.split(':').map(Number); const diff = H * 60 + M - (h * 60 + m); return diff >= 0 && diff < len }
const FOLLOW = ['13:00', '21:00'] // re-send ladder: midday, then night, until habits are learned
/** Reminders for the loaded user (K/S). Returns what was (or would be) sent. */
async function runReminders(S, { dry = false, force = false, tipNow = false } = {}) {
  const p = val(S, 'profile'); if (!p?.reminders?.enabled && !tipNow) return { skipped: 'reminders off' }
  if (val(S, 'account:deleted')) return { skipped: 'account deleted' }
  const d = today(), t = nowHM(); const sf = path.join(HOME, `sent-${K.owner}.json`); let sent = fs.existsSync(sf) ? JSON.parse(fs.readFileSync(sf)) : {}
  if (sent._d !== d) sent = { _d: d } // one file per day; older "k: date" entries are dropped
  const day = val(S, `day:${d}`) || { meals: [], workouts: [] }; const body = val(S, `body:${d}`)
  let habits = val(S, 'coach:habits'); if (!habits || habits.updatedAt.slice(0, 10) !== new Date().toISOString().slice(0, 10)) { habits = habitsOf(S); if (!dry) { await put('coach:habits', habits); S.state['coach:habits'] = { v: habits } } }
  const timing = val(S, 'coach:timing')
  const plan = L.applyTiming(L.habitPlan(L.reminderPlan(p.reminders || { photo: '08:30', workout: '16:00', meals: [] }, val(S, 'patterns'), d), habits), timing, d); const st = streaksOf(S, d)
  const tipAt = (timing && !(timing.until && timing.until < d) && timing.tip) || engagementOf(S).bestHour || '19:30'
  if (!dry) await logPlanChanges(S, plan, habits, tipAt, timing)
  const here = L.currentLoc(val(S, `loc:${d}`))?.state ?? day.location
  const active = val(S, 'train:active')
  const trained = !!((day.workouts || []).length || (day.gym || []).length || active || sessionsOf(S, 1).some((x) => x.date === d))
  const gymOk = plan.source === 'fixed' || here === 'home'
  const gymRisk = st.gym.atRisk && !trained, snapRisk = st.snap.atRisk && !body?.photos?.length
  const jobs = [['photo', plan.photo, !body?.photos?.length, 'Daily snap 📸', st.snap.days ? `Keep your ${st.snap.days}-day snap streak going. 10 seconds, same spot, same light.` : 'Snap today’s progress photo. 10 seconds, same spot, same light.', '#/progress?photo=1', 'icons/n-photo-checkin.png'],
    ['workout', plan.workout, !trained && gymOk, gymRisk ? 'Gym streak at risk 🔥' : 'Time to train 💪', gymRisk ? `Train today or your ${st.gym.days}-day gym streak resets.` : plan.learned.includes('workout') || plan.source === 'patterns' ? 'This is usually when you train. Tap Start training, insha Allah.' : 'Your session is ready. Even 20 minutes counts.', '#/today?train=1', 'icons/n-workout.png'],
    ['streak', plan.streakCheck, gymRisk || snapRisk, 'Streak at risk 🔥', gymRisk ? `Your ${st.gym.days}-day gym streak ends tonight. A quick session at home still counts.` : `Your ${st.snap.days}-day snap streak ends at midnight. One photo saves it.`, gymRisk ? '#/today?train=1' : '#/progress?photo=1', 'icons/n-workout.png'],
    ...(plan.meals || []).map((m, i) => [`meal${i}`, m, !(day.meals || []).some((x) => Math.abs(minOf(x.time) - (+m.slice(0, 2) * 60 + +m.slice(3))) < 150), 'Log your meal 🍽️', 'Just snap what you ate. I’ll count it.', '#/food?add=1', 'icons/n-food.png'])]
  const opens = opensOf(S, d); const subs = Object.keys(S.state).filter((k) => k.startsWith('push:') && S.state[k].v).map((k) => [k, S.state[k].v])
  if (!subs.length && !dry) return { now: t, date: d, devices: 0, plan, sent: [], note: 'no devices subscribed' }
  const res = []; const log = val(S, `nlog:${d}`) || []
  const send = async (k, title, body2, url, icon, follow) => {
    const n = nid(); const at = new Date().toISOString()
    const r = dry || !subs.length ? null : await webpush(subs, { title, body: body2, url: withN(url, n), icon, tag: k })
    res.push({ k, title, follow, ...(dry ? { dry: true, body: body2 } : { ok: r ? r.filter((x) => x.ok).length : 0 }) })
    if (!dry) { sent[k] = { at, n, count: (sent[k]?.count || 0) + 1, t }; log.push({ id: n, k, at, follow: !!follow, title, devices: subs.length }) }
  }
  for (const [k, at, need, title, body2, url, icon] of tipNow ? [] : jobs) {
    if (!need) continue
    const s0 = sent[k]
    if (!s0) { if (force || inWin(t, at)) await send(k, title, body2, url, icon, false); continue }
    // follow-ups: not opened, not done yet, learned habits not ready for this kind, max 2 extra per day
    if (s0.count >= 3 || opens.has(s0.n) || (habits?.ready && plan.learned.includes(k.replace(/\d+$/, '') === 'meal' ? 'meals' : k))) continue
    const slot = FOLLOW.find((f) => inWin(t, f, 60) && s0.t < f); if (slot) await send(k, title, body2, url, icon, slot)
  }
  // queued tips go out at the user's best hour (or 19:30 until we know), one per day
  const tips = val(S, 'coach:tips') || []; const tip = tips.find((x) => !x.sentAt)
  if (tip && (tipNow || (!sent.tip && (force || inWin(t, tipAt, 60))))) { await send('tip', tip.title || 'Coach tip 💡', tip.body, tip.url || '#/today', 'icons/n-today.png', false); if (!dry) { tip.sentAt = new Date().toISOString(); await put('coach:tips', tips) } }
  if (!dry && res.length) { fs.writeFileSync(sf, JSON.stringify(sent)); await put(`nlog:${d}`, log.slice(-40)) }
  return { now: t, date: d, devices: subs.length, plan, habits: { ready: habits?.ready, snap: habits?.snap, train: habits?.train, meals: habits?.meals }, here: here ?? null, sent: res }
}

// ---------------- adaptive timing log (coach:adapt) ----------------
// Every change to a reminder time is logged with its reason, so the coach (and the user) can review how timing adapted.
const ADAPT_KEYS = ['photo', 'workout', 'streakCheck', 'meals', 'tip']
const planSnap = (plan, tipAt) => ({ photo: plan.photo, workout: plan.workout, streakCheck: plan.streakCheck, meals: (plan.meals || []).join(','), tip: tipAt })
async function addAdapt(S, entries, last) {
  const a = val(S, 'coach:adapt') || { log: [] }; const n = { log: [...(a.log || []), ...entries].slice(-80), last: last ?? a.last ?? null }
  await put('coach:adapt', n); S.state['coach:adapt'] = { v: n }; return n
}
function whyTime(k, plan, habits, timing, best) {
  if ((plan.coach || []).includes(k)) return `coach set it${timing?.reason ? `: ${timing.reason}` : ''}${timing?.until ? ` (until ${timing.until})` : ''}`
  if (k === 'tip') return timing?.tip ? 'coach set it' : best ? `best engagement hour ${best} (opens/actions by hour, 14 days)` : 'default 19:30 until enough opens to learn your best hour'
  const hk = { photo: 'snap', workout: 'train', meals: 'meals' }[k]
  if (hk && (plan.learned || []).includes(k)) return `learned habit: usual ${hk === 'meals' ? 'meal times' : hk} ${hk === 'meals' ? habits?.meals?.join(', ') : habits?.[hk]} from ${habits?.samples?.[hk]} logs`
  if (plan.source === 'patterns' && (k === 'workout' || k === 'streakCheck')) return 'location patterns (when you are usually free at home)'
  return k === 'streakCheck' ? 'default evening check' : 'your reminder settings'
}
async function logPlanChanges(S, plan, habits, tipAt, timing) {
  const prev = val(S, 'coach:adapt')?.last; const cur = planSnap(plan, tipAt)
  if (prev && ADAPT_KEYS.every((k) => prev[k] === cur[k])) return
  const at = new Date().toISOString()
  const entries = prev ? ADAPT_KEYS.filter((k) => prev[k] !== cur[k]).map((k) => ({ at, type: 'shift', what: k, from: prev[k] || null, to: cur[k] || null, why: whyTime(k, plan, habits, timing, engagementOf(S).bestHour) }))
    : [{ at, type: 'baseline', what: 'all', to: cur, why: 'first plan recorded' }]
  await addAdapt(S, entries, cur)
}
const PF = ['name', 'sex', 'age', 'heightCm', 'weightKg', 'targetWeightKg', 'goal', 'focus', 'weekPattern', 'gymTime', 'gymTimeCustom', 'gymDaysPerWeek', 'workHours', 'budget', 'reminders', 'targets', 'coachName']
const pfHashes = (p) => Object.fromEntries(PF.map((k) => [k, createHash('sha256').update(JSON.stringify(p?.[k] ?? null)).digest('hex').slice(0, 10)]))
const coachWrite = (S, k, since) => Object.entries(S.state).filter(([kk, e]) => kk.replace(/^(day|body|plan|exp|blob|cmsg):.*/, '$1').replace(/^cmsg$/, 'chat') === k && e.t > since).every(([, e]) => e.d === 'coach')
const TICK = path.join(HOME, 'tick.json'), LOCK = path.join(HOME, 'tick.lock')
const host = os.hostname().slice(0, 24)

const cmd = args.shift()
const NO_LOAD = ['new-id', 'pending-deletions', 'deletion-done', 'drive-folders', 'drive-set', 'tick', 'users-scan', undefined]
if (USER && !['new-id', 'tick', 'users-scan', 'pending-deletions', undefined].includes(cmd)) SID = await resolveUser(USER)
const S = !NO_LOAD.includes(cmd) && !(cmd === 'exercises' && !SID_ARG && !USER) ? await load() : null
switch (cmd) {
  case 'new-id': { const A = '23456789ABCDEFGHJKMNPQRSTVWXYZ'; const r = crypto.getRandomValues(new Uint8Array(12)); const c = Array.from(r, (b) => A[b % A.length]).join(''); console.log(`FIT-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`); break }
  case 'keys': out(Object.keys(S.state).filter((k) => S.state[k].v != null).sort()); break
  case 'dump': { const o = {}; for (const k of Object.keys(S.state).sort()) if (S.state[k].v != null) o[k] = S.state[k].v; out(o); break }
  case 'get': out(val(S, args[0]) ?? null); break
  case 'history': { const rows = []; for (const r of [...await allOps()].reverse()) { if (r.data?.o !== K.owner) continue
      try { const x = JSON.parse(dec.decode(await decB(K.key, r.data.e))); if (x.k !== args[0]) continue; const v = x.v; const pick = args[1] ? args[1].split(',') : null
        rows.push({ at: r.createdAt, d: x.d, v: pick && v && typeof v === 'object' ? Object.fromEntries(pick.map((f) => [f, v[f] === undefined ? null : (f === 'family' || f === 'couple') && v[f] ? { ...v[f], code: undefined } : v[f]])) : v }) } catch {} }
    out(rows); break }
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
    const sessions = sessionsOf(S, 14).filter((x) => !x.endedAt || T.sessionV(x) === 'pending').map((x) => ({ id: `session:${x.id}`, date: x.date, place: x.place, title: x.title, status: x.endedAt ? 'pending' : 'active', photos: x.proof?.photos ?? [], text: x.proof?.text || null }))
    out({ meals, blobs, sessions, unverified: unverifiedOf(S).length, now: new Date().toISOString() }); break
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
  case 'note': { // shows in Coach notes and in the Talk-to-coach chat; pushed right away unless --quiet
    const kind = flag('kind', 'tip'); const mood = flag('mood', { win: 'proud', warn: 'fedup', plan: 'thinking' }[kind] || 'happy'); const quiet = bool('quiet'); const n = val(S, 'coach:notes') || []
    n.push({ id: uid(), date: today(), at: new Date().toISOString(), title: args[0], body: args[1], kind, mood }); const id = await put('coach:notes', n.slice(-30))
    const coach = (val(S, 'profile')?.coachName || 'Coach').trim(); const subs = Object.keys(S.state).filter((k) => k.startsWith('push:') && S.state[k].v).map((k) => [k, S.state[k].v])
    out({ id, pushed: quiet || !subs.length ? false : (await webpush(subs, { title: `${coach}: ${args[0]}`, body: String(args[1] || '').slice(0, 160), url: '#/talk', icon: 'icons/n-today.png', tag: 'coach-chat' })).some((x) => x.ok) }); break }
  case 'chat': { // unread messages to the coach + recent thread; answer with chat-reply in the same language
    const p = val(S, 'profile') || {}; const pend = chatPending(S); const all = chatMsgs(S)
    out({ coach: p.coachName || 'Coach', user: (p.name || '').split(' ')[0] || null, lang: langOf(pend.map((m) => m.text).join(' ') || all.filter((m) => m.from === 'me').slice(-3).map((m) => m.text).join(' ')),
      unanswered: pend.map((m) => ({ id: m.id, at: m.at, text: m.text || null, image: m.image || null })),
      recent: all.slice(-14).map((m) => ({ id: m.id, from: m.from, at: m.at, text: m.text || null, image: m.image || null, mood: m.mood || undefined, reaction: val(S, `creact:${m.id}`)?.r })),
      moods: ['happy', 'proud', 'thinking', 'lazy', 'fedup', 'mad', 'sad'], answered: chatAnswered(S) || null,
      howTo: 'react <id|last> like|dislike to drop a 👍/👎 on a user message (or chat-reply … --react like). chat-reply "<text in the user\'s language: ar = Egyptian Arabic, franco = Arabic in Latin letters with 3/7/2, en = English>" [--mood m]. Images: export-blob <image> /tmp/x.jpg' }); break }
  case 'chat-reply': { // coach message into the user's chat; marks everything up to now answered; pushes "<Coach>: text"
    const text = args[0]; if (!text) throw new Error('chat-reply "<text>" [--mood happy|proud|thinking|lazy|fedup|mad|sad] [--quiet]')
    const mood = flag('mood', 'happy'); const quiet = bool('quiet'); const at = new Date().toISOString(); const id = Date.now().toString(36).padStart(9, '0') + '-c' + uid().slice(0, 4)
    const react = flag('react'); let reacted = null
    if (react) { if (!['like', 'dislike'].includes(react)) throw new Error('--react like|dislike'); const pend = chatPending(S); const m = pend[pend.length - 1] || chatMsgs(S).filter((x) => x.from === 'me').pop(); if (m) { await reactTo(S, m, react, true); reacted = { msg: m.id, r: react } } }
    await put(`cmsg:${id}`, { id, from: 'coach', text, at, kind: 'text', mood }); await put('coach:chat', { answered: at })
    const coach = (val(S, 'profile')?.coachName || 'Coach').trim(); const subs = Object.keys(S.state).filter((k) => k.startsWith('push:') && S.state[k].v).map((k) => [k, S.state[k].v])
    out({ id, at, ...(reacted ? { reacted } : {}), pushed: quiet || !subs.length ? false : (await webpush(subs, { title: coach, body: (reacted ? (reacted.r === 'like' ? '👍 ' : '👎 ') : '') + text.slice(0, 160), url: '#/talk', icon: 'icons/n-today.png', tag: 'coach-chat' })).some((x) => x.ok) }); break }
  case 'react': { // react <msgId|last> like|dislike [--quiet]: a 👍/👎 badge on the user's message in Talk to coach, plus a push
    const quiet = bool('quiet'); const r = args[1]; if (!['like', 'dislike'].includes(r)) throw new Error('react <msgId|last> like|dislike [--quiet]')
    const mine = chatMsgs(S).filter((m) => m.from === 'me'); const m = args[0] === 'last' ? mine[mine.length - 1] : mine.find((x) => x.id === args[0] || x.id.endsWith(args[0]))
    if (!m) throw new Error('no such user message (use an id from `chat`)')
    out({ msg: m.id, r, ...(await reactTo(S, m, r, quiet)) }); break }
  case 'chat-media': { const r = await chatMediaOf(S); out({ count: r.items.length, items: r.items, then: 'export-chat-media <ref> <file> → upload to target folder → mark-chat-media <ref> <fileId> <link>' }); break }
  case 'export-chat-media': { const r = findRef(await chatMediaOf(S), args[0]); const b = await getSpaceBytes(r.sc.sk, r.media.chunks); fs.writeFileSync(args[1], b); out({ file: args[1], bytes: b.length, kind: r.media.kind, mime: r.media.mime }); break }
  case 'mark-chat-media': { const r = findRef(await chatMediaOf(S), args[0]); out({ id: await putSpace(r.sc.sk, r.mark, { fileId: args[1], link: args[2], at: new Date().toISOString() }) }); break }
  case 'users-scan': { out({ added: await scanHellos(), users: userList().length }); break }
  case 'plan': { const p = readJson(args[1]); p.date = args[0]; p.by = 'coach'; p.updatedAt = new Date().toISOString(); out({ id: await put(`plan:${args[0]}`, p) }); break }
  case 'profile-patch': { const p = { ...(val(S, 'profile') || {}), ...readJson(args[0]) }; out({ id: await put('profile', p) }); break }
  case 'summary': {
    const date = flag('date', today()); const p = val(S, 'profile'); const day = val(S, `day:${date}`) || { meals: [], workouts: [] }
    const sum = (day.meals || []).reduce((a, m) => ({ kcal: a.kcal + (m.kcal || 0), protein: a.protein + (m.protein || 0) }), { kcal: 0, protein: 0 })
    const loc = val(S, `loc:${date}`) || null; const pats = val(S, 'patterns') || patternsOf(S)
    out({ date, profile: p, day, eaten: sum, plan: val(S, `plan:${date}`) || null, pantry: val(S, 'pantry') || null, body: val(S, `body:${date}`) || null, scans: val(S, 'scans') || [], expenses: val(S, `exp:${date.slice(0, 7)}`) || [],
      location: { now: L.currentLoc(loc)?.state ?? null, events: loc?.events ?? [] }, patterns: { ready: pats.ready, observedDays: pats.observedDays, needed: pats.needed, today: pats.ready ? pats.weekdays[L.dow(date)] : null },
      streaks: brief(streaksOf(S, date)), unverified: unverifiedOf(S).map((x) => ({ id: x.id, type: x.type, date: x.date })), reminders: L.applyTiming(L.habitPlan(L.reminderPlan(p?.reminders || { photo: '08:00', workout: '15:30', meals: [] }, val(S, 'patterns'), date), val(S, 'coach:habits')), val(S, 'coach:timing'), date), adapt: (val(S, 'coach:adapt')?.log || []).slice(-5),
      training: { active: val(S, 'train:active') ?? null, customExercises: (val(S, T.TK.custom) || []).map((c) => ({ id: c.id, name: c.name, kind: c.kind })), sessions: sessionsOf(S, 7).map((x) => ({ id: x.id, date: x.date, place: x.place, title: x.title, minutes: x.minutes, status: x.endedAt ? T.sessionV(x) : 'active', ...T.sessionStats(x) })) },
      together: togetherBrief(await togetherOf(S)), engagement: engagementOf(S, 7), lastRun: val(S, 'coach:lastRun') ?? null, deleted: !!val(S, 'account:deleted') }); break
  }
  case 'push': { const subs = Object.keys(S.state).filter((k) => k.startsWith('push:') && S.state[k].v).map((k) => [k, S.state[k].v]); out(await webpush(subs, { title: args[0], body: args[1], url: flag('url', '#/today'), icon: flag('icon', 'icons/n-today.png') })); break }
  case 'remind': { const r = await runReminders(S, { dry: bool('dry'), force: bool('force') }); out({ ...r, streaks: brief(streaksOf(S)) }); break }
  case 'compact': {
    const dry = bool('dry'); let n = 0
    for (const [k, ids] of Object.entries(S.all)) for (const id of ids) if (id !== S.state[k].id || S.state[k].v == null) { n++; if (!dry) await req(`${API}/ops/${id}`, { method: 'DELETE' }) }
    out({ deleted: n, dry }); break
  }
  case 'purge': {
    if (!bool('yes')) { out({ error: 'Deletes ALL data for this Sync ID. Re-run with --yes' }); break }
    let n = await purgeSpaces(SID, val(S, 'profile'))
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
    const [id, json] = args; const patch = json ? readJson(json) : {}; const f = findItem(S, id); if (!f) throw new Error(`no meal, gym check-in, session:<id> or snap:<date> with id ${id}`)
    const ok = patch.verified !== false; const now = new Date().toISOString()
    const { verified: _v, reason, ...rest } = patch
    const stamp = { verified: ok, rejected: ok ? undefined : true, reviewNote: reason ?? patch.reviewNote, verifiedAt: now }
    if (f.type === 'snap') { await put(f.key, { ...f.v, ...rest, ...stamp }); out({ ok: true, type: 'snap', date: f.date, verified: ok }); break }
    if (f.type === 'session') {
      await put(f.key, { ...f.v, ...rest, ...stamp })
      const dk = `day:${f.date}`; const dv = val(S, dk); let linked = false
      if (dv?.gym?.some((g) => g.session === f.v.id)) { dv.gym = dv.gym.map((g) => g.session === f.v.id ? { ...g, ...stamp } : g); await put(dk, dv); linked = true }
      out({ ok: true, type: 'session', date: f.date, id, verified: ok, gymCheckin: linked }); break
    }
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
    let name = null; try { K = await keys(SID); const S3 = await load(); name = (val(S3, 'profile')?.name || '').trim() || null } catch { /* no data yet */ }
    const folderName = name ? `${name} (${sid})` : sid; const missingSubs = u ? Object.keys(SUB_NAMES).filter((k) => !u[k]) : Object.keys(SUB_NAMES)
    out(u ? { sid, root: d.root.id, ...u, ...(missingSubs.length ? { missingSubfolders: missingSubs.map((k) => ({ key: k, name: SUB_NAMES[k], parent: u.folder })), then: `drive-set --user <u> '{"${missingSubs[0]}":"…"}'` } : {}) }
      : { sid, root: d.root.id, missing: true, create: { folder: `${folderName} under root ${d.root.id}`, subfolders: Object.values(SUB_NAMES) }, then: `drive-set --user <u> '{"folder":"…","folderName":"${folderName}","bodyProgress":"…","food":"…","bodyScans":"…","gymCheckins":"…","profile":"…","chatMedia":"…","memories":"…"}'` }); break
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
      if (purge) { SID = sid; const st = await load(); let n = await purgeSpaces(sid, val(st, 'profile'))
        for (const col of ['ops', 'blobs']) for (const x of await listAll(col)) if (x.data?.o === owner) { await req(`${API}/${col}/${x.id}`, { method: 'DELETE' }); n++ }
        item.purgedRecords = n; RECS = null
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
  case 'together': { out(await togetherOf(S)); break }
  case 'exercises': {
    // catalog (220+) + the user's own exercises (ex:custom); --q text, --cat legs|…|mine, --custom (only own), --full (cues + video)
    const custom = S ? val(S, T.TK.custom) || [] : []; const own = custom.map(T.customToExercise)
    let list = bool('custom') ? own : [...own, ...T.EX_LIST]; const q = flag('q', ''), cat = flag('cat')
    list = T.searchEx(list, q, cat === 'mine' ? undefined : cat); if (cat === 'mine') list = list.filter((e) => e.custom)
    const full = bool('full'); const row = (e) => ({ id: e.id, name: e.name, kind: e.kind, cat: e.cat ?? null, equip: e.equip ?? null, target: `${e.sets}x${e.reps ?? (e.sec ? e.sec + 's' : e.min ? e.min + 'm' : '')}`, ...(e.custom ? { custom: true } : {}), ...(full ? { rest: e.rest, cue: e.cue, video: T.yt(e.video, e.name) } : {}) })
    out({ total: T.EX_LIST.length + own.length, custom: own.length, cats: T.CATS.map((c) => c.id), count: list.length, exercises: list.slice(0, +flag('limit', full ? 40 : 300)).map(row) }); break
  }
  case 'exercise-add': { // upsert a custom exercise: {name, kind: reps|weighted|time|cardio, sets, reps|sec|min, rest?, cat?, video?, icon?, cue?, id?}
    const x = readJson(args[0]); if (!x.name || !['reps', 'weighted', 'time', 'cardio'].includes(x.kind)) throw new Error('need name and kind (reps|weighted|time|cardio)')
    const list = val(S, T.TK.custom) || []; const id = x.id || 'c-' + uid(); const prev = list.find((c) => c.id === id)
    const c = { rest: 60, sets: 3, ...prev, ...x, id, createdAt: prev?.createdAt || new Date().toISOString() }
    out({ id, record: await put(T.TK.custom, [...list.filter((e) => e.id !== id), c]) }); break
  }
  case 'exercise-del': { const list = val(S, T.TK.custom) || []; if (!list.some((c) => c.id === args[0])) throw new Error('no such custom exercise'); out({ record: await put(T.TK.custom, list.filter((c) => c.id !== args[0])) }); break }
  case 'pantry': { // what is at home + meals that can be made from it (and whether the user is home now)
    const pa = val(S, 'pantry') || { fridge: [], mum: [] }; const p = val(S, 'profile') || {}; const d = flag('date', today())
    const now = L.currentLoc(val(S, `loc:${d}`))?.state ?? val(S, `day:${d}`)?.location ?? p.weekPattern?.[L.dow(d)] ?? null
    const items = pa.fridge.map((x) => ({ id: x.id, item: x.item, seed: P.seedOf(x)?.id ?? null, amount: x.amount ?? null, unit: x.unit ?? null, text: x.amount == null ? x.qty || 'some' : P.fmtAmt(x), where: x.where ?? 'fridge', low: P.isLow(x), out: P.isOut(x), photo: x.photo ?? null, updatedAt: x.updatedAt ?? x.added }))
    const ideas = P.canMake(pa.fridge.filter((x) => !P.isOut(x))).map((r) => ({ id: r.id, title: r.title, slot: r.slot, ok: r.ok, missing: r.missing, kcal: r.kcal, protein: r.protein, how: r.how, uses: r.need }))
    out({ date: d, atHome: now === 'home', where: now, items, low: items.filter((x) => x.low && !x.out).map((x) => x.item), finished: items.filter((x) => x.out).map((x) => x.item), canMake: ideas.filter((x) => x.ok), almost: ideas.filter((x) => !x.ok && x.missing.length === 1), mum: (pa.mum || []).filter((m) => m.date >= d), notes: pa.notes || null }); break
  }
  case 'pantry-use': { // pantry-use --recipe <id>  |  pantry-use '[["eggs",3],["<itemId>",0.2]]'   (amounts in the item's seed unit)
    const pa = val(S, 'pantry') || { fridge: [], mum: [] }; const rid = flag('recipe'); const uses = rid ? P.RECIPES.find((r) => r.id === rid)?.need : readJson(args[0])
    if (!uses) throw new Error('unknown recipe'); const r = P.useItems(pa.fridge, uses)
    out({ record: await put('pantry', { ...pa, fridge: r.items }), low: r.low, left: r.items.filter((x) => uses.some(([k]) => k === x.id || P.seedOf(x)?.id === k)).map((x) => ({ item: x.item, left: P.fmtAmt(x) })) }); break
  }
  case 'pantry-set': { // upsert one item: {id?|item, amount?, unit?, where?, low?, seed?}; matches an existing item by id, then by name
    const pa = val(S, 'pantry') || { fridge: [], mum: [] }; const x = readJson(args[0]); const now = new Date().toISOString()
    const cur = pa.fridge.find((i) => (x.id && i.id === x.id) || (x.item && i.item.toLowerCase() === x.item.toLowerCase()))
    const it = cur ? { ...cur, ...x, id: cur.id, updatedAt: now } : { id: uid(), added: today(), where: 'fridge', ...x, seed: x.seed ?? P.seedOf({ item: x.item || '' })?.id, updatedAt: now }
    if (!it.item) throw new Error('need item (name) or a known id')
    out({ id: it.id, record: await put('pantry', { ...pa, fridge: cur ? pa.fridge.map((i) => i.id === cur.id ? it : i) : [...pa.fridge, it] }) }); break
  }
  case 'pantry-del': { const pa = val(S, 'pantry') || { fridge: [], mum: [] }; if (!pa.fridge.some((i) => i.id === args[0])) throw new Error('no such item'); out({ record: await put('pantry', { ...pa, fridge: pa.fridge.filter((i) => i.id !== args[0]) }) }); break }
  case 'templates': { // the user's named workouts (ex:templates): Build-your-own sessions and ones shared with them
    const ts = val(S, T.TK.templates) || []
    out({ count: ts.length, templates: ts.map((t) => ({ id: t.id, name: t.name, place: t.place, exercises: t.items.map((i) => `${i.name} ${i.sets}x${i.reps ?? (i.sec ? i.sec + 's' : i.min ? i.min + 'm' : '')}`), shared: !!t.share, importedFrom: t.imported ? 'shared link' : null, updatedAt: t.updatedAt })) }); break
  }
  case 'sessions': { const xs = sessionsOf(S, +(args[0] || 14)); out({ count: xs.length, active: val(S, 'train:active') ?? null, sessions: bool('full') ? xs.map(sessionBrief) : xs.map((x) => { const b = sessionBrief(x); delete b.exercises; return b }) }); break }
  case 'session': { const x = val(S, args[0].startsWith('session:') ? args[0] : `session:${args[0]}`); if (!x) throw new Error('no such session'); out(sessionBrief(x)); break }
  case 'remove-photo': {
    // Remove an image that should not be there (a selfie in a food entry, a random picture as gym proof). Deletes the blob entirely.
    const reason = flag('reason', 'Not a photo of this entry'); const reject = bool('reject'); const [id, only] = args
    const f = findItem(S, id); if (!f) throw new Error(`no meal, session:<id> or snap:<date> with id ${id}`)
    const now = new Date().toISOString(); let ids = []
    if (f.type === 'meal') ids = [f.item.photo].filter(Boolean)
    else if (f.type === 'gym') ids = [f.item.photo].filter(Boolean)
    else if (f.type === 'snap') ids = f.v.photos || []
    else if (f.type === 'session') ids = f.v.proof?.photos || []
    if (only) ids = ids.filter((x) => x === only)
    if (!ids.length) throw new Error('no matching photo on that entry')
    const drop = new Set(ids); const driveFiles = []; let chunks = 0
    for (const b of ids) { const m = val(S, `blob:${b}`); if (m) { for (const c of [...(m.chunks || []), ...(m.thumb || [])]) { await req(`${API}/blobs/${c}`, { method: 'DELETE' }).catch(() => {}); chunks++ } if (m.drive?.fileId) driveFiles.push(m.drive.fileId); await put(`blob:${b}`, null) } }
    const mark = { photoRemoved: { at: now, reason }, ...(reject ? { verified: false, rejected: true, reviewNote: reason, verifiedAt: now } : {}) }
    if (f.type === 'meal' || f.type === 'gym') { const v = f.v; const list = f.type === 'meal' ? 'meals' : 'gym'; v[list] = v[list].map((x) => x.id === id ? { ...x, photo: undefined, ...mark } : x); await put(f.key, v) }
    else if (f.type === 'snap') { const v = { ...f.v, photos: f.v.photos.filter((x) => !drop.has(x)), ...mark }; await put(f.key, v) }
    else { const v = { ...f.v, proof: { ...f.v.proof, photos: f.v.proof.photos.filter((x) => !drop.has(x)) }, ...mark }; await put(f.key, v)
      const dk = `day:${f.date}`; const dv = val(S, dk); if (dv?.gym?.some((g) => g.session === f.v.id && drop.has(g.photo))) { dv.gym = dv.gym.map((g) => g.session === f.v.id && drop.has(g.photo) ? { ...g, photo: v.proof.photos[0], ...(reject ? mark : {}) } : g); await put(dk, dv) } }
    out({ ok: true, type: f.type, removed: ids.length, chunksDeleted: chunks, driveFilesToDelete: driveFiles, rejected: reject }); break
  }
  case 'tip': {
    // Queue a tip: shown in the app's coach notes now, pushed at the user's best hour (or now with --now).
    const title = flag('title', 'Coach tip 💡'); const url = flag('url', '#/today'); const now = bool('now'); const body = args[0]; if (!body) throw new Error('tip "<text>" [--title T] [--url #/x] [--now]')
    const notes = val(S, 'coach:notes') || []; notes.push({ id: uid(), date: today(), at: new Date().toISOString(), title: title.replace(/\s*\p{Extended_Pictographic}/gu, '').trim() || 'Tip', body, kind: 'tip', mood: 'happy' }); await put('coach:notes', notes.slice(-30))
    const tips = val(S, 'coach:tips') || []; tips.push({ id: uid(), title, body, url, at: new Date().toISOString() }); await put('coach:tips', tips.slice(-20)); S.state['coach:tips'] = { v: tips.slice(-20) }
    if (now) { const r = await runReminders(S, { force: false, dry: false, tipNow: true }); out({ queued: true, sentNow: r.sent?.some?.((x) => x.k === 'tip') ?? false }) }
    else out({ queued: true, sendAt: engagementOf(S).bestHour || '19:30' })
    break
  }
  case 'engagement': { out({ ...engagementOf(S, +(args[0] || 14)), habits: val(S, 'coach:habits') ?? habitsOf(S) }); break }
  case 'adapt': // how reminder timing adapted and why: plan + sources, habits, engagement, coach overrides, change log, recent sends/opens/actions
  case 'habits-explain': {
    const days = +(args[0] || 7); const p = val(S, 'profile') || {}; const d = today(); const habits = val(S, 'coach:habits') ?? habitsOf(S); const timing = val(S, 'coach:timing') ?? null
    const plan = L.applyTiming(L.habitPlan(L.reminderPlan(p.reminders || { photo: '08:30', workout: '16:00', meals: [] }, val(S, 'patterns'), d), habits), timing, d)
    const eng = engagementOf(S, 14); const tipAt = (timing && !(timing.until && timing.until < d) && timing.tip) || eng.bestHour || '19:30'
    const times = Object.fromEntries(ADAPT_KEYS.map((k) => [k, { at: k === 'tip' ? tipAt : k === 'meals' ? plan.meals : plan[k], why: whyTime(k, plan, habits, timing, eng.bestHour) }]))
    const notes = []; for (let i = 0; i < days; i++) { const dd = L.addDays(d, -i); const opens = opensOf(S, dd); for (const n of val(S, `nlog:${dd}`) || []) notes.push({ date: dd, at: L.hm(minOf(n.at)), k: n.k, follow: n.follow || false, opened: opens.has(n.id), acted: actedOn(S, n.k, dd, n.at) }) }
    out({ remindersOn: !!p.reminders?.enabled, times, habits: { ready: habits.ready, snap: habits.snap, train: habits.train, meals: habits.meals, samples: habits.samples, needed: L.HABIT_MIN }, engagement: eng, coachTiming: timing, log: (val(S, 'coach:adapt')?.log || []).slice(-25), notifications: notes }); break
  }
  case 'adapt-set': { // adapt-set <photo|workout|streakCheck|tip|meals> <HH:MM[,HH:MM]|off> [--reason R] [--days N]  |  adapt-set clear [--reason R]
    const reason = flag('reason', ''); const days = flag('days'); const cur = val(S, 'coach:timing') || {}; const at = new Date().toISOString()
    let next; let entry
    if (args[0] === 'clear') { next = null; entry = { at, type: 'coach-set', what: 'all', from: cur, to: null, why: reason || 'coach cleared manual times' } }
    else { const k = args[0]; const v = args[1]; if (!['photo', 'workout', 'streakCheck', 'tip', 'meals'].includes(k) || !v) throw new Error('usage: adapt-set <photo|workout|streakCheck|tip|meals> <HH:MM|off>')
      if (v !== 'off' && !/^\d\d:\d\d(,\d\d:\d\d)*$/.test(v)) throw new Error('time must be HH:MM')
      next = { ...cur, reason: reason || cur.reason, setAt: at, ...(days ? { until: L.addDays(today(), +days - 1) } : {}) }
      if (v === 'off') delete next[k]; else next[k] = k === 'meals' ? v.split(',') : v
      entry = { at, type: 'coach-set', what: k, from: cur[k] ?? null, to: v === 'off' ? null : next[k], why: reason || 'coach adjustment' } }
    await put('coach:timing', next); await addAdapt(S, [entry]); out({ timing: next, logged: entry }); break
  }
  case 'habits': { if (args.includes('--explain')) { console.error('use: adapt [days]'); } const h = habitsOf(S); if (bool('save')) await put('coach:habits', h); out(h); break }
  case 'tick': {
    // Cheap 15-minute check across all known users. Prints {"work":false} when nothing needs the coach.
    const peek = bool('peek'); const markIdx = args.indexOf('--mark'); const marks = markIdx >= 0 ? args.splice(markIdx).slice(1) : null
    const newUsers = peek || marks ? [] : await scanHellos().catch(() => [])
    const users = userList(); if (!users.length) { out({ work: false, users: 0 }); break }
    const ts = fs.existsSync(TICK) ? JSON.parse(fs.readFileSync(TICK)) : { users: {} }
    const save = () => { if (!peek) fs.writeFileSync(TICK, JSON.stringify(ts), { mode: 0o600 }) }
    if (marks) { // the coach finished with these users: stamp lastRun locally and in their data (the app shows the timer from it)
      const done = []
      for (const sid of users) { const kk = await keys(sid); if (!marks.some((m) => kk.owner.startsWith(m) || canon(m) === canon(sid))) continue
        SID = sid; K = kk; const at = new Date().toISOString(); await put('coach:lastRun', { at, by: host, state: 'done' })
        const u = (ts.users[kk.owner] ||= {}); u.lastRun = at; u.claimed = null; u.markedSig = u.sig
        // absorb the coach's own profile edits from this run so the next tick does not report them as user changes
        const S3 = await load(); u.pf = pfHashes(val(S3, 'profile')); u.seen = at; done.push(kk.owner.slice(0, 8)) }
      save(); console.log(JSON.stringify({ marked: done })); break
    }
    if (!peek) { try { const fd = fs.openSync(LOCK, 'wx'); fs.writeSync(fd, String(Date.now())); fs.closeSync(fd) } catch { const age = Date.now() - fs.statSync(LOCK).mtimeMs; if (age < 120_000) { console.log('{"work":false,"busy":true}'); break } fs.writeFileSync(LOCK, String(Date.now())) } }
    try {
      const now = Date.now(); const work = []; const sentAll = []
      for (const sid of users) {
        SID = sid; const S2 = await load(); const u = (ts.users[K.owner] ||= {}); const short = K.owner.slice(0, 8)
        const remote = val(S2, 'coach:lastRun')?.at; const last = Math.max(u.lastRun ? Date.parse(u.lastRun) : 0, remote ? Date.parse(remote) : 0, u.claimed ? Date.parse(u.claimed) : 0)
        // mechanical reminders run even when the coach itself is skipped; they cost no tokens
        if (!peek) { const r = await runReminders(S2); if (r.sent?.length) sentAll.push(...r.sent.map((x) => `${short}:${x.k}${x.follow ? '+' : ''}`))
          const pr = await peerPushes(S2, u, now).catch(() => []); if (pr.length) sentAll.push(...pr.map((x) => `${short}:${x.k}`)) }
        const chat = chatPending(S2).length
        // messages to the coach skip the 10-minute guard (but not a claim made in the last 4 minutes)
        if (now - last < 10 * 60_000 && !(chat && now - (u.claimed ? Date.parse(u.claimed) : 0) > 4 * 60_000)) continue // another bot (or this one) handled this user less than 10 minutes ago
        const since = u.seen || new Date(now - 20 * 60_000).toISOString()
        const changed = [...new Set(Object.entries(S2.state).filter(([k, e]) => !QUIET(k) && e.t > since && e.v !== undefined).map(([k]) => k.replace(/^(day|body|plan|exp|blob|cmsg):.*/, '$1').replace(/^cmsg$/, 'chat')))]
        // only count changes the user made (the coach's own writes are tagged d:'coach')
        const userChanged = changed.filter((k) => !coachWrite(S2, k, since))
        const pend = { meals: Object.keys(S2.state).filter((k) => k.startsWith('day:') && S2.state[k].v).reduce((a, k) => a + (S2.state[k].v.meals || []).filter((m) => m.status === 'pending').length, 0), unverified: unverifiedOf(S2, 7).length, blobs: Object.keys(S2.state).filter((k) => k.startsWith('blob:') && S2.state[k].v && S2.state[k].v.drive?.status !== 'done').length }
        // which profile fields changed since the last tick (only short hashes are kept on the box, never values)
        // the latest profile write being the coach's (profile-patch) is not a user change: absorb it without reporting
        const ph = pfHashes(val(S2, 'profile')); const byCoach = S2.state.profile?.d === 'coach'; const pchg = u.pf && !byCoach ? PF.filter((k) => u.pf[k] !== ph[k]) : []
        if (!peek) { u.pf = ph; if (pchg.length) await addAdapt(S2, [{ at: new Date(now).toISOString(), type: 'profile', what: pchg.join(','), why: coachWrite(S2, 'profile', since) ? 'coach edited the profile' : 'user edited the profile: re-plan targets/plan/reminders' }]) }
        u.seen = new Date(now).toISOString()
        const media = (await chatMediaOf(S2).catch(() => ({ items: [] }))).items.length
        const sig = `${pend.meals}/${pend.unverified}/${pend.blobs}/${media}`
        if (!userChanged.length && !pend.meals && !pend.unverified && !chat && !media) continue
        // the same leftovers the coach already looked at: only retry every 2 hours
        if (!userChanged.length && !chat && sig === u.markedSig && now - (u.lastRun ? Date.parse(u.lastRun) : 0) < 2 * 3600_000) continue
        const name = (val(S2, 'profile')?.name || '').split(' ')[0] || null
        work.push({ u: short, name, changed: userChanged, ...(pchg.length ? { profile: pchg } : {}), ...(chat ? { chat } : {}), ...(media ? { media } : {}), ...Object.fromEntries(Object.entries(pend).filter(([, v]) => v)), active: !!val(S2, 'train:active') })
        if (!peek) { u.claimed = new Date(now).toISOString(); u.sig = sig; await put('coach:lastRun', { at: u.claimed, by: host, state: 'claimed' }) }
      }
      save()
      const o = work.length ? { work: true, users: work } : { work: false }; if (sentAll.length) o.sent = sentAll; if (newUsers.length) o.newUsers = newUsers
      console.log(JSON.stringify(o))
    } finally { if (!peek) fs.rmSync(LOCK, { force: true }) }
    break
  }
  default:
    console.log(`Usage: node coach.mjs <cmd> [--sid FIT-…]\n  keys | dump | get <key> | put <key> <json|@file> | del <key>\n  pending | export-blob <id> <out.jpg> [--thumb] | import-image <file> --kind body|food|scan --date YYYY-MM-DD [--pose front] [--drive-id ID --drive-link URL]\n  mark-drive <blobId> <driveFileId> <link> | meal-update <date> <mealId> <json>\n  note <title> <body> [--kind tip|plan|win|warn] | plan <date> <json|@file> | profile-patch <json>\n  summary [--date] | push <title> <body> [--url #/x] | remind [--dry] | compact [--dry] | gc-blobs [--dry] | purge --yes | new-id\n  unverified [--days 21] | verify <mealId|gymId|snap:DATE> [json] | location-log [days] | patterns [--save] | streaks\n  drive-folders | drive-set <json> | pending-deletions [--purge] | deletion-done <recordId>\n  together | exercises [--q text] [--cat legs|mine] [--custom] [--full] | exercise-add <json> | exercise-del <c-id> | templates\n  pantry [--date] | pantry-use --recipe <id> | pantry-use '[[seedOrItemId, amount]]' | pantry-set <json> | pantry-del <itemId>\n  sessions [days] [--full] | session <id> | remove-photo <mealId|gymId|session:id|snap:DATE> [blobId] [--reason R] [--reject]\n  tip "<text>" [--title T] [--url #/x] [--now] | engagement [days] | habits [--save] | adapt [days] (alias habits-explain) | adapt-set <kind> <HH:MM|off> [--reason R] [--days N] | adapt-set clear\n  chat | chat-reply "<text>" [--mood m] [--react like|dislike] [--quiet] | react <msgId|last> like|dislike [--quiet] | note … [--mood m] [--quiet] | chat-media | export-chat-media <ref> <file> | mark-chat-media <ref> <fileId> <link> | users-scan
  tick [--peek] [--sids A,B] | tick --mark <user…>   (any command: --user <8-char id from tick> instead of --sid)`)
}
