// Pure, dependency-free domain logic shared by the app (Vite) and the coach CLI (Node strips the types).
// Keep this file free of imports and non-erasable TypeScript so `node scripts/coach.mjs` can import it directly.

export type Loc = 'home' | 'office' | 'out'
export interface LocEvent { state: Loc; at: string; auto?: boolean }
export interface LocDay { date: string; events: LocEvent[] }
export type VState = 'verified' | 'pending' | 'rejected'
export interface Reviewable { verified?: boolean; rejected?: boolean; reviewNote?: string; verifiedAt?: string }
export interface GymCheckin extends Reviewable { id: string; at: string; photo?: string; endedAt?: string; minutes?: number; session?: string }

export const TZ = 'Africa/Cairo'
export function ymd(d: Date, tz = TZ) { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) }
export function addDays(s: string, n: number) { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export function dow(s: string) { return new Date(s + 'T12:00:00Z').getUTCDay() }
export function weekStart(s: string) { const d = dow(s); return addDays(s, -((d + 1) % 7)) } // Saturday (Egypt)
export function daysBetween(a: string, b: string) { return Math.round((new Date(b + 'T12:00:00Z').getTime() - new Date(a + 'T12:00:00Z').getTime()) / 86400000) }
/** minutes since local midnight (Cairo) for an ISO timestamp */
export function minOfDay(iso: string, tz = TZ) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).split(':').map(Number)
  return (p[0] % 24) * 60 + p[1]
}
export const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

// ---------- targets ----------
export interface BodyStats { sex?: 'male' | 'female'; age?: number; heightCm?: number; weightKg?: number; gymDaysPerWeek?: number }
export function bmr(p: BodyStats) {
  if (!p.weightKg || !p.heightCm || !p.age) return undefined
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'female' ? -161 : 5)
}
export function autoTargets(p: BodyStats) {
  const b = bmr(p)
  const w = p.weightKg ?? 78
  const tdee = b ? b * (1.4 + 0.05 * (p.gymDaysPerWeek ?? 3)) : 2500
  const kcal = Math.round((tdee * 0.82) / 10) * 10 // ~18% deficit: recomposition-friendly
  const protein = Math.round(w * 2.0)
  const fat = Math.round(w * 0.8)
  const carbs = Math.max(80, Math.round((kcal - protein * 4 - fat * 9) / 4))
  return { kcal, protein, carbs, fat, fibre: 30, estimated: !b }
}

// ---------- verification ----------
/** Meals: verified only once the coach reviewed them. Legacy entries the coach analysed (coachNote/confidence) count as verified. */
export function mealV(m: Reviewable & { status?: string; coachNote?: string; confidence?: string }): VState {
  if (m.rejected) return 'rejected'
  if (m.verified === true) return 'verified'
  if (m.verified === undefined && m.status === 'analysed' && (m.coachNote || m.confidence)) return 'verified'
  return 'pending'
}
export function reviewV(x: Reviewable | undefined): VState { return x?.rejected ? 'rejected' : x?.verified ? 'verified' : 'pending' }
type DayLike = { meals?: { kcal?: number; status?: string; verified?: boolean; rejected?: boolean; coachNote?: string; confidence?: string }[]; gym?: GymCheckin[] } | undefined
type BodyLike = (Reviewable & { photos?: string[] }) | undefined

export function gymDayState(d: DayLike): VState | 'none' {
  const g = d?.gym ?? []
  if (!g.length) return 'none'
  if (g.some((c) => reviewV(c) === 'verified')) return 'verified'
  if (g.some((c) => reviewV(c) === 'pending')) return 'pending'
  return 'rejected'
}
export function snapDayState(b: BodyLike): VState | 'none' { return !b?.photos?.length ? 'none' : reviewV(b) }

// ---------- streaks ----------
export interface StreakInput { today: string; start: string; day: (d: string) => DayLike; body: (d: string) => BodyLike; kcalTarget: (d: string) => number }
export type CalState = 'verified' | 'pending' | 'rejected' | 'rest' | 'missed' | 'future' | 'before'
export const GYM_GAP = 3 // 3 days in a row without a session breaks the gym streak

export function gymStreak(i: StreakInput) {
  let start: string | null = null; let last: string | null = null; let sessions = 0; let pending = 0; let best = 0
  const cal: Record<string, CalState> = {}
  const end = i.today
  for (let d = i.start; d <= end; d = addDays(d, 1)) {
    const s = gymDayState(i.day(d))
    if (s === 'verified' || s === 'pending') {
      if (last && daysBetween(last, d) > GYM_GAP) { start = null; sessions = 0; pending = 0 }
      if (s === 'verified') { if (!start) start = d; sessions++ } else pending++
      last = d; cal[d] = s
    } else {
      const inGrace = !!last && daysBetween(last, d) <= GYM_GAP
      cal[d] = s === 'rejected' ? 'rejected' : inGrace ? 'rest' : 'missed'
    }
    if (start && last && daysBetween(last, d) <= GYM_GAP) best = Math.max(best, daysBetween(start, d) + 1)
  }
  const gap = last ? daysBetween(last, end) : Infinity
  const alive = !!start && gap <= GYM_GAP
  const todayState = gymDayState(i.day(end))
  const doneToday = todayState === 'verified' || todayState === 'pending'
  const atRisk = alive && gap === GYM_GAP && !doneToday
  return {
    kind: 'gym' as const, days: alive ? daysBetween(start!, end) + 1 : 0, sessions: alive ? sessions : 0, pending: gap <= GYM_GAP ? pending : 0,
    alive, atRisk, frozen: alive && !doneToday && !atRisk, daysLeft: alive ? GYM_GAP - gap : 0, best, last, cal, doneToday,
  }
}

export function snapStreak(i: StreakInput) {
  const end = i.today
  const cal: Record<string, CalState> = {}
  for (let d = i.start; d <= end; d = addDays(d, 1)) { const s = snapDayState(i.body(d)); cal[d] = s === 'none' ? (d === end ? 'future' : 'missed') : s }
  const todayS = snapDayState(i.body(end))
  let d = todayS === 'none' ? addDays(end, -1) : end
  let verified = 0, pending = 0
  while (d >= i.start) { const s = snapDayState(i.body(d)); if (s === 'verified') verified++; else if (s === 'pending') pending++; else break; d = addDays(d, -1) }
  let best = 0, run = 0
  for (let x = i.start; x <= end; x = addDays(x, 1)) { const s = snapDayState(i.body(x)); if (s === 'verified' || s === 'pending') { run++; best = Math.max(best, run) } else if (x !== end) run = 0 }
  const count = verified + pending
  return { kind: 'snap' as const, days: verified, pending, alive: count > 0, atRisk: count > 0 && todayS === 'none', doneToday: todayS === 'verified' || todayS === 'pending', best, cal }
}

/** Food streak, counted in Sat→Fri weeks. A week PASSES when the average of the logged days is within 5% of their
 *  calorie targets, FAILS (breaks the streak) when it is more than 5% over. Weeks with fewer than 3 logged days, or
 *  with meals still waiting for coach review, are neutral: they neither extend nor break the streak. */
export function foodStreak(i: StreakInput) {
  type W = { start: string; status: 'ok' | 'over' | 'nodata' | 'pending' | 'current'; ratio: number; logged: number; overDays: number }
  const weeks: W[] = []
  const cur = weekStart(i.today)
  for (let ws = weekStart(i.start); ws <= cur; ws = addDays(ws, 7)) {
    let eaten = 0, target = 0, logged = 0, overDays = 0, anyPending = false
    for (let k = 0; k < 7; k++) {
      const d = addDays(ws, k); if (d > i.today || d < i.start) continue
      const day = i.day(d); const meals = day?.meals ?? []
      if (!meals.length) continue
      if (meals.some((m) => mealV(m) === 'pending')) anyPending = true
      const ok = meals.filter((m) => mealV(m) === 'verified')
      const e = ok.reduce((a, m) => a + (m.kcal || 0), 0); const t = i.kcalTarget(d)
      logged++; eaten += e; target += t; if (e > t * 1.05) overDays++
    }
    const ratio = target ? eaten / target : 0
    const status: W['status'] = ws === cur ? 'current' : anyPending ? 'pending' : logged < 3 ? 'nodata' : ratio > 1.05 ? 'over' : 'ok'
    weeks.push({ start: ws, status, ratio: Math.round(ratio * 100) / 100, logged, overDays })
  }
  let count = 0
  for (let k = weeks.length - 1; k >= 0; k--) { const w = weeks[k]; if (w.status === 'current' || w.status === 'nodata' || w.status === 'pending') continue; if (w.status === 'ok') count++; else break }
  let best = 0, run = 0
  for (const w of weeks) { if (w.status === 'ok') { run++; best = Math.max(best, run) } else if (w.status === 'over') run = 0 }
  const now = weeks[weeks.length - 1]
  const atRisk = !!now && now.logged >= 2 && now.ratio > 1.05
  return { kind: 'food' as const, weeks: count, best, atRisk, current: now, history: weeks.slice(-8), alive: count > 0 }
}

export function allStreaks(i: StreakInput) { return { gym: gymStreak(i), food: foodStreak(i), snap: snapStreak(i) } }
export const MILESTONES = { gym: [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365], snap: [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365], food: [1, 2, 4, 8, 12, 16, 26, 52] }

// ---------- location ----------
export function currentLoc(day: LocDay | undefined): LocEvent | undefined { const e = day?.events ?? []; return e[e.length - 1] }
/** A day counts toward routine learning once you changed location yourself at least once (not just the auto morning "home"). */
export const observed = (d: LocDay) => (d.events || []).some((e) => !e.auto)
export const PATTERN_DAYS = 7

function parseWork(s: string | undefined): [number, number] {
  const m = (s || '').match(/(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})/)
  return m ? [+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]] : [7 * 60, 15 * 60]
}
export type Block = { state: Loc; from: string; to: string; p: number }
export interface WeekdayPattern { observed: number; blocks: Block[]; freeHome: { from: string; to: string }[]; leaves: string | null; returns: string | null; gymWindow: { from: string; to: string } | null }
/** Learn typical home / office / out blocks per weekday from timestamped location events (30-min slots). */
export function computePatterns(days: LocDay[], prof: { weekPattern?: Record<string | number, string>; workHours?: string } = {}, today?: string) {
  const SL = 48
  const obs = days.filter((d) => observed(d) && d.date !== today).sort((a, b) => a.date.localeCompare(b.date))
  const grid = (d: LocDay) => {
    const ev = [...d.events].sort((a, b) => a.at.localeCompare(b.at))
    const out: (Loc | null)[] = new Array(SL).fill(null)
    for (let k = 0; k < ev.length; k++) {
      const from = Math.floor(minOfDay(ev[k].at) / 30); const to = k + 1 < ev.length ? Math.floor(minOfDay(ev[k + 1].at) / 30) : SL
      for (let s = from; s < Math.max(from + 1, to) && s < SL; s++) out[s] = ev[k].state
    }
    return out
  }
  const agg = (list: LocDay[]) => {
    const cnt = Array.from({ length: SL }, () => ({ home: 0, office: 0, out: 0, n: 0 }))
    for (const d of list) grid(d).forEach((s, k) => { if (s) { cnt[k][s]++; cnt[k].n++ } })
    return cnt
  }
  const blocksOf = (cnt: ReturnType<typeof agg>): Block[] => {
    const res: Block[] = []
    for (let k = 0; k < SL; k++) {
      const c = cnt[k]; if (!c.n) continue
      const best = (['home', 'office', 'out'] as Loc[]).reduce((a, b) => (c[b] > c[a] ? b : a), 'home' as Loc)
      const p = c[best] / c.n; if (p < 0.6) continue
      const last = res[res.length - 1]
      if (last && last.state === best && last.to === hm(k * 30)) { last.to = hm((k + 1) * 30); last.p = Math.round(((last.p + p) / 2) * 100) / 100 }
      else res.push({ state: best, from: hm(k * 30), to: hm((k + 1) * 30), p: Math.round(p * 100) / 100 })
    }
    return res
  }
  const [ws, we] = parseWork(prof.workHours)
  const toMin = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3)
  const weekdays: Record<string, WeekdayPattern> = {}
  const all = agg(obs)
  for (let wd = 0; wd < 7; wd++) {
    const mine = obs.filter((d) => dow(d.date) === wd)
    const blocks = blocksOf(mine.length ? agg(mine) : all)
    const working = (prof.weekPattern?.[wd] ?? 'home') !== 'off'
    const free: { from: string; to: string }[] = []
    for (const b of blocks) {
      if (b.state !== 'home') continue
      let a = Math.max(toMin(b.from), 6 * 60), z = Math.min(b.to === '00:00' ? 1440 : toMin(b.to), 22 * 60 + 30)
      const parts: [number, number][] = working ? [[a, Math.min(z, ws)], [Math.max(a, we), z]] : [[a, z]]
      for (const [x, y] of parts) if (y - x >= 60) free.push({ from: hm(x), to: hm(y) })
    }
    const firstLeave = mine.map((d) => { const e = [...d.events].sort((x, y) => x.at.localeCompare(y.at)); const f = e.find((x) => x.state !== 'home'); return f ? minOfDay(f.at) : null }).filter((x): x is number => x != null).sort((a, b) => a - b)
    const lastHome = mine.map((d) => { const e = [...d.events].sort((x, y) => x.at.localeCompare(y.at)); const l = [...e].reverse().find((x, k, arr) => x.state === 'home' && k < arr.length - 1 || (x.state === 'home' && e.length > 1)); return l ? minOfDay(l.at) : null }).filter((x): x is number => x != null).sort((a, b) => a - b)
    const med = (a: number[]) => (a.length ? hm(a[Math.floor(a.length / 2)]) : null)
    const gym = free.find((f) => toMin(f.from) >= we - 30) ?? free[free.length - 1] ?? null
    weekdays[wd] = { observed: mine.length, blocks, freeHome: free, leaves: med(firstLeave), returns: med(lastHome), gymWindow: gym }
  }
  return { ready: obs.length >= PATTERN_DAYS, observedDays: obs.length, needed: PATTERN_DAYS, from: obs[0]?.date ?? null, to: obs[obs.length - 1]?.date ?? null, updatedAt: new Date().toISOString(), weekdays }
}

export type Patterns = ReturnType<typeof computePatterns>

/** When to nudge today. Before the routine is learned we use the fixed reminder times; afterwards the workout nudge
 *  moves into the usual free-at-home window and streak-at-risk alerts are added. Shared by the app and coach.mjs. */
export function reminderPlan(rem: { photo: string; workout: string; meals: string[] }, pats: Patterns | undefined, date: string) {
  const wd = pats?.ready ? pats.weekdays[dow(date)] : undefined
  const workout = wd?.gymWindow?.from ?? rem.workout
  const home0 = wd?.blocks.find((b) => b.state === 'home' && b.from >= '06:00')?.from
  return {
    source: wd ? 'patterns' as const : 'fixed' as const,
    photo: rem.photo,
    workout,
    workoutUntil: wd?.gymWindow?.to ?? null,
    meals: rem.meals,
    streakCheck: wd?.freeHome.find((f) => f.from >= '18:00')?.from ?? '20:00',
    leaves: wd?.leaves ?? null, firstHome: home0 ?? null,
  }
}

// ---------- couples / family competition ----------
/** This week's (Sat→today) verified effort: gym days, snap days and food days on target. Score = 3×gym + snap + food. */
export function weekScore(i: StreakInput) {
  const ws = weekStart(i.today); let gym = 0, snap = 0, food = 0
  for (let d = ws; d <= i.today; d = addDays(d, 1)) {
    const day = i.day(d)
    if (gymDayState(day) === 'verified') gym++
    if (snapDayState(i.body(d)) === 'verified') snap++
    const meals = day?.meals ?? []
    if (meals.length && meals.every((m) => mealV(m) === 'verified')) { const k = meals.reduce((a, m) => a + (m.kcal || 0), 0); if (k > 0 && k <= i.kcalTarget(d) * 1.05) food++ }
  }
  return { start: ws, gym, snap, food, score: gym * 3 + snap + food }
}
/** Compact calendar string for sharing: one char per day, oldest first, ending today. v verified, p pending, r rest, x missed, - rejected, . nothing yet */
export function calString(cal: Record<string, CalState>, today: string, n = 35) {
  const m: Record<string, string> = { verified: 'v', pending: 'p', rest: 'r', missed: 'x', rejected: '-' }
  return Array.from({ length: n }, (_, k) => m[cal[addDays(today, k - n + 1)] ?? ''] ?? '.').join('')
}
/** Couples mode is for a husband and wife: exactly one man and one woman. */
export function coupleAllowed(a?: string, b?: string): { ok: boolean; reason?: string } {
  if (!a || !b) return { ok: false, reason: 'Both of you need to set Male or Female in your profile first.' }
  if (a === b) return { ok: false, reason: 'Couples mode is for a husband and wife: one man and one woman. For friends, create a group on Home (+ → Add group) and send them the invite link or QR.' }
  return { ok: true }
}

// ---------------- learned habits (shared by the app and coach.mjs) ----------------
export const HABIT_MIN = 4 // samples before a learned time replaces the fixed reminder time
const medianOf = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }
/** Group meal minutes-of-day into up to 4 clusters (gap > 90 min starts a new one); keep clusters seen on enough days. */
export function mealClusters(mins: number[], minCount = HABIT_MIN) {
  const s = [...mins].sort((a, b) => a - b); const groups: number[][] = []
  for (const m of s) { const g = groups[groups.length - 1]; if (g && m - g[g.length - 1] <= 90) g.push(m); else groups.push([m]) }
  return groups.filter((g) => g.length >= minCount).sort((a, b) => b.length - a.length).slice(0, 4).map((g) => medianOf(g)!).sort((a, b) => a - b)
}
export interface Habits { snap: string | null; train: string | null; meals: string[]; samples: { snap: number; train: number; meals: number }; ready: boolean; updatedAt: string }
/** Usual times from minutes-of-day samples (snaps taken, sessions started, meals logged). */
export function learnHabits(s: { snap: number[]; train: number[]; meals: number[] }, now = new Date().toISOString()): Habits {
  const t = (xs: number[]) => (xs.length >= HABIT_MIN ? hm(medianOf(xs)!) : null)
  const meals = mealClusters(s.meals).map(hm)
  return { snap: t(s.snap), train: t(s.train), meals, samples: { snap: s.snap.length, train: s.train.length, meals: s.meals.length }, ready: !!(t(s.snap) || t(s.train) || meals.length), updatedAt: now }
}
/** Reminder times: fixed/pattern plan, nudged towards learned habits (a little before the usual snap/training, a little after usual meals). */
export function habitPlan<P extends { photo: string; workout: string; meals: string[]; source: string }>(plan: P, h: Habits | null | undefined): P & { learned: string[] } {
  if (!h?.ready) return { ...plan, learned: [] }
  const shift = (at: string, d: number) => { const [H, M] = at.split(':').map(Number); return hm(Math.max(0, H * 60 + M + d)) }
  const learned: string[] = []; const out = { ...plan }
  if (h.snap) { out.photo = shift(h.snap, -10); learned.push('photo') }
  if (h.train && plan.source !== 'patterns') { out.workout = shift(h.train, -20); learned.push('workout') }
  if (h.meals.length) { out.meals = h.meals.map((m) => shift(m, 20)); learned.push('meals') }
  return { ...out, learned }
}

/** Reminder times the coach set by hand (`coach:timing`), applied on top of the learned plan until `until` (inclusive). */
export interface Timing { photo?: string; workout?: string; meals?: string[]; streakCheck?: string; tip?: string; reason?: string; setAt?: string; until?: string }
export function applyTiming<P extends { photo: string; workout: string; meals: string[]; streakCheck: string }>(plan: P, t: Timing | null | undefined, date: string): P & { coach: string[] } {
  if (!t || (t.until && t.until < date)) return { ...plan, coach: [] }
  const out = { ...plan }; const coach: string[] = []
  for (const k of ['photo', 'workout', 'streakCheck'] as const) if (t[k]) { out[k] = t[k]!; coach.push(k) }
  if (t.meals?.length) { out.meals = t.meals; coach.push('meals') }
  return { ...out, coach }
}
