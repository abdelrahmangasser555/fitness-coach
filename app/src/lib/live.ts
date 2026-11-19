// App-side glue for location timeline, routine patterns and streaks (pure logic lives in logic.ts).
import { store } from './store'
import { useStoreVersion } from './hooks'
import { K, locationOn, today, type BodyDay, type DayLog, type DayPlan, type Loc, type LocDay, type Profile } from './model'
import { allStreaks, autoTargets, computePatterns, currentLoc, observed, PATTERN_DAYS, MILESTONES } from './logic'

export function getLoc(date: string) { return store.get<LocDay>(K.loc(date)) }

/** First open of the day: the day starts at home. If yesterday ended away (e.g. out late), it still starts at home on a new day. */
export async function ensureMorning(date = today()) {
  if (!store.rep || !locOn() || getLoc(date)?.events?.length) return
  await store.put(K.loc(date), { date, events: [{ state: 'home', at: new Date().toISOString(), auto: true }] } satisfies LocDay)
}
export async function setLocation(state: Loc, date = today()) {
  const cur = getLoc(date) ?? { date, events: [] }
  const events = [...cur.events]
  const last = events[events.length - 1]
  const now = new Date().toISOString()
  if (last?.state === state) return
  // an auto "home" placeholder from the last 10 min is replaced instead of kept (you opened the app and immediately corrected it)
  if (last?.auto && Date.now() - new Date(last.at).getTime() < 10 * 60_000) events.pop()
  if (events[events.length - 1]?.state !== state) events.push({ state, at: now })
  await store.put(K.loc(date), { date, events })
  await store.update<DayLog>(K.day(date), (d) => ({ meals: [], workouts: [], ...(d || {}), location: state }))
}
export function useLocDay(date: string) { useStoreVersion(); return getLoc(date) }
/** Location status is a feature you switch on in Settings; while it is off nothing reads or shares it. */
export const locOn = () => locationOn(store.get<Profile>(K.profile))
export function nowLoc(date: string) { return locOn() ? currentLoc(getLoc(date))?.state : undefined }

export function locDays() { return store.keysWithPrefix('loc:').map((k) => store.get<LocDay>(k)!).filter(Boolean) }
export function learning() { const n = locDays().filter((d) => observed(d) && d.date !== today()).length; return { n: Math.min(n, PATTERN_DAYS), needed: PATTERN_DAYS, ready: n >= PATTERN_DAYS } }

/** Recompute the learned routine once a day (or when it's missing) and store it under `patterns` for the coach. */
export async function refreshPatterns(p: Profile | undefined) {
  if (!store.rep) return
  const cur = store.get<{ updatedAt?: string; observedDays?: number }>(K.patterns)
  const days = locDays()
  const obs = days.filter((d) => observed(d) && d.date !== today()).length
  if (cur && cur.observedDays === obs && cur.updatedAt?.slice(0, 10) === new Date().toISOString().slice(0, 10)) return
  if (!obs && !cur) return
  await store.put(K.patterns, computePatterns(days, p ?? {}, today()))
}

function startDate(p: Profile | undefined) {
  const keys = [...store.keysWithPrefix('day:'), ...store.keysWithPrefix('body:')].map((k) => k.split(':')[1]).sort()
  const s = [p?.startDate, keys[0]].filter(Boolean).sort()[0] as string | undefined
  return s ?? today()
}
export function streaksNow(p: Profile | undefined, t = today()) {
  const base = p?.targets?.kcal ?? autoTargets(p ?? {}).kcal
  return allStreaks({
    today: t, start: startDate(p),
    day: (d) => store.get<DayLog>(K.day(d)),
    body: (d) => store.get<BodyDay>(K.body(d)),
    kcalTarget: (d) => store.get<DayPlan>(K.plan(d))?.targets?.kcal ?? base,
  })
}
export function useStreaks(p: Profile | undefined) { useStoreVersion(); return streaksNow(p) }

/** Milestones not yet celebrated on this device. */
export function newMilestone(s: ReturnType<typeof streaksNow>): { kind: 'gym' | 'snap' | 'food'; n: number } | null {
  const seen = JSON.parse(localStorage.getItem(`fc.ms.${store.syncId}`) || '{}') as Record<string, number>
  const vals = { gym: s.gym.days, snap: s.snap.days, food: s.food.weeks }
  for (const k of ['gym', 'snap', 'food'] as const) {
    const hit = [...MILESTONES[k]].reverse().find((m) => vals[k] >= m)
    if (hit && (seen[k] ?? 0) < hit) return { kind: k, n: hit }
  }
  return null
}
export function markMilestone(kind: string, n: number) {
  const key = `fc.ms.${store.syncId}`; const seen = JSON.parse(localStorage.getItem(key) || '{}'); seen[kind] = n; localStorage.setItem(key, JSON.stringify(seen))
}
