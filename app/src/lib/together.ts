// Couples & family mode.
// Nothing here ever shares a login. Each user has a one-way partner code (FC-XXXXX-XXXXX). Shared data lives in
// Firestore: cards, inboxes, couples, families. Every member writes one `share:<code>` built only from the fields
// their privacy toggles allow, and security rules reject anything those toggles turned off.
import { useSyncExternalStore } from 'react'
import { store } from './store'
import { canonCode, prettyShareCode, validShareCode, validSyncId, shareCode, newFamilyCode, validFamilyCode, prettyFamilyCode, findCode } from './crypto'
import { K, today, sumMacros, PRIVACY_DEFAULT, type BodyDay, type DayLog, type DayPlan, type LocDay, type Privacy, type Profile } from './model'
import { addDays, autoTargets, calString, coupleAllowed, currentLoc, mealV, weekScore } from './logic'
import { streaksNow } from './live'
import { loadImage } from './hooks'
import { normalizePoints, pointsSig, pointsSummary, type PointsConfig, type PointsInput, type PointsSummary } from './points'
import { bindSpaceEmit, putSpace, putSpaceBytes, rescanSpace, scan, space, spaceBlobUrl, spaceSync as spaceSyncRaw, type Space } from './spaces'

export { putSpace, putSpaceBytes, rescanSpace, scan, space, spaceBlobUrl, type Space }
export const spaceSync = spaceSyncRaw

/** A high-resolution avatar stored as encrypted chunks in the `blobs` collection under the owner's card key (512 px). */
export interface HdRef { chunks: string[]; w: number; h: number; src: string }
export interface Card { code: string; name: string; sex?: 'male' | 'female'; avatar?: string; avatarHd?: HdRef; coachName?: string; at: string }
export interface Share {
  v: 1; code: string; name: string; sex?: 'male' | 'female'; avatar?: string; avatarHd?: HdRef; coachName?: string; at: string; date: string
  shares: Privacy
  streaks?: { gym: { days: number; alive: boolean; atRisk: boolean; best: number; doneToday: boolean }; snap: { days: number; best: number; doneToday: boolean }; food: { weeks: number; best: number; atRisk: boolean }; week: { start: string; gym: number; snap: number; food: number; score: number } }
  gym?: { cal: string; week: number; active: boolean; since?: string; title?: string; place?: string }
  food?: { kcal: number; target: number; protein: number; proteinTarget: number; meals: { t: string; k?: number; v: string; s: string }[] }
  snaps?: { last?: string; thumb?: string; hd?: HdRef; count: number }
  weight?: { now?: number; start?: number; change?: number }
  location?: { now?: string; since?: string }
  /** Points with this space's config. Always shared: it's what the space competes on. */
  points?: PointsSummary
  /** Food photos from the last week, keyed by meal id. Only when "Food photos" is on for this space. */
  foodPics?: Record<string, SharedPic>
  /** One body snap per day from the last week, keyed by date. Only when "Daily snaps" is on for this space. */
  snapPics?: Record<string, SharedPic>
}
export interface SharedPic { d: string; t?: string; k?: number; v?: string; img: HdRef }
export interface Req { from: string; name: string; sex?: 'male' | 'female'; type: 'couple'; at: string; points?: PointsConfig }

let version = 0
const listeners = new Set<() => void>()
const emit = () => { version++; listeners.forEach((f) => f()) }
bindSpaceEmit(emit)
export const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const val = <T,>(sp: Space | undefined, k: string) => (sp?.entries[k]?.v ?? undefined) as T | undefined
export async function cardSpace(code: string) { return space('card', code) }

// ---------------- identity ----------------
let myCode: string | null = null
let codeFor: string | null = null
export async function getMyCode() {
  if (!store.syncId) return null
  const raw = store.accountCode || store.get<Profile>(K.profile)?.code
  if (!raw) return null
  const pretty = prettyShareCode(raw)
  if (codeFor !== store.syncId || myCode !== pretty) { myCode = pretty; codeFor = store.syncId }
  return myCode
}
const prof = () => store.get<Profile>(K.profile)
const coupleSecret = (a: string, b: string) => 'COUPLE' + [canonCode(a), canonCode(b)].sort().join('')
export function partnerCodeFrom(input: string): Promise<string | null> | string | null {
  const s = input.trim()
  const c = canonCode(s)
  // "FC" + 10 chars is also 12 chars, the length of a bare Sync ID, so the FIT/FC prefix decides first.
  if (c.startsWith('FIT') && validSyncId(s)) return shareCode(s)
  if (c.startsWith('FC') && validShareCode(s)) return prettyShareCode(s)
  if (validSyncId(s)) return shareCode(s)
  if (validShareCode(s)) return prettyShareCode(s)
  return null
}

// ---------------- images → tiny data URLs ----------------
const thumbs = new Map<string, string>()
async function tinyImage(id: string | undefined, px: number, q = 0.7) {
  if (!id) return undefined
  const key = `${id}:${px}`; if (thumbs.has(key)) return thumbs.get(key)
  try {
    const url = await loadImage(id, 'thumb'); if (!url) return undefined
    const img = new Image(); img.src = url; await img.decode()
    const s = Math.min(1, px / Math.max(img.width, img.height)); const c = document.createElement('canvas')
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const d = c.toDataURL('image/jpeg', q); thumbs.set(key, d); return d
  } catch { return undefined }
}

// ---------------- what I share ----------------
/** Publish my avatar at 512 px under my card key once per avatar (cached in localStorage). */
async function hdAvatar(p: Profile, code: string): Promise<HdRef | undefined> {
  if (!p.avatar) return undefined
  const lk = `fc.avhd.${code}`; try { const c = JSON.parse(localStorage.getItem(lk) || 'null') as HdRef | null; if (c && c.src === p.avatar) return c } catch { /* ignore */ }
  try {
    const url = await loadImage(p.avatar, 'full'); if (!url) return undefined
    const img = new Image(); img.src = url; await img.decode()
    const s = Math.min(1, 512 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
    const ctx = c.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, c.width, c.height)
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.86))
    const chunks = await putSpaceBytes(await space('card', code), new Uint8Array(await blob.arrayBuffer()))
    const ref: HdRef = { chunks, w: c.width, h: c.height, src: p.avatar }; localStorage.setItem(lk, JSON.stringify(ref)); return ref
  } catch { return undefined }
}
export type Mode = 'couple' | 'family' | 'group'
/** What I share: the app default for the kind of space, my own default for it, then my override for this one space. */
export function privacyOf(p: Profile | undefined, mode: Mode, spaceId?: string): Privacy { return { ...PRIVACY_DEFAULT[mode], ...(p?.privacy?.[mode] || {}), ...(spaceId ? p?.privacy?.spaces?.[spaceId] || {} : {}) } }
export function spaceOverride(p: Profile | undefined, spaceId: string): Partial<Privacy> { return p?.privacy?.spaces?.[spaceId] || {} }
/** My verified data in the shape the points engine reads. */
export function localPointsInput(p: Profile): PointsInput {
  const t = today()
  const base = p.targets?.kcal ?? autoTargets(p).kcal
  return {
    today: t, start: p.startDate && p.startDate <= t ? p.startDate : t,
    day: (d) => store.get<DayLog>(K.day(d)), body: (d) => store.get<BodyDay>(K.body(d)),
    kcalTarget: (d) => store.get<DayPlan>(K.plan(d))?.targets?.kcal ?? base,
    sessions: store.keysWithPrefix('session:').map((k) => store.get<{ date?: string; place?: string; endedAt?: string; verified?: boolean; rejected?: boolean }>(k)!).filter(Boolean),
  }
}
const ptsCache = new Map<string, { v: number; s: PointsSummary }>()
/** My points under a space's config (local, always fresh). */
export function myPoints(p: Profile | undefined, cfg: PointsConfig | undefined): PointsSummary | null {
  if (!p) return null
  const c = normalizePoints(cfg); const key = pointsSig(c) + today()
  const hit = ptsCache.get(key); if (hit && hit.v === store.getVersion()) return hit.s
  const s = pointsSummary(localPointsInput(p), c); ptsCache.set(key, { v: store.getVersion(), s }); return s
}
export const spacePoints = (sp: Space | undefined) => normalizePoints(val(sp, 'points'))
/** Everything I'd share under a privacy setting, without images (sync, also used for "my" side of the couple view). */
export function shareCore(p: Profile, code: string, pr: Privacy, cfg?: PointsConfig): Share {
  const t = today()
  const base = p.targets?.kcal ?? autoTargets(p).kcal
  const kcalT = (d: string) => store.get<DayPlan>(K.plan(d))?.targets?.kcal ?? base
  const day = store.get<DayLog>(K.day(t))
  const out: Share = { v: 1, code, name: p.name || 'Me', sex: p.sex, coachName: p.coachName, at: new Date().toISOString(), date: t, shares: pr }
  const st = streaksNow(p)
  const pts = myPoints(p, cfg)
  if (pts) out.points = pts
  if (pr.streaks) {
    // `week.score` mirrors this space's Points so older readers (and the coach API) rank the same way
    const ws = weekScore({ today: t, start: t, day: (d) => store.get<DayLog>(K.day(d)), body: (d) => store.get<BodyDay>(K.body(d)), kcalTarget: kcalT })
    out.streaks = { gym: { days: st.gym.days, alive: st.gym.alive, atRisk: st.gym.atRisk, best: st.gym.best, doneToday: st.gym.doneToday }, snap: { days: st.snap.days, best: st.snap.best, doneToday: st.snap.doneToday }, food: { weeks: st.food.weeks, best: st.food.best, atRisk: st.food.atRisk }, week: { ...ws, score: pts?.total ?? pts?.week ?? 0 } }
  }
  if (pr.gym) { const cal = calString(st.gym.cal, t); const act = store.get<{ id: string; startedAt: string } | null>(K.active); const ses = act ? store.get<{ title?: string; place?: string }>(K.session(act.id)) : undefined
    out.gym = { cal, week: [...cal.slice(-7)].filter((c) => c === 'v').length, active: !!act || !!(day?.gym ?? []).find((g) => !g.endedAt && Date.now() - new Date(g.at).getTime() < 4 * 3600_000), ...(act ? { since: act.startedAt, title: ses?.title, place: ses?.place } : {}) } }
  if (pr.food) {
    const m = sumMacros(day?.meals ?? []); const tp = store.get<DayPlan>(K.plan(t))?.targets
    out.food = { kcal: Math.round(m.kcal), target: tp?.kcal ?? base, protein: Math.round(m.protein), proteinTarget: tp?.protein ?? p.targets?.protein ?? autoTargets(p).protein, meals: (day?.meals ?? []).slice(-8).map((x) => ({ t: x.title.slice(0, 40), k: x.kcal, v: mealV(x), s: x.slot ?? '' })) }
  }
  const bodies = store.keysWithPrefix('body:').map((k) => store.get<BodyDay>(k)!).filter(Boolean)
  if (pr.snaps) { const withPh = bodies.filter((b) => b.photos?.length); const last = withPh[withPh.length - 1]; out.snaps = { last: last?.date, count: withPh.length } }
  if (pr.weight) { const ws = bodies.filter((b) => b.weightKg); const now = ws[ws.length - 1]?.weightKg ?? p.weightKg; const start = ws[0]?.weightKg ?? p.weightKg; out.weight = { now, start, change: now != null && start != null ? Math.round((now - start) * 10) / 10 : undefined } }
  if (pr.location && p.locationOn) { const e = currentLoc(store.get<LocDay>(K.loc(t))); out.location = { now: e?.state, since: e?.at } }
  return out
}
export const ALL_ON: Privacy = { streaks: true, gym: true, food: true, foodPhotos: true, location: true, snaps: true, weight: true }
export async function buildShare(mode: Mode, into?: Space): Promise<Share | null> {
  const p = prof(); const code = await getMyCode(); if (!p || !code) return null
  const pr = privacyOf(p, mode, into?.docId)
  const out = shareCore(p, code, pr, into ? spacePoints(into) : undefined)
  out.avatar = await tinyImage(p.avatar, 96, 0.8); out.avatarHd = await hdAvatar(p, code)
  if (out.snaps) {
    const withPh = store.keysWithPrefix('body:').map((k) => store.get<BodyDay>(k)!).filter((b) => b?.photos?.length)
    const id = withPh[withPh.length - 1]?.photos[0]
    out.snaps.thumb = await tinyImage(id, 120, 0.6)
    if (into && id) out.snaps.hd = await snapHd(id, into)
  }
  if (into) {
    const week = Array.from({ length: 7 }, (_, k) => addDays(today(), -k))
    if (pr.foodPhotos) {
      const pics: Record<string, SharedPic> = {}
      for (const d of week) for (const m of store.get<DayLog>(K.day(d))?.meals ?? []) {
        if (!m.photo || m.photoRemoved || Object.keys(pics).length >= 14) continue
        const img = await snapHd(m.photo, into, 640); if (img) pics[m.id] = { d, t: m.title.slice(0, 40), k: m.kcal, v: mealV(m), img }
      }
      out.foodPics = pics
    }
    if (pr.snaps) {
      const pics: Record<string, SharedPic> = {}
      for (const d of week) { const b = store.get<BodyDay>(K.body(d)); const id = b?.photos?.[0]; if (!id) continue; const img = await snapHd(id, into); if (img) pics[d] = { d, v: b.verified ? 'verified' : b.rejected ? 'rejected' : 'pending', img } }
      out.snapPics = pics
    }
  }
  return out
}
/** A resized copy of one of my photos in the same space as the share (720 px snaps, 640 px food), uploaded once. */
async function snapHd(id: string, sp: Space, px = 720): Promise<HdRef | undefined> {
  const lk = `fc.snaphd.${sp.id}.${id}${px === 720 ? '' : `.${px}`}`
  try { const c = JSON.parse(localStorage.getItem(lk) || 'null') as HdRef | null; if (c?.src === id) return c } catch { /* ignore */ }
  try {
    const url = await loadImage(id, 'full'); if (!url) return undefined
    const img = new Image(); img.src = url; await img.decode()
    const s = Math.min(1, px / Math.max(img.width, img.height)); const c = document.createElement('canvas')
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
    const ctx = c.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, c.width, c.height)
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.86))
    const chunks = await putSpaceBytes(sp, new Uint8Array(await blob.arrayBuffer()))
    const ref: HdRef = { chunks, w: c.width, h: c.height, src: id }
    localStorage.setItem(lk, JSON.stringify(ref))
    return ref
  } catch { return undefined }
}
const sig = (s: unknown) => JSON.stringify(s, (k, v) => (k === 'at' ? undefined : v))

// ---------------- sync loop ----------------
const lastPub: Record<string, { sig: string; at: number }> = {}
function pubCacheKey() { return store.syncId ? `fc.lastpub.${store.syncId}` : null }
function readPubCache(key: string): { sig: string; at: number } | undefined {
  if (lastPub[key]) return lastPub[key]
  const ck = pubCacheKey(); if (!ck) return undefined
  try {
    const all = JSON.parse(localStorage.getItem(ck) || '{}') as Record<string, { sig: string; at: number }>
    if (all[key]) lastPub[key] = all[key]
    return all[key]
  } catch { return undefined }
}
function writePubCache(key: string, entry: { sig: string; at: number }) {
  lastPub[key] = entry
  const ck = pubCacheKey(); if (!ck) return
  try {
    const all = JSON.parse(localStorage.getItem(ck) || '{}') as Record<string, { sig: string; at: number }>
    all[key] = entry
    localStorage.setItem(ck, JSON.stringify(all))
  } catch { /* ignore */ }
}
export async function publish(sp: Space, k: string, v: unknown, minGapMs = 120_000, force = false) {
  const key = sp.id + k
  const s = sig(v); const l = readPubCache(key)
  const remote = val<unknown>(sp, k)
  if (!force && remote && sig(remote) === s) { writePubCache(key, { sig: s, at: Date.now() }); return }
  if (!force && l && (l.sig === s || Date.now() - l.at < minGapMs)) return
  await putSpace(sp, k, v); writePubCache(key, { sig: s, at: Date.now() })
}
export async function tick(force = false) {
  const p = prof(); const code = await getMyCode(); if (!p?.onboarded || !code) return
  const card = await space('card', code); const inbox = await space('inbox', code)
  const couple = p.couple ? await space('circle', coupleSecret(code, p.couple.code)) : null
  const pcard = p.couple ? await space('card', p.couple.code) : null
  const fam = p.family ? await space('circle', p.family.code) : null
  for (const f of hooks.pre) await f().catch(() => {})
  await scan()
  // public card
  await publish(card, 'card', { code, name: p.name || 'Me', sex: p.sex, coachName: p.coachName, avatar: await tinyImage(p.avatar, 96, 0.8), avatarHd: await hdAvatar(p, code), at: new Date().toISOString() } satisfies Card, 600_000, force)
  // couple: becomes active once the partner's share shows up (they accepted or linked back)
  if (couple && p.couple) {
    const theirs = val<Share | null>(couple, `share:${p.couple.code}`)
    // the couple doc is created on the first share; carry the points either partner picked when linking
    if (!val(couple, 'points') && p.couple.points && val(couple, 'exists')) await putSpace(couple, 'points', normalizePoints(p.couple.points)).catch(() => {})
    if (p.couple.status === 'pending' && theirs) await store.put(K.profile, { ...p, couple: { ...p.couple, status: 'active', name: theirs.name, sex: theirs.sex } })
    const mine = await buildShare('couple', couple); if (mine) await publish(couple, `share:${code}`, mine, 120_000, force)
    void pcard
  }
  if (fam && p.family) { const mine = await buildShare('family', fam); if (mine) await publish(fam, `share:${code}`, mine, 120_000, force) }
  // force reaches the hooks too, so a privacy or points change republishes group shares right away
  for (const f of hooks.post) await f(force).catch(() => {})
}
/** Extension points used by peers.ts (open DM spaces before a scan, check for new kisses/messages after). */
export const hooks: { pre: (() => Promise<void>)[]; post: ((force?: boolean) => Promise<void>)[] } = { pre: [], post: [] }
let timer: number | undefined
let dirtyTimer: number | undefined
let storeUnsub: (() => void) | null = null
let togDirty = true
export function startTogether() {
  ;(globalThis as unknown as { __fcTick: unknown }).__fcTick = tick
  if (timer) return
  const run = () => {
    if (document.visibilityState !== 'visible' || !store.syncId) return
    if (!togDirty) return
    togDirty = false
    void tick().catch(() => { togDirty = true })
  }
  const markDirty = () => {
    togDirty = true
    clearTimeout(dirtyTimer)
    dirtyTimer = window.setTimeout(run, 3000)
  }
  storeUnsub = store.subscribe(markDirty)
  setTimeout(run, 2500)
  timer = window.setInterval(run, 5 * 60_000)
  const onVis = () => { if (document.visibilityState === 'visible' && togDirty) run() }
  document.addEventListener('visibilitychange', onVis)
  store.onClose(() => {
    clearInterval(timer); timer = undefined
    clearTimeout(dirtyTimer); dirtyTimer = undefined
    storeUnsub?.(); storeUnsub = null
    document.removeEventListener('visibilitychange', onVis)
    for (const k of Object.keys(lastPub)) delete lastPub[k]
    togDirty = true
  })
}

// ---------------- actions ----------------
async function readCard(code: string) { const sp = await space('card', code); await scan(); return val<Card>(sp, 'card') }
export async function linkPartner(input: string, points?: PointsConfig): Promise<{ ok: boolean; msg: string }> {
  const p = prof(); const mine = await getMyCode(); if (!p || !mine) return { ok: false, msg: 'Open your profile first.' }
  const code = await partnerCodeFrom(input)
  if (!code && findCode(input, 'FAM')) return { ok: false, msg: 'That’s a family invite, not a partner code. Use Join family (Home → +).' }
  if (!code && findCode(input, 'GRP')) return { ok: false, msg: 'That’s a group invite, not a partner code. Use Join group (Home → +).' }
  if (!code) return { ok: false, msg: 'That doesn’t look like a partner code (FC-XXXXX-XXXXX) or a Sync ID.' }
  if (code === mine) return { ok: false, msg: 'That’s your own code. Enter your partner’s.' }
  const card = await readCard(code)
  if (!card) return { ok: false, msg: 'We couldn’t find that code yet. Ask your partner to open the app once (Together screen), then try again.' }
  const g = coupleAllowed(p.sex, card.sex); if (!g.ok) return { ok: false, msg: g.reason! }
  const inbox = await space('inbox', code)
  const myInbox = await space('inbox', mine); await scan()
  // if they already asked us, linking back = accepting
  const theirReq = val<Req | null>(myInbox, `req:${code}`)
  const pts = points ?? theirReq?.points
  await putSpace(inbox, `req:${mine}`, { from: mine, name: p.name || 'Your partner', sex: p.sex, type: 'couple', at: new Date().toISOString(), ...(pts ? { points: normalizePoints(pts) } : {}) } satisfies Req)
  await store.put(K.profile, { ...p, couple: { code, name: card.name, sex: card.sex, status: theirReq ? 'active' : 'pending', since: new Date().toISOString(), ...(pts ? { points: normalizePoints(pts) } : {}) } })
  if (theirReq) await putSpace(myInbox, `req:${code}`, null)
  await tick(true)
  return { ok: true, msg: theirReq ? `You’re linked with ${card.name} 💞` : `Request sent to ${card.name}. It turns on when they accept.` }
}
export async function acceptRequest(r: Req) {
  const p = prof(); const mine = await getMyCode(); if (!p || !mine) return { ok: false, msg: '' }
  const g = coupleAllowed(p.sex, r.sex); if (!g.ok) return { ok: false, msg: g.reason! }
  await store.put(K.profile, { ...p, couple: { code: r.from, name: r.name, sex: r.sex, status: 'active', since: new Date().toISOString(), incoming: true, ...(r.points ? { points: normalizePoints(r.points) } : {}) } })
  await putSpace(await space('inbox', mine), `req:${r.from}`, null)
  await tick(true)
  return { ok: true, msg: `You’re linked with ${r.name} 💞` }
}
export async function declineRequest(r: Req) { const mine = await getMyCode(); if (mine) await putSpace(await space('inbox', mine), `req:${r.from}`, null) }
export async function unlinkPartner() {
  const p = prof(); const mine = await getMyCode(); if (!p?.couple || !mine) return
  const c = await space('circle', coupleSecret(mine, p.couple.code))
  await putSpace(c, `share:${mine}`, null)
  try { await putSpace(await space('inbox', p.couple.code), `req:${mine}`, null) } catch { /* ignore */ }
  const { couple: _c, ...rest } = p; await store.put(K.profile, rest)
}
export async function createFamily(name: string, image?: string | null, points?: PointsConfig) {
  const p = prof(); if (!p) return
  const code = newFamilyCode(); const sp = await space('circle', code)
  await putSpace(sp, 'meta', { name: name.trim() || `${p.name || 'My'} family`, createdAt: new Date().toISOString(), points: normalizePoints(points) })
  if (image) await putSpace(sp, 'image', image)
  await store.put(K.profile, { ...p, family: { code, name: name.trim() || `${p.name || 'My'} family`, joined: new Date().toISOString(), owner: true } })
  await tick(true)
}
/** Why a pasted invite isn't a family code, in words people understand. */
export function notFamilyHint(input: string): string {
  const c = canonCode(input)
  if (findCode(input, 'GRP')) return 'That’s a group invite. Use “Join group” instead.'
  if (validShareCode(input) || /FC[A-Z0-9]{10}/.test(c)) return 'That’s a partner code (FC-…), not a family invite. Ask whoever created the family for the family link or its FAM-… code (Home → + → Invite to family).'
  if (validSyncId(input)) return 'That’s a private Sync ID, not a family invite. Never share Sync IDs. Ask for the family link or its FAM-… code.'
  return 'Paste the family invite link or its code (FAM-XXXX-XXXX-XXXX).'
}
export const familyInviteLink = (code: string) => `${location.origin}${location.pathname}#/f/${prettyFamilyCode(code)}`
/** Look a family up by code without joining it (invite preview). */
export async function peekFamily(code: string): Promise<{ name: string; members: Share[]; size?: number } | null> {
  const sp = await space('circle', code); await scan(); if (!val(sp, 'meta')) await rescanSpace(sp)
  const meta = val<{ name: string; size?: number }>(sp, 'meta'); if (!meta) return null
  return { name: meta.name, size: meta.size, members: Object.entries(sp.entries).filter(([k, e]) => k.startsWith('share:') && e.v).map(([, e]) => e.v as Share) }
}
export async function joinFamily(input: string): Promise<{ ok: boolean; msg: string }> {
  try {
    const p = prof(); if (!p) return { ok: false, msg: 'Your profile is still loading. Try again in a second.' }
    const code = findCode(input, 'FAM'); if (!code) return { ok: false, msg: notFamilyHint(input) }
    if (p.family && canonCode(p.family.code) === canonCode(code)) return { ok: true, msg: `You’re already in ${p.family.name ?? 'this family'}` }
    const fam = await peekFamily(code)
    if (!fam) return { ok: false, msg: 'No family found with that code. Check it with whoever created the family.' }
    await store.put(K.profile, { ...(prof() ?? p), family: { code, name: fam.name, joined: new Date().toISOString() } })
    void tick(true).catch(() => {})
    return { ok: true, msg: `You joined ${fam.name} 🎉` }
  } catch (e) { return { ok: false, msg: `Couldn’t join right now: ${(e as Error).message}. Check your connection and try again.` } }
}
export async function setFamilyImage(image: string | null) {
  const p = prof(); if (!p?.family?.owner) throw new Error('Only the person who created the family can change its photo')
  await putSpace(await space('circle', p.family.code), 'image', image)
}
export async function leaveFamily() {
  const p = prof(); const mine = await getMyCode(); if (!p?.family || !mine) return
  await putSpace(await space('circle', p.family.code), `share:${mine}`, null)
  const { family: _f, ...rest } = p; await store.put(K.profile, rest)
}
/** Override one toggle for one space (null = follow my default again). `clear` drops every override for it. */
export async function setSpacePrivacy(spaceId: string, key: keyof Privacy | null, on: boolean | null) {
  const p = prof(); if (!p) return
  const spaces = { ...(p.privacy?.spaces || {}) }
  if (key == null) delete spaces[spaceId]
  else { const cur = { ...(spaces[spaceId] || {}) }; if (on == null) delete cur[key]; else cur[key] = on; if (Object.keys(cur).length) spaces[spaceId] = cur; else delete spaces[spaceId] }
  await store.put(K.profile, { ...p, privacy: { ...(p.privacy || {}), spaces } })
  void tick(true)
}
/** Who may change a space's points: either partner, any family member, group admins (rules enforce it too). */
export async function setSpacePoints(sp: Space, cfg: PointsConfig) {
  const code = await getMyCode()
  await putSpace(sp, 'points', { ...normalizePoints(cfg), at: new Date().toISOString(), by: code || undefined })
  void tick(true)
}
export async function coupleSpace() { const p = prof(); const mine = await getMyCode(); if (!p?.couple || !mine) return null; return space('circle', coupleSecret(mine, p.couple.code)) }
export function coupleSpaceSync() { const p = prof(); const mine = myCodeSync(); return p?.couple && mine ? spaceSync('circle', coupleSecret(mine, p.couple.code)) : undefined }
export async function setPrivacy(mode: 'couple' | 'family' | 'group', key: keyof Privacy, on: boolean) {
  const p = prof(); if (!p) return
  await store.put(K.profile, { ...p, privacy: { ...(p.privacy || {}), [mode]: { ...privacyOf(p, mode), [key]: on } } })
  void tick(true)
}
/** Called before account deletion: remove my shared records from every circle. */
export const leaveHooks: (() => Promise<void>)[] = []
export async function leaveAll() { try { await unlinkPartner() } catch { /* ignore */ } try { await leaveFamily() } catch { /* ignore */ } for (const f of leaveHooks) await f().catch(() => {}) }

// ---------------- view ----------------
export interface TogetherView {
  code: string | null
  requests: Req[]
  couple: null | { code: string; name?: string; sex?: string; status: 'pending' | 'active' | 'left'; partner?: Share; card?: Card }
  family: null | { code: string; name: string; owner?: boolean; image?: string; members: Share[] }
}
let cache: { v: number; sv: number; view: TogetherView } | null = null
function compute(): TogetherView {
  const p = prof(); const code = codeFor === store.syncId ? myCode : null
  const sp = (label: string, secret: string) => spaceSync(label, secret)
  const inbox = code ? sp('inbox', code) : undefined
  const requests = Object.entries(inbox?.entries ?? {}).filter(([k, e]) => k.startsWith('req:') && e.v).map(([, e]) => e.v as Req).filter((r) => r.from !== p?.couple?.code || p?.couple?.status === 'pending')
  let couple: TogetherView['couple'] = null
  if (p?.couple && code) {
    const c = sp('circle', coupleSecret(code, p.couple.code)); const e = c?.entries[`share:${p.couple.code}`]
    const partner = (e?.v ?? undefined) as Share | undefined
    couple = { code: p.couple.code, name: partner?.name ?? p.couple.name, sex: p.couple.sex, status: e && e.v === null ? 'left' : p.couple.status === 'active' || partner ? 'active' : 'pending', partner, card: val<Card>(sp('card', p.couple.code), 'card') }
  }
  let family: TogetherView['family'] = null
  if (p?.family) {
    const c = sp('circle', p.family.code)
    const members = Object.entries(c?.entries ?? {}).filter(([k, e]) => k.startsWith('share:') && e.v).map(([, e]) => e.v as Share).sort((a, b) => (a.code === code ? -1 : b.code === code ? 1 : a.name.localeCompare(b.name)))
    family = { code: p.family.code, name: val<{ name: string }>(c, 'meta')?.name ?? p.family.name ?? 'Family', owner: p.family.owner, image: val<string>(c, 'image') || undefined, members }
  }
  return { code, requests, couple, family }
}
const getSnap = () => { const sv = store.getVersion(); if (!cache || cache.v !== version || cache.sv !== sv) cache = { v: version, sv, view: compute() }; return cache.view }
export function useTogether() { useSyncExternalStore(store.subscribe, store.getVersion); return useSyncExternalStore(subscribe, getSnap) }
/** Kick off the code derivation so views can render it. */
export function myCodeSync() { return codeFor === store.syncId ? myCode : null }
export const emitSpaces = () => emit()
export async function warmCode() { await getMyCode(); emit() }
