// Server-side refresh of a user's own share documents (couple, family, groups).
// Shares are built by the user's own app, so they go stale when the coach verifies a meal, snap or session while
// that app is closed: the partner kept seeing "0 kcal" for meals the coach had already analysed. After a coach write
// (and on the 15-minute cron when a share is from an earlier day) this recomputes the derived fields the same way
// `shareCore` in src/lib/together.ts does. It only touches fields the share already carries and the user's privacy
// still allows, and never adds images, avatars or location.
import { db } from './admin.ts'
import { val, type Bag } from './state.ts'
import * as L from '../../src/lib/logic.ts'
import { normalizePoints, pointsSummary, type PointsInput } from '../../src/lib/points.ts'

const canon = (s: string) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
type Mode = 'couple' | 'family' | 'group'
type Priv = Record<string, boolean | undefined>
// Same as PRIVACY_DEFAULT in src/lib/model.ts (kept in sync by hand: model.ts can't be imported by the functions bundle).
const DEFAULTS: Record<Mode, Priv> = {
  couple: { streaks: true, gym: true, food: true, foodPhotos: false, location: false, snaps: false, weight: false },
  family: { streaks: true, gym: true, food: false, foodPhotos: false, location: false, snaps: false, weight: false },
  group: { streaks: true, gym: true, food: false, foodPhotos: false, location: false, snaps: false, weight: false },
}
const privacyOf = (p: any, mode: Mode, sid: string): Priv => ({ ...DEFAULTS[mode], ...(p?.privacy?.[mode] || {}), ...(p?.privacy?.spaces?.[sid] || {}) })

/** The share docs this account owns: [mode, space doc id, share ref]. */
function spacesOf(p: any, code: string) {
  const me = canon(code); const out: { mode: Mode; sid: string; parent: string }[] = []
  if (p?.couple?.code) { const sid = [me, canon(p.couple.code)].sort().join('_'); out.push({ mode: 'couple', sid, parent: `couples/${sid}` }) }
  if (p?.family?.code) { const sid = canon(p.family.code); out.push({ mode: 'family', sid, parent: `families/${sid}` }) }
  for (const g of p?.groups || []) if (g?.code) { const sid = canon(g.code); out.push({ mode: 'group', sid, parent: `groups/${sid}` }) }
  return out
}

/** Derived share fields for one space, mirroring shareCore. */
function derive(S: Bag, p: any, cfgRaw: unknown, t: string) {
  const base = p?.targets?.kcal ?? L.autoTargets(p || {}).kcal
  const day = (d: string) => val(S, `day:${d}`) as any
  const body = (d: string) => val(S, `body:${d}`) as any
  const kcalT = (d: string) => (val(S, `plan:${d}`) as any)?.targets?.kcal ?? base
  const keys = Object.keys(S.state).filter((k) => (k.startsWith('day:') || k.startsWith('body:')) && S.state[k].v).map((k) => k.split(':')[1]).sort()
  const streakStart = [p?.startDate, keys[0]].filter(Boolean).sort()[0] || t
  const st = L.allStreaks({ today: t, start: streakStart, day, body, kcalTarget: kcalT })
  const sessions = Object.keys(S.state).filter((k) => k.startsWith('session:') && S.state[k].v).map((k) => S.state[k].v as any)
  const input: PointsInput = { today: t, start: p?.startDate && p.startDate <= t ? p.startDate : t, day, body, kcalTarget: kcalT, sessions }
  const points = pointsSummary(input, normalizePoints(cfgRaw))
  const ws = L.weekScore({ today: t, start: t, day, body, kcalTarget: kcalT })
  const streaks = { gym: { days: st.gym.days, alive: st.gym.alive, atRisk: st.gym.atRisk, best: st.gym.best, doneToday: st.gym.doneToday }, snap: { days: st.snap.days, best: st.snap.best, doneToday: st.snap.doneToday }, food: { weeks: st.food.weeks, best: st.food.best, atRisk: st.food.atRisk }, week: { ...ws, score: points?.total ?? points?.week ?? 0 } }
  const meals: any[] = day(t)?.meals ?? []
  const tp = (val(S, `plan:${t}`) as any)?.targets
  const sum = (f: string) => meals.reduce((a, m) => a + (Number(m[f]) || 0), 0)
  const food = { kcal: Math.round(sum('kcal')), target: tp?.kcal ?? base, protein: Math.round(sum('protein')), proteinTarget: tp?.protein ?? p?.targets?.protein ?? L.autoTargets(p || {}).protein, meals: meals.slice(-8).map((x) => ({ t: String(x.title || '').slice(0, 40), k: x.kcal, v: L.mealV(x), s: x.slot ?? '' })) }
  const cal = L.calString(st.gym.cal, t)
  const withPh = Object.keys(S.state).filter((k) => k.startsWith('body:') && (S.state[k].v as any)?.photos?.length).sort().map((k) => S.state[k].v as any)
  return { points, streaks, food, cal, snaps: { last: withPh[withPh.length - 1]?.date, count: withPh.length } }
}

const strip = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(strip)
  if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = strip(x); return o }
  return v
}

/** True when any of this account's live shares is dated before today (cheap check before loading the whole account). */
export async function hasStaleShare(p: any, code: string) {
  if (!p || !code) return false
  const t = cairoToday()
  for (const sp of spacesOf(p, code)) {
    const s = await db.doc(`${sp.parent}/shares/${canon(code)}`).get().catch(() => null)
    const cur = s?.exists ? s.data() as any : null
    if (cur && !cur.deleted && cur.date !== t) return true
  }
  return false
}

/** Recompute and merge the derived fields into each of this account's live shares. `onlyStale` skips shares already dated today. */
export async function refreshShares(S: Bag, opts: { onlyStale?: boolean; dry?: boolean } = {}) {
  const p = val(S, 'profile') as any
  const code = S.code || p?.code
  if (!p || !code || S.id.startsWith('legacy:')) return { refreshed: [] as string[], patches: [] as unknown[] }
  const t = cairoToday(); const done: string[] = []; const patches: unknown[] = []
  for (const sp of spacesOf(p, code)) {
    const ref = db.doc(`${sp.parent}/shares/${canon(code)}`)
    const snap = await ref.get().catch(() => null)
    const cur = snap?.exists ? snap.data() as any : null
    if (!cur || cur.deleted) continue
    if (opts.onlyStale && cur.date === t) continue
    const parent = await db.doc(sp.parent).get().catch(() => null)
    const pr = privacyOf(p, sp.mode, sp.sid)
    const d = derive(S, p, parent?.data()?.points, t)
    const patch: Record<string, unknown> = { at: new Date().toISOString(), date: t, points: d.points }
    if ('food' in cur && pr.food) patch.food = d.food
    if ('streaks' in cur && pr.streaks) patch.streaks = d.streaks
    if ('gym' in cur && pr.gym && cur.gym) patch.gym = { ...cur.gym, cal: d.cal, week: [...d.cal.slice(-7)].filter((c) => c === 'v').length }
    if ('snaps' in cur && pr.snaps && cur.snaps) patch.snaps = { ...cur.snaps, last: d.snaps.last, count: d.snaps.count }
    if (opts.dry) patches.push({ mode: sp.mode, before: cur, patch: strip(patch) })
    else await ref.set(strip(patch) as Record<string, unknown>, { merge: true })
    done.push(sp.mode)
  }
  return { refreshed: done, patches }
}
