// XP, levels, quests and achievements. Pure: the app, /api/progress and `coach.mjs game` all call this.
import { addDays, autoTargets, gymStreak, mealV, snapDayState, weekStart, type StreakInput } from './logic.ts'

export const REST_FLOOR = 15

/** Place on one board. Only people strictly ahead count, so a tie shares the place. */
export function placeOf(mine: number, others: number[]) {
  return 1 + others.filter((s) => s > mine).length
}
/** One rank per board that has someone else on it. Same helper for the app and /api/progress. */
export function ranksFor(mine: number, boards: { others: number[] }[]) {
  return boards.filter((b) => b.others.length > 0).map((b) => placeOf(mine, b.others))
}
/** -15s / +15s never land under 15 seconds. */
export function adjustRest(seconds: number, delta: number) {
  return Math.max(REST_FLOOR, Math.round(seconds + delta))
}

export interface Level { level: number; xp: number; into: number; span: number; pct: number }
/** Level 1 is free. Each next level asks for a little more XP than the last. */
export function levelOf(xp: number): Level {
  let level = 1
  let floor = 0
  let span = 100
  const safe = Math.max(0, Math.floor(xp))
  while (safe >= floor + span && level < 99) { floor += span; level++; span = 80 + level * 40 }
  const into = safe - floor
  return { level, xp: safe, into, span, pct: Math.min(1, into / span) }
}

export const XP = { session: 50, pendingSession: 10, snap: 20, food: 25, kg: 40, pr: 30 } as const

export interface PR { id: string; name: string; kg?: number; reps?: number; date: string }
export interface Achievement { id: string; title: string; detail: string; unlocked: boolean; progress: number; goal: number }
export interface Quest { id: string; title: string; progress: number; goal: number; xp: number }
export interface GameState {
  xp: number
  level: Level
  streakDays: number
  streakBest: number
  calendar: { date: string; state: string }[]
  achievements: Achievement[]
  quests: Quest[]
  questDone: number
  prs: PR[]
  week: { gym: number; snap: number; food: number; score: number }
  weight?: { start?: number; now?: number; target?: number; lost: number }
  toward: { date: string; value: number }[]
}

type Entry = { v?: unknown }
type Day = { meals?: { kcal?: number; status?: string; verified?: boolean; rejected?: boolean; coachNote?: string; confidence?: string }[]; gym?: { verified?: boolean; rejected?: boolean }[] }
type Body = { photos?: string[]; weightKg?: number; verified?: boolean; rejected?: boolean }
type Session = { date?: string; endedAt?: string; verified?: boolean; rejected?: boolean; title?: string; exercises?: { id: string; name: string; kind?: string; sets?: { kg?: number; reps?: number; done?: boolean }[] }[] }

function val<T>(state: Record<string, Entry>, k: string): T | undefined {
  return state[k]?.v as T | undefined
}

export function gameFromEntries(state: Record<string, Entry>, today: string, extra: { ranks?: number[] } = {}): GameState {
  const profile = val<{ startDate?: string; weightKg?: number; targetWeightKg?: number; targets?: { kcal?: number }; sex?: 'male' | 'female'; age?: number; heightCm?: number; gymDaysPerWeek?: number }>(state, 'profile') || {}
  const start = profile.startDate && profile.startDate <= today ? profile.startDate : today
  const kcalOf = (d: string) => {
    const plan = val<{ targets?: { kcal?: number } }>(state, `plan:${d}`)
    return plan?.targets?.kcal || profile.targets?.kcal || autoTargets(profile).kcal
  }
  const input = {
    today, start,
    day: (d: string) => val<Day>(state, `day:${d}`),
    body: (d: string) => val<Body>(state, `body:${d}`),
    kcalTarget: kcalOf,
  } as StreakInput
  const gym = gymStreak(input)
  const sessions = Object.keys(state).filter((k) => k.startsWith('session:') && (val<Session>(state, k))?.endedAt).map((k) => val<Session>(state, k)!)
  const ws = weekStart(today)
  let weekGym = 0, weekSnap = 0, weekFood = 0, trainDays = 0, snapDays = 0, mealDays = 0, onTarget = 0
  const trained = new Set<string>()
  for (const s of sessions) if (s.date && s.date >= ws && s.date <= today && !s.rejected) trained.add(s.date)
  trainDays = trained.size
  for (let d = ws; d <= today; d = addDays(d, 1)) {
    const day = val<Day>(state, `day:${d}`)
    const body = val<Body>(state, `body:${d}`)
    if (day?.gym?.some((g) => g.verified)) weekGym++
    if (snapDayState(body) === 'verified') weekSnap++
    if (body?.photos?.length) snapDays++
    const meals = day?.meals ?? []
    if (meals.length) mealDays++
    if (meals.length && meals.every((m) => mealV(m) === 'verified')) {
      const k = meals.reduce((a, m) => a + (m.kcal || 0), 0)
      if (k > 0 && k <= kcalOf(d) * 1.05) { weekFood++; onTarget++ }
    }
  }
  const verifiedSessions = sessions.filter((s) => s.verified).length
  const pendingSessions = sessions.filter((s) => !s.verified && !s.rejected).length
  let snapXp = 0
  for (let d = start; d <= today; d = addDays(d, 1)) if (snapDayState(val<Body>(state, `body:${d}`)) === 'verified') snapXp++
  let foodXp = 0
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const meals = val<Day>(state, `day:${d}`)?.meals ?? []
    if (meals.length && meals.every((m) => mealV(m) === 'verified')) {
      const k = meals.reduce((a, m) => a + (m.kcal || 0), 0)
      if (k > 0 && k <= kcalOf(d) * 1.05) foodXp++
    }
  }
  const weights: { date: string; value: number }[] = []
  if (profile.weightKg) weights.push({ date: start, value: profile.weightKg })
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const w = val<Body>(state, `body:${d}`)?.weightKg
    if (w) weights.push({ date: d, value: w })
  }
  const scans = val<{ date: string; weightKg?: number }[]>(state, 'scans') || []
  for (const s of scans) if (s.weightKg && s.date <= today) weights.push({ date: s.date, value: s.weightKg })
  weights.sort((a, b) => a.date.localeCompare(b.date))
  const nowW = weights.length ? weights[weights.length - 1].value : profile.weightKg
  const startW = weights[0]?.value ?? profile.weightKg
  const target = profile.targetWeightKg
  const lost = startW != null && nowW != null && nowW < startW ? Math.round((startW - nowW) * 10) / 10 : 0
  const prs = personalRecords(sessions)
  const rank1 = (extra.ranks || []).some((r) => r === 1)
  const xp = verifiedSessions * XP.session + pendingSessions * XP.pendingSession + snapXp * XP.snap + foodXp * XP.food + Math.floor(lost) * XP.kg + Math.min(prs.length, 12) * XP.pr + (rank1 ? 40 : 0)
  const cal = Object.entries(gym.cal).map(([date, state]) => ({ date, state })).filter((x) => x.date <= today).slice(-35)
  const achievements: Achievement[] = [
    { id: 'first-workout', title: 'First workout', detail: 'Finish a session', unlocked: sessions.length > 0, progress: Math.min(1, sessions.length), goal: 1 },
    { id: 'streak-7', title: '7-day streak', detail: 'Seven days of training without a three-day gap', unlocked: gym.best >= 7 || gym.days >= 7, progress: Math.min(7, Math.max(gym.days, gym.best)), goal: 7 },
    { id: 'verified-meal', title: 'Coach-verified meal', detail: 'A meal your coach has checked', unlocked: foodXp > 0, progress: Math.min(1, foodXp), goal: 1 },
    { id: 'meals-7', title: 'Seven tidy food days', detail: 'Seven days on target, verified', unlocked: foodXp >= 7, progress: Math.min(7, foodXp), goal: 7 },
    { id: 'first-pr', title: 'First personal record', detail: 'A heaviest set or most reps', unlocked: prs.length > 0, progress: Math.min(1, prs.length), goal: 1 },
    { id: 'kg-1', title: '1 kg down', detail: 'A kilogram toward your target', unlocked: lost >= 1, progress: Math.min(1, lost), goal: 1 },
    { id: 'kg-3', title: '3 kg down', detail: 'Three kilograms, steadily', unlocked: lost >= 3, progress: Math.min(3, lost), goal: 3 },
    { id: 'kg-5', title: '5 kg down', detail: 'Five kilograms toward the goal', unlocked: lost >= 5, progress: Math.min(5, lost), goal: 5 },
    { id: 'snap-7', title: 'Snap week', detail: 'Seven verified daily snaps', unlocked: snapXp >= 7, progress: Math.min(7, snapXp), goal: 7 },
    { id: 'group-win', title: 'Group win', detail: 'Finish a week in first place', unlocked: rank1, progress: rank1 ? 1 : 0, goal: 1 },
  ]
  const quests: Quest[] = [
    { id: 'train', title: 'Train 3 days', progress: Math.min(3, trainDays), goal: 3, xp: 40 },
    { id: 'snap', title: 'Snap 3 days', progress: Math.min(3, snapDays), goal: 3, xp: 30 },
    { id: 'meals', title: 'Log food 5 days', progress: Math.min(5, mealDays), goal: 5, xp: 30 },
    { id: 'target', title: 'On target 3 days', progress: Math.min(3, onTarget), goal: 3, xp: 40 },
  ]
  return {
    xp, level: levelOf(xp), streakDays: gym.days, streakBest: gym.best, calendar: cal,
    achievements, quests, questDone: quests.filter((q) => q.progress >= q.goal).length,
    prs: prs.slice(0, 8),
    week: { gym: weekGym, snap: weekSnap, food: weekFood, score: weekGym * 3 + weekSnap + weekFood },
    weight: { start: startW, now: nowW, target, lost },
    toward: weights,
  }
}

function personalRecords(sessions: Session[]): PR[] {
  const best = new Map<string, PR>()
  const ordered = [...sessions].filter((s) => s.date).sort((a, b) => a.date!.localeCompare(b.date!))
  for (const s of ordered) for (const ex of s.exercises || []) for (const set of ex.sets || []) {
    if (!set.done) continue
    const cur = best.get(ex.id) || { id: ex.id, name: ex.name, date: s.date! }
    let improved = !best.has(ex.id)
    if (set.kg && (!cur.kg || set.kg > cur.kg)) { cur.kg = set.kg; improved = true }
    if (set.reps && (!cur.reps || set.reps > cur.reps)) { cur.reps = set.reps; improved = true }
    if (improved) { cur.date = s.date!; best.set(ex.id, cur) }
  }
  return [...best.values()].sort((a, b) => b.date.localeCompare(a.date))
}
