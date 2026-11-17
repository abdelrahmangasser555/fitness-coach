// Couples & family mode.
// Nothing here ever shares a Sync ID. Each user has a one-way "partner code" (FC-XXXXX-XXXXX). Shared data lives in
// separate encrypted spaces inside the same here.now "ops" collection:
//   card:<code>    public card {name, sex, avatar, coachName}; readable by anyone who knows the code
//   inbox:<code>   link requests addressed to this code
//   circle:<secret> the shared space of a couple (secret = both codes) or a family (secret = FAM-… code)
// In a circle every member writes ONE record, `share:<code>`, built only from the fields their privacy toggles allow,
// so private data never leaves the device.
import { useSyncExternalStore } from 'react'
import { get as idbGet, set as idbSet } from 'idb-keyval'
import { store } from './store'
import { deriveSpace, encryptJson, decryptJson, shareCode, canonCode, prettyShareCode, validShareCode, validSyncId, newFamilyCode, validFamilyCode, prettyFamilyCode, type Keys } from './crypto'
import { K, today, sumMacros, PRIVACY_DEFAULT, type BodyDay, type DayLog, type DayPlan, type LocDay, type Privacy, type Profile } from './model'
import { autoTargets, calString, coupleAllowed, currentLoc, mealV, weekScore } from './logic'
import { streaksNow } from './live'
import { loadImage } from './hooks'

const BASE = './.herenow/data'
type Rec = { id: string; data: { o: string; e: string }; createdAt: string }
const recKey = (r: Rec) => `${r.createdAt}|${r.id}`

export interface Card { code: string; name: string; sex?: 'male' | 'female'; avatar?: string; coachName?: string; at: string }
export interface Share {
  v: 1; code: string; name: string; sex?: 'male' | 'female'; avatar?: string; coachName?: string; at: string; date: string
  shares: Privacy
  streaks?: { gym: { days: number; alive: boolean; atRisk: boolean; best: number; doneToday: boolean }; snap: { days: number; best: number; doneToday: boolean }; food: { weeks: number; best: number; atRisk: boolean }; week: { start: string; gym: number; snap: number; food: number; score: number } }
  gym?: { cal: string; week: number; active: boolean }
  food?: { kcal: number; target: number; protein: number; proteinTarget: number; meals: { t: string; k?: number; v: string; s: string }[] }
  snaps?: { last?: string; thumb?: string; count: number }
  weight?: { now?: number; start?: number; change?: number }
  location?: { now?: string; since?: string }
}
export interface Req { from: string; name: string; sex?: 'male' | 'female'; type: 'couple'; at: string }

// ---------------- encrypted shared spaces ----------------
type Space = { id: string; keys: Keys; entries: Record<string, { v: unknown; t: string }>; top: string }
const spaces = new Map<string, Space>()
let version = 0
;(globalThis as unknown as { __fcSpaces: unknown }).__fcSpaces = spaces
const listeners = new Set<() => void>()
const emit = () => { version++; listeners.forEach((f) => f()) }
export const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

async function space(label: string, secret: string): Promise<Space> {
  const id = `${label}:${canonCode(secret)}`
  const have = spaces.get(id); if (have) return have
  const keys = await deriveSpace(label, secret)
  const saved = await idbGet<{ entries: Space['entries']; top: string }>(`sp:${keys.owner}`)
  const sp: Space = { id, keys, entries: saved?.entries ?? {}, top: saved?.top ?? '' }
  spaces.set(id, sp); return sp
}
const val = <T,>(sp: Space | undefined, k: string) => (sp?.entries[k]?.v ?? undefined) as T | undefined

let scanning: Promise<void> | null = null
/** One pass over new "ops" records for every open space (full history for spaces opened for the first time). */
/** Waits for any pass in flight first, so a space opened mid-pass still gets its own full read. */
export async function scan(): Promise<void> {
  while (scanning) await scanning
  scanning = doScan().finally(() => { scanning = null })
  return scanning
}
async function doScan() {
  const list = [...spaces.values()]; if (!list.length) return
  const minTop = list.reduce((a, s) => (s.top < a ? s.top : a), list[0].top)
  const byOwner = new Map(list.map((s) => [s.keys.owner, s]))
  const fresh: Rec[] = []; let cursor: string | null = null
  outer: for (let page = 0; page < 400; page++) {
    const res = await fetch(`${BASE}/ops?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { cache: 'no-store' })
    if (!res.ok) return
    const data = (await res.json()) as { records: Rec[]; nextCursor: string | null }
    for (const r of data.records) { if (minTop && recKey(r) <= minTop) break outer; fresh.push(r) }
    if (!data.nextCursor) break; cursor = data.nextCursor
  }
  let newTop = minTop
  for (const r of fresh.reverse()) {
    const k = recKey(r); if (k > newTop) newTop = k
    const sp = byOwner.get(r.data?.o); if (!sp || k <= sp.top) continue
    try { const p = await decryptJson<{ k: string; v: unknown }>(sp.keys.key, r.data.e); const cur = sp.entries[p.k]; if (!cur || k > cur.t) sp.entries[p.k] = { v: p.v, t: k } } catch { /* ignore */ }
  }
  for (const sp of list) { if (newTop > sp.top) sp.top = newTop; await idbSet(`sp:${sp.keys.owner}`, { entries: sp.entries, top: sp.top }) }
  emit()
}
async function putSpace(sp: Space, k: string, v: unknown) {
  const e = await encryptJson(sp.keys.key, { k, v, ts: Date.now(), d: store.device })
  if (e.length > 15200) throw new Error('Shared snapshot too large')
  const res = await fetch(`${BASE}/ops`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ o: sp.keys.owner, e }) })
  if (!res.ok) throw new Error(`Couldn’t reach the server (${res.status})`)
  const { record } = (await res.json()) as { record: Rec }
  sp.entries[k] = { v, t: recKey(record) }
  await idbSet(`sp:${sp.keys.owner}`, { entries: sp.entries, top: sp.top })
  emit()
}

// ---------------- identity ----------------
let myCode: string | null = null
let codeFor: string | null = null
export async function getMyCode() { if (!store.syncId) return null; if (codeFor !== store.syncId) { myCode = await shareCode(store.syncId); codeFor = store.syncId } return myCode }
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
export function privacyOf(p: Profile | undefined, mode: 'couple' | 'family'): Privacy { return { ...PRIVACY_DEFAULT[mode], ...(p?.privacy?.[mode] || {}) } }
/** Everything I'd share under a privacy setting, without images (sync, also used for "my" side of the couple view). */
export function shareCore(p: Profile, code: string, pr: Privacy): Share {
  const t = today()
  const base = p.targets?.kcal ?? autoTargets(p).kcal
  const kcalT = (d: string) => store.get<DayPlan>(K.plan(d))?.targets?.kcal ?? base
  const day = store.get<DayLog>(K.day(t))
  const out: Share = { v: 1, code, name: p.name || 'Me', sex: p.sex, coachName: p.coachName, at: new Date().toISOString(), date: t, shares: pr }
  const st = streaksNow(p)
  if (pr.streaks) {
    const ws = weekScore({ today: t, start: t, day: (d) => store.get<DayLog>(K.day(d)), body: (d) => store.get<BodyDay>(K.body(d)), kcalTarget: kcalT })
    out.streaks = { gym: { days: st.gym.days, alive: st.gym.alive, atRisk: st.gym.atRisk, best: st.gym.best, doneToday: st.gym.doneToday }, snap: { days: st.snap.days, best: st.snap.best, doneToday: st.snap.doneToday }, food: { weeks: st.food.weeks, best: st.food.best, atRisk: st.food.atRisk }, week: ws }
  }
  if (pr.gym) { const cal = calString(st.gym.cal, t); out.gym = { cal, week: [...cal.slice(-7)].filter((c) => c === 'v').length, active: !!store.get(K.active) || !!(day?.gym ?? []).find((g) => !g.endedAt && Date.now() - new Date(g.at).getTime() < 4 * 3600_000) } }
  if (pr.food) {
    const m = sumMacros(day?.meals ?? []); const tp = store.get<DayPlan>(K.plan(t))?.targets
    out.food = { kcal: Math.round(m.kcal), target: tp?.kcal ?? base, protein: Math.round(m.protein), proteinTarget: tp?.protein ?? p.targets?.protein ?? autoTargets(p).protein, meals: (day?.meals ?? []).slice(-8).map((x) => ({ t: x.title.slice(0, 40), k: x.kcal, v: mealV(x), s: x.slot ?? '' })) }
  }
  const bodies = store.keysWithPrefix('body:').map((k) => store.get<BodyDay>(k)!).filter(Boolean)
  if (pr.snaps) { const withPh = bodies.filter((b) => b.photos?.length); const last = withPh[withPh.length - 1]; out.snaps = { last: last?.date, count: withPh.length } }
  if (pr.weight) { const ws = bodies.filter((b) => b.weightKg); const now = ws[ws.length - 1]?.weightKg ?? p.weightKg; const start = ws[0]?.weightKg ?? p.weightKg; out.weight = { now, start, change: now != null && start != null ? Math.round((now - start) * 10) / 10 : undefined } }
  if (pr.location) { const e = currentLoc(store.get<LocDay>(K.loc(t))); out.location = { now: e?.state, since: e?.at } }
  return out
}
export const ALL_ON: Privacy = { streaks: true, gym: true, food: true, location: true, snaps: true, weight: true }
async function buildShare(mode: 'couple' | 'family'): Promise<Share | null> {
  const p = prof(); const code = await getMyCode(); if (!p || !code) return null
  const out = shareCore(p, code, privacyOf(p, mode))
  out.avatar = await tinyImage(p.avatar, 72)
  if (out.snaps) { const withPh = store.keysWithPrefix('body:').map((k) => store.get<BodyDay>(k)!).filter((b) => b?.photos?.length); out.snaps.thumb = await tinyImage(withPh[withPh.length - 1]?.photos[0], 120, 0.6) }
  return out
}
const sig = (s: unknown) => JSON.stringify(s, (k, v) => (k === 'at' ? undefined : v))

// ---------------- sync loop ----------------
const lastPub: Record<string, { sig: string; at: number }> = {}
async function publish(sp: Space, k: string, v: unknown, minGapMs = 120_000, force = false) {
  const s = sig(v); const l = lastPub[sp.id + k]
  const remote = val<unknown>(sp, k)
  if (!force && remote && sig(remote) === s) { lastPub[sp.id + k] = { sig: s, at: Date.now() }; return }
  if (!force && l && (l.sig === s || Date.now() - l.at < minGapMs)) return
  await putSpace(sp, k, v); lastPub[sp.id + k] = { sig: s, at: Date.now() }
}
export async function tick(force = false) {
  const p = prof(); const code = await getMyCode(); if (!p?.onboarded || !code) return
  const card = await space('card', code); const inbox = await space('inbox', code)
  const couple = p.couple ? await space('circle', coupleSecret(code, p.couple.code)) : null
  const pcard = p.couple ? await space('card', p.couple.code) : null
  const fam = p.family ? await space('circle', p.family.code) : null
  await scan()
  // public card
  await publish(card, 'card', { code, name: p.name || 'Me', sex: p.sex, coachName: p.coachName, avatar: await tinyImage(p.avatar, 72), at: new Date().toISOString() } satisfies Card, 600_000, force)
  // couple: becomes active once the partner's share shows up (they accepted or linked back)
  if (couple && p.couple) {
    const theirs = val<Share | null>(couple, `share:${p.couple.code}`)
    if (p.couple.status === 'pending' && theirs) await store.put(K.profile, { ...p, couple: { ...p.couple, status: 'active', name: theirs.name, sex: theirs.sex } })
    const mine = await buildShare('couple'); if (mine) await publish(couple, `share:${code}`, mine, 120_000, force)
    void pcard
  }
  if (fam && p.family) { const mine = await buildShare('family'); if (mine) await publish(fam, `share:${code}`, mine, 120_000, force) }
}
let timer: number | undefined
export function startTogether() {
  if (timer) return
  const run = () => { if (document.visibilityState === 'visible') void tick().catch(() => {}) }
  setTimeout(run, 2500); timer = window.setInterval(run, 30_000)
  document.addEventListener('visibilitychange', run)
}

// ---------------- actions ----------------
async function readCard(code: string) { const sp = await space('card', code); await scan(); return val<Card>(sp, 'card') }
export async function linkPartner(input: string): Promise<{ ok: boolean; msg: string }> {
  const p = prof(); const mine = await getMyCode(); if (!p || !mine) return { ok: false, msg: 'Open your profile first.' }
  const code = await partnerCodeFrom(input)
  if (!code) return { ok: false, msg: 'That doesn’t look like a partner code (FC-XXXXX-XXXXX) or a Sync ID.' }
  if (code === mine) return { ok: false, msg: 'That’s your own code. Enter your partner’s.' }
  const card = await readCard(code)
  if (!card) return { ok: false, msg: 'We couldn’t find that code yet. Ask your partner to open the app once (Together screen), then try again.' }
  const g = coupleAllowed(p.sex, card.sex); if (!g.ok) return { ok: false, msg: g.reason! }
  const inbox = await space('inbox', code)
  const myInbox = await space('inbox', mine); await scan()
  // if they already asked us, linking back = accepting
  const theirReq = val<Req | null>(myInbox, `req:${code}`)
  await putSpace(inbox, `req:${mine}`, { from: mine, name: p.name || 'Your partner', sex: p.sex, type: 'couple', at: new Date().toISOString() } satisfies Req)
  await store.put(K.profile, { ...p, couple: { code, name: card.name, sex: card.sex, status: theirReq ? 'active' : 'pending', since: new Date().toISOString() } })
  if (theirReq) await putSpace(myInbox, `req:${code}`, null)
  await tick(true)
  return { ok: true, msg: theirReq ? `You’re linked with ${card.name} 💞` : `Request sent to ${card.name}. It turns on when they accept.` }
}
export async function acceptRequest(r: Req) {
  const p = prof(); const mine = await getMyCode(); if (!p || !mine) return { ok: false, msg: '' }
  const g = coupleAllowed(p.sex, r.sex); if (!g.ok) return { ok: false, msg: g.reason! }
  await store.put(K.profile, { ...p, couple: { code: r.from, name: r.name, sex: r.sex, status: 'active', since: new Date().toISOString(), incoming: true } })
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
export async function createFamily(name: string) {
  const p = prof(); if (!p) return
  const code = newFamilyCode(); const sp = await space('circle', code)
  await putSpace(sp, 'meta', { name: name.trim() || `${p.name || 'My'} family`, createdAt: new Date().toISOString() })
  await store.put(K.profile, { ...p, family: { code, name: name.trim() || `${p.name || 'My'} family`, joined: new Date().toISOString(), owner: true } })
  await tick(true)
}
export async function joinFamily(input: string): Promise<{ ok: boolean; msg: string }> {
  const p = prof(); if (!p) return { ok: false, msg: '' }
  if (!validFamilyCode(input)) return { ok: false, msg: 'Family codes look like FAM-XXXX-XXXX-XXXX.' }
  const code = prettyFamilyCode(input); const sp = await space('circle', code); await scan()
  const meta = val<{ name: string }>(sp, 'meta')
  if (!meta) return { ok: false, msg: 'No family found with that code. Check it with whoever created the family.' }
  await store.put(K.profile, { ...p, family: { code, name: meta.name, joined: new Date().toISOString() } })
  await tick(true)
  return { ok: true, msg: `You joined ${meta.name} 🎉` }
}
export async function leaveFamily() {
  const p = prof(); const mine = await getMyCode(); if (!p?.family || !mine) return
  await putSpace(await space('circle', p.family.code), `share:${mine}`, null)
  const { family: _f, ...rest } = p; await store.put(K.profile, rest)
}
export async function setPrivacy(mode: 'couple' | 'family', key: keyof Privacy, on: boolean) {
  const p = prof(); if (!p) return
  await store.put(K.profile, { ...p, privacy: { ...(p.privacy || {}), [mode]: { ...privacyOf(p, mode), [key]: on } } })
  void tick(true)
}
/** Called before account deletion: remove my shared records from every circle. */
export async function leaveAll() { try { await unlinkPartner() } catch { /* ignore */ } try { await leaveFamily() } catch { /* ignore */ } }

// ---------------- view ----------------
export interface TogetherView {
  code: string | null
  requests: Req[]
  couple: null | { code: string; name?: string; sex?: string; status: 'pending' | 'active' | 'left'; partner?: Share; card?: Card }
  family: null | { code: string; name: string; owner?: boolean; members: Share[] }
}
let cache: { v: number; sv: number; view: TogetherView } | null = null
function compute(): TogetherView {
  const p = prof(); const code = codeFor === store.syncId ? myCode : null
  const sp = (label: string, secret: string) => spaces.get(`${label}:${canonCode(secret)}`)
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
    family = { code: p.family.code, name: val<{ name: string }>(c, 'meta')?.name ?? p.family.name ?? 'Family', owner: p.family.owner, members }
  }
  return { code, requests, couple, family }
}
const getSnap = () => { const sv = store.getVersion(); if (!cache || cache.v !== version || cache.sv !== sv) cache = { v: version, sv, view: compute() }; return cache.view }
export function useTogether() { useSyncExternalStore(store.subscribe, store.getVersion); return useSyncExternalStore(subscribe, getSnap) }
/** Kick off the code derivation so views can render it. */
export async function warmCode() { await getMyCode(); emit() }
