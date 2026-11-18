// here.now → Firestore + S3 migration, as a library so the CLI and the emulator test share one code path.
//
// buildPlan() reads here.now (read-only: list ops, fetch blobs) and returns every Firestore document and every
// media object the migration would write. applyPlan() writes that plan idempotently. Nothing writes to here.now.
//
// Identity: every here.now person is `legacy:<CANONCODE>` (their partner code, which is not secret) until they
// claim their Sync ID in the app. A `resolve(code)` callback swaps in the real uid for people who already claimed,
// so a re-run after a claim does not bring the stand-in back.
import { createHash } from 'node:crypto'
import { keysFor, spaceKeys, decryptJson, decryptBytes, shareCodeOf, canon, canonCode } from './crypto.mjs'

export const COLS = [
  ['day:', 'days'], ['plan:', 'plans'], ['body:', 'snaps'], ['loc:', 'locations'],
  ['session:', 'sessions'], ['blob:', 'media'], ['exp:', 'expenses'], ['nlog:', 'nlogs'],
  ['cmsg:', 'messages'], ['creact:', 'reactions'], ['push:', 'devices'], ['nack:', 'nacks'],
]
export function locate(k) {
  for (const [pre, col] of COLS) if (k.startsWith(pre)) return { col, id: k.slice(pre.length) }
  return { col: 'state', id: k }
}
export const legacyUid = (code) => `legacy:${canonCode(code)}`
export const prettyCode = (code) => { const c = canonCode(code).replace(/^FC/, ''); return `FC-${c.slice(0, 5)}-${c.slice(5)}` }
const recKey = (r) => `${r.createdAt}|${r.id}`
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length < 700 && !id.includes('/') && id !== '.' && id !== '..' && !/^__.*__$/.test(id)
export function hasNestedArray(v, inArray = false) {
  if (Array.isArray(v)) return inArray || v.some((x) => hasNestedArray(x, true))
  if (v && typeof v === 'object') return Object.values(v).some((x) => hasNestedArray(x, false))
  return false
}

// ---------------- media types ----------------
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/webm': 'weba', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/aac': 'aac', 'application/octet-stream': 'bin' }
/** Same sniffing as the app (app/src/lib/media-store.ts), so S3 serves a type browsers will play. */
export function sniff(b) {
  const at = (i, ...xs) => xs.every((x, j) => b[i + j] === x)
  const ascii = (i, n) => Buffer.from(b.slice(i, i + n)).toString('latin1')
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp'
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return /V_VP8|V_VP9|V_AV1|V_MPEG4/.test(ascii(0, Math.min(b.length, 4096))) ? 'video/webm' : 'audio/webm'
  if (ascii(4, 4) === 'ftyp') return /M4A|M4B/.test(ascii(8, 4)) ? 'audio/mp4' : 'video/mp4'
  if (ascii(0, 4) === 'OggS') return 'audio/ogg'
  if (at(0, 0xff, 0xf1) || at(0, 0xff, 0xf9)) return 'audio/aac'
  return 'application/octet-stream'
}
/** Pick the stored type: the declared mime (without codecs) when we know it, else what the bytes say. */
export function mediaType(declared, bytes, kind) {
  const base = String(declared || '').split(';')[0].trim().toLowerCase()
  const sniffed = bytes ? sniff(bytes) : 'application/octet-stream'
  let type = EXT[base] && base !== 'application/octet-stream' ? base : sniffed
  // A voice note recorded as webm/mp4 must be served as audio, a video as video.
  if (kind === 'voice' && type.startsWith('video/')) type = type.replace('video/', 'audio/')
  if (kind === 'video' && type.startsWith('audio/')) type = type.replace('audio/', 'video/')
  return { type, ext: EXT[type] || 'bin' }
}
/** Deterministic S3 key, so a re-run overwrites the same object instead of making a copy. */
function mediaKey(prefix, chunks, suffix = '') {
  const h = createHash('sha256').update(chunks.join(',')).digest('hex').slice(0, 20)
  return `${prefix}/lg-${h}${suffix}`
}

// ---------------- reading here.now ----------------
export function indexOps(ops) {
  const byOwner = new Map()
  for (const r of ops) {
    const o = r?.data?.o; if (!o) continue
    if (!byOwner.has(o)) byOwner.set(o, [])
    byOwner.get(o).push(r)
  }
  return byOwner
}
async function readSpace(idx, keys) {
  const out = {}
  for (const r of idx.get(keys.owner) || []) {
    try {
      const p = await decryptJson(keys.key, r.data.e)
      const t = recKey(r)
      if (!out[p.k] || t > out[p.k].t) out[p.k] = { v: p.v, t, at: r.createdAt }
    } catch { /* another key */ }
  }
  // the newest write wins; a null newest write means it was deleted
  return Object.fromEntries(Object.entries(out).filter(([, e]) => e.v != null))
}

/**
 * @param {{ ops: any[], getBlob: (id: string) => Promise<any|null> }} source  here.now reader
 * @param {string[]} sids  Sync IDs to migrate
 * @param {{ resolve?: (code: string) => string }} opts
 */
export async function buildPlan(source, sids, opts = {}) {
  const resolve = opts.resolve || ((code) => legacyUid(code))
  const idx = indexOps(source.ops)
  const plan = { docs: [], media: [], users: [], skipped: [], counts: {} }
  const count = (k, n = 1) => { plan.counts[k] = (plan.counts[k] || 0) + n }
  const doc = (path, data, mode) => { plan.docs.push({ path, data, mode }); count(`docs.${mode}`) }
  const media = (key, chunks, keys, declared, kind, label) => {
    if (!plan.media.some((m) => m.key === key)) { plan.media.push({ key, chunks, keys, declared, kind, label }); count(`media.${label}`); count('media.chunks', chunks.length) }
    return key
  }
  const keyCache = new Map()
  const space = async (label, secret) => {
    const id = `${label}:${canonCode(secret)}`
    if (!keyCache.has(id)) keyCache.set(id, spaceKeys(label, secret))
    return keyCache.get(id)
  }
  const doneSpaces = new Set()
  const once = (id) => { if (doneSpaces.has(id)) return false; doneSpaces.add(id); return true }

  // HD avatars live as chunks under the owner's card key. Same object for the card and every share of that person.
  const avatar = async (code, hd) => {
    if (!hd?.chunks?.length) return hd
    const keys = await space('card', code)
    const key = media(mediaKey(`shared/cards/${canonCode(code)}/avatar`, hd.chunks, '.jpg'), hd.chunks, keys, 'image/jpeg', 'image', 'avatar')
    return { ...hd, chunks: [key] }
  }
  const share = async (v) => (v?.avatarHd && v.code ? { ...v, avatarHd: await avatar(v.code, v.avatarHd) } : v)
  /** Media inside a message or memory: chunks under the space key → one S3 object with the right type. */
  const moveMedia = async (m, keys, prefix, label) => {
    if (!m?.chunks?.length) return m
    const key = media(mediaKey(prefix, m.chunks), m.chunks, keys, m.mime, m.kind, label)
    return { ...m, chunks: [key] }
  }
  const putDoc = (path, data, mode) => {
    const id = path.split('/').pop()
    if (!validId(id)) { plan.skipped.push({ path, why: 'invalid document id' }); count('skipped'); return }
    if (hasNestedArray(data)) { plan.skipped.push({ path, why: 'nested arrays are not allowed in Firestore' }); count('skipped'); return }
    doc(path, data, mode)
  }
  const dmThread = async (a, b) => {
    const [x, y] = [canonCode(a), canonCode(b)].sort()
    const secret = `DM${x}${y}`
    if (!once(`dm:${secret}`)) return
    const keys = await space('dm', secret)
    const e = await readSpace(idx, keys)
    if (!Object.keys(e).length) return
    const tid = `DM_${x}_${y}`
    count('threads')
    putDoc(`threads/${tid}`, { memberUids: [resolve(x), resolve(y)], codes: [x, y], kind: 'dm', createdAt: Object.values(e).map((z) => z.at).sort()[0] || new Date().toISOString() }, 'parent')
    for (const [k, { v }] of Object.entries(e)) {
      if (k.startsWith('m:')) {
        const msg = { ...v }
        if (msg.media) msg.media = await moveMedia(msg.media, keys, `shared/threads/${tid}/media`, `chat-${msg.media.kind || 'image'}`)
        putDoc(`threads/${tid}/messages/${k.slice(2)}`, { ...msg, uid: resolve(msg.from || x) }, 'create'); count('messages')
      } else if (k.startsWith('read:')) {
        putDoc(`threads/${tid}/reads/${k.slice(5)}`, { at: v, uid: resolve(k.slice(5)) }, 'upsert')
      } else if (k.startsWith('mem:')) {
        const photos = await Promise.all((v.photos || []).map((p) => moveMedia(p, keys, `shared/threads/${tid}/media`, 'memory-photo')))
        putDoc(`threads/${tid}/memories/${k.slice(4)}`, { ...v, photos, id: k.slice(4), uid: resolve(v.by || x) }, 'create'); count('memories')
      } else if (k.startsWith('drive:')) {
        putDoc(`threads/${tid}/drive/${k.slice(6)}`, { ...v }, 'upsert')
      }
    }
  }

  const people = []
  for (const sid of [...new Set(sids.map((s) => canon(s)))]) {
    const { owner, key } = await keysFor(sid)
    const state = await readSpace(idx, { owner, key })
    const code = await shareCodeOf(sid)
    people.push({ sid, code, state, key, profile: state.profile?.v || null })
  }
  const migratingCodes = new Set(people.map((p) => canonCode(p.code)))

  for (const p of people) {
    const C = canonCode(p.code)
    const lid = legacyUid(C)
    const keys = Object.keys(p.state)
    plan.users.push({ code: C, keys: keys.length, onboarded: !!p.profile?.onboarded })
    // private data under legacy/{SID}; the app copies it into users/{uid} when they claim
    putDoc(`legacy/${p.sid}`, { code: prettyCode(C), profile: p.profile, uid: lid, migratedAt: new Date().toISOString() }, 'legacy-root')
    for (const [k, e] of Object.entries(p.state)) {
      if (k === 'profile') continue
      const where = locate(k)
      let value = e.v
      if (where.col === 'media' && value?.chunks?.length) {
        const prefix = `users/legacy-${C}/media`
        const full = media(mediaKey(prefix, value.chunks, ''), value.chunks, { key: p.key }, value.mime || 'image/jpeg', value.kind === 'video' ? 'video' : 'image', 'user-photo')
        const thumb = value.thumb?.length ? media(mediaKey(prefix, value.thumb, '-t'), value.thumb, { key: p.key }, 'image/jpeg', 'image', 'user-thumb') : full
        value = { ...value, chunks: [full], thumb: [thumb] }
      }
      putDoc(`legacy/${p.sid}/${where.col}/${where.id}`, { value, updatedAt: e.at, by: 'migration' }, 'legacy')
      count('userKeys')
    }

    // public card
    if (once(`card:${C}`)) {
      const ce = await readSpace(idx, await space('card', C))
      const card = ce.card?.v || { code: prettyCode(C), name: p.profile?.name || 'Me', sex: p.profile?.sex || null, coachName: p.profile?.coachName || null, at: new Date().toISOString() }
      putDoc(`cards/${C}`, { ...(await share(card)), code: card.code || prettyCode(C), uid: resolve(C) }, 'owned')
    }
    // inbox requests addressed to me
    const peers = new Set()
    if (once(`inbox:${C}`)) {
      const ie = await readSpace(idx, await space('inbox', C))
      for (const [k, { v }] of Object.entries(ie)) {
        if (!k.startsWith('req:')) continue
        const from = canonCode(k.slice(4)); peers.add(from)
        putDoc(`inboxes/${C}/requests/${from}`, { ...v, from: v.from || prettyCode(from), fromUid: resolve(from) }, 'create'); count('requests')
      }
    }
    // couple circle
    const pc = p.profile?.couple?.code
    if (pc) {
      const other = canonCode(pc); peers.add(other)
      const [a, b] = [C, other].sort()
      if (once(`couple:${a}${b}`)) {
        const e = await readSpace(idx, await space('circle', `COUPLE${a}${b}`))
        putDoc(`couples/${a}_${b}`, { codes: [a, b], memberUids: [resolve(a), resolve(b)], createdAt: p.profile.couple.since || new Date().toISOString() }, 'parent')
        for (const [k, { v }] of Object.entries(e)) if (k.startsWith('share:')) putDoc(`couples/${a}_${b}/shares/${canonCode(k.slice(6))}`, { ...(await share(v)), uid: resolve(k.slice(6)), code: v.code || k.slice(6), canon: canonCode(k.slice(6)), deleted: false }, 'owned')
        count('couples')
      }
    }
    // family circle: meta, shares, memories (family photos)
    const fc = p.profile?.family?.code
    if (fc) {
      const F = canonCode(fc)
      const keysF = await space('circle', fc)
      const e = await readSpace(idx, keysF)
      const codes = Object.entries(e).filter(([k]) => k.startsWith('share:')).map(([k]) => canonCode(k.slice(6)))
      codes.forEach((x) => peers.add(x))
      if (once(`family:${F}`)) {
        const owner = people.find((q) => canonCode(q.profile?.family?.code || '') === F && q.profile?.family?.owner)
        const members = [...new Set([...codes, ...people.filter((q) => canonCode(q.profile?.family?.code || '') === F).map((q) => canonCode(q.code))])]
        putDoc(`families/${F}`, { name: e.meta?.v?.name || p.profile.family.name || 'Family', createdAt: e.meta?.v?.createdAt || p.profile.family.joined || new Date().toISOString(), ownerUid: owner ? resolve(owner.code) : null, memberUids: members.map(resolve), kickedUids: [], size: members.length }, 'parent')
        for (const [k, { v }] of Object.entries(e)) {
          if (k.startsWith('share:')) putDoc(`families/${F}/shares/${canonCode(k.slice(6))}`, { ...(await share(v)), uid: resolve(k.slice(6)), code: v.code || k.slice(6), canon: canonCode(k.slice(6)), deleted: false }, 'owned')
          else if (k.startsWith('mem:')) {
            const photos = await Promise.all((v.photos || []).map((ph) => moveMedia(ph, keysF, `shared/families/${F}/media`, 'family-photo')))
            putDoc(`families/${F}/memories/${k.slice(4)}`, { ...v, photos, id: k.slice(4), uid: resolve(v.by || C) }, 'create'); count('memories')
          }
        }
        count('families')
      }
    }
    // groups
    for (const g of p.profile?.groups || []) {
      const G = canonCode(g.code)
      const e = await readSpace(idx, await space('group', g.code))
      const shareCodes = Object.entries(e).filter(([k]) => k.startsWith('share:')).map(([k]) => canonCode(k.slice(6)))
      const roles = Object.entries(e).filter(([k]) => k.startsWith('role:')).map(([k, { v }]) => ({ c: canonCode(k.slice(5)), v }))
      ;[...shareCodes, ...roles.map((r) => r.c)].forEach((x) => peers.add(x))
      if (!once(`group:${G}`) || !e.meta) continue
      const meta = e.meta.v
      const kicked = roles.filter((r) => r.v?.kicked).map((r) => r.c)
      const members = [...new Set([...shareCodes, ...roles.filter((r) => !r.v?.kicked).map((r) => r.c)])].filter((x) => !kicked.includes(x))
      const admins = [...new Set([...roles.filter((r) => r.v?.admin && !r.v?.kicked).map((r) => r.c), ...(meta.by ? [canonCode(meta.by)] : [])])]
      putDoc(`groups/${G}`, { name: meta.name || g.name || 'Group', desc: meta.desc || '', tier: meta.tier || 'C', icon: meta.icon || 'squad', by: meta.by || '', createdAt: meta.createdAt || g.joined || new Date().toISOString(), ownerUid: meta.by ? resolve(meta.by) : null, memberUids: members.map(resolve), adminUids: admins.map(resolve), kickedUids: kicked.map(resolve), size: members.length, image: e.image?.v ?? null }, 'parent')
      for (const x of shareCodes) putDoc(`groups/${G}/shares/${x}`, { ...(await share(e[`share:${x}`]?.v || Object.entries(e).find(([k]) => k.startsWith('share:') && canonCode(k.slice(6)) === x)[1].v)), uid: resolve(x), canon: x, deleted: false }, 'owned')
      for (const r of roles) putDoc(`groups/${G}/roles/${r.c}`, { ...r.v, uid: resolve(r.c), canon: r.c, at: r.v?.at || new Date().toISOString() }, 'owned')
      count('groups')
    }
    // person-to-person chats with everyone I'm connected to
    peers.delete(C)
    for (const peer of peers) await dmThread(C, peer)
  }
  plan.counts.people = people.length
  plan.counts.migratingCodes = migratingCodes.size
  return plan
}

// ---------------- writing ----------------
/**
 * @param plan  from buildPlan
 * @param {{ db: FirebaseFirestore.Firestore, FieldValue: any, getBlob: Function, putObject: (key, bytes, type) => Promise<void>, hasObject?: (key) => Promise<boolean>, log?: Function }} sink
 */
export async function applyPlan(plan, sink) {
  const { db, FieldValue } = sink
  const log = sink.log || (() => {})
  const out = { written: 0, unchanged: 0, kept: 0, ledgerSkip: 0, media: 0, mediaSkip: 0, mediaFail: 0, claimedSkip: 0, errors: [] }
  // already-claimed accounts: their private data was copied at claim time, never overwrite it
  const claimed = new Set()
  for (const d of plan.docs.filter((x) => x.mode === 'legacy-root')) {
    const s = await db.doc(d.path).get()
    if (s.exists && s.data().claimedBy) claimed.add(d.path)
  }
  // media first, so documents never point at a missing object (4 at a time)
  const queue = [...plan.media]
  const worker = async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      try {
        if (sink.hasObject && await sink.hasObject(m.key)) { out.mediaSkip++; continue }
        const parts = []
        for (const id of m.chunks) {
          const rec = await sink.getBlob(id)
          if (!rec) throw new Error(`blob ${String(id).slice(0, 6)}… missing on here.now`)
          parts.push(Buffer.from(await decryptBytes(m.keys.key, rec.data.e)))
        }
        const bytes = Buffer.concat(parts)
        const { type } = mediaType(m.declared, bytes, m.kind)
        await sink.putObject(m.key, bytes, type)
        out.media++
      } catch (e) { out.mediaFail++; out.errors.push(`${m.label} ${m.key.split('/').slice(0, 3).join('/')}: ${e.message}`) }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  const ledger = (path) => db.doc(`meta/migration/written/${createHash('sha256').update(path).digest('hex').slice(0, 40)}`)
  for (const d of plan.docs) {
    try {
      const ref = db.doc(d.path)
      const root = d.path.split('/').slice(0, 2).join('/')
      if ((d.mode === 'legacy' || d.mode === 'legacy-root') && claimed.has(root)) { out.claimedSkip++; continue }
      if (d.mode === 'legacy' || d.mode === 'legacy-root' || d.mode === 'upsert') {
        // unchanged since the last run: no write at all
        const cur = await ref.get()
        if (cur.exists && sameFields(cur.data(), d.data, d.mode === 'legacy' ? [] : ['migratedAt'], d.mode === 'legacy')) { out.unchanged++; continue }
      }
      if (d.mode === 'legacy') { await ref.set(d.data); out.written++; continue }
      if (d.mode === 'legacy-root') { await ref.set(d.data, { merge: true }); out.written++; continue }
      if (d.mode === 'create') {
        // write once: if a person deleted a migrated message or memory, a re-run must not bring it back
        const l = ledger(d.path)
        if ((await l.get()).exists) { out.ledgerSkip++; continue }
        if (!(await ref.get()).exists) { await ref.set(d.data); out.written++ } else out.kept++
        await l.set({ path: d.path, at: new Date().toISOString() })
        continue
      }
      if (d.mode === 'upsert') { await ref.set(d.data, { merge: true }); out.written++; continue }
      const cur = await ref.get()
      if (d.mode === 'owned') {
        // a card/share/role that a real (claimed) account has written since stays theirs
        if (cur.exists && cur.data().uid && !String(cur.data().uid).startsWith('legacy:')) { out.kept++; continue }
        if (cur.exists && sameFields(cur.data(), d.data, [], false)) { out.unchanged++; continue }
        await ref.set(d.data, { merge: true }); out.written++; continue
      }
      if (d.mode === 'parent') {
        if (!cur.exists) { await ref.set(d.data); out.written++; continue }
        // the space already exists (another account or a re-run): only add members, keep what people changed
        const have = cur.data()
        const kicked = new Set([...(have.kickedUids || []), ...(d.data.kickedUids || [])])
        const members = [...new Set([...(have.memberUids || []), ...(d.data.memberUids || [])])].filter((u) => !kicked.has(u))
        const patch = { memberUids: members }
        if ('size' in have || 'size' in d.data) patch.size = members.length
        if (d.data.adminUids) patch.adminUids = [...new Set([...(have.adminUids || []), ...d.data.adminUids])]
        if (d.data.kickedUids) patch.kickedUids = [...kicked]
        if (!have.ownerUid && d.data.ownerUid) patch.ownerUid = d.data.ownerUid
        if (sameFields(have, patch, [], false)) { out.unchanged++; continue }
        await ref.update(patch); out.written++; continue
      }
      throw new Error(`unknown mode ${d.mode}`)
    } catch (e) { out.errors.push(`${safePath(d.path)}: ${e.message}`) }
  }
  log(out)
  return out
}

/** Real uid for anyone who already claimed: users/{uid}.legacyCode → uid. */
const stable = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x))
/** Existing doc already holds these fields (exact: and nothing else). */
function sameFields(have, want, ignore, exact) {
  const keys = Object.keys(want).filter((k) => !ignore.includes(k) && want[k] !== undefined)
  if (exact && Object.keys(have).length !== keys.length) return false
  return keys.every((k) => stable(have[k]) === stable(want[k]))
}
/** Path for logs: never shows the Sync ID under legacy/. */
const safePath = (p) => (p.startsWith('legacy/') ? 'legacy/…' : p.split('/').slice(0, 2).join('/') + '…')

export async function claimedResolver(db, codes) {
  const map = new Map()
  const list = [...new Set(codes.map((c) => canonCode(c)))].filter(Boolean)
  for (let i = 0; i < list.length; i += 30) {
    const qs = await db.collection('users').where('legacyCode', 'in', list.slice(i, i + 30)).get()
    for (const d of qs.docs) map.set(d.data().legacyCode, d.id)
  }
  return (code) => map.get(canonCode(code)) || legacyUid(code)
}

/** Every stand-in code the plan refers to. */
export function legacyCodes(plan) {
  const out = new Set()
  const add = (u) => { if (typeof u === 'string' && u.startsWith('legacy:')) out.add(u.slice(7)) }
  for (const d of plan.docs) for (const f of ['uid', 'fromUid', 'ownerUid', 'memberUids', 'adminUids', 'kickedUids']) [].concat(d.data?.[f] ?? []).forEach(add)
  return [...out]
}
/** Swap stand-ins for real uids (people who claimed since the last run). Private legacy/ docs keep their stand-in. */
export function remapPlan(plan, resolve) {
  const one = (u) => (typeof u === 'string' && u.startsWith('legacy:') ? resolve(u.slice(7)) : u)
  for (const d of plan.docs) {
    if (d.mode === 'legacy' || d.mode === 'legacy-root') continue
    for (const f of ['uid', 'fromUid', 'ownerUid']) if (typeof d.data[f] === 'string') d.data[f] = one(d.data[f])
    for (const f of ['memberUids', 'adminUids', 'kickedUids']) if (Array.isArray(d.data[f])) d.data[f] = [...new Set(d.data[f].map(one))]
  }
  return plan
}

/** Public read of the old site's Site Data (the old app read it the same way, no key needed). */
export function publicSource(origin = process.env.HERENOW_ORIGIN || 'https://blissful-sonnet-qjq8.here.now') {
  const base = `${origin.replace(/\/$/, '')}/.herenow/data`
  return {
    async listOps() {
      const recs = []; let cursor = null
      for (let page = 0; page < 1000; page++) {
        const res = await fetch(`${base}/ops?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
        if (!res.ok) throw new Error(`here.now ops ${res.status}`)
        const j = await res.json()
        recs.push(...(j.records || [])); cursor = j.nextCursor
        if (!cursor) break
      }
      return recs
    },
    async getBlob(id) {
      const res = await fetch(`${base}/blobs/${encodeURIComponent(id)}`)
      return res.ok ? (await res.json()).record : null
    },
  }
}
