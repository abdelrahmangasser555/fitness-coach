// XP, levels, quests and achievements. Pure: the app, /api/progress and `coach.mjs game` all call this.
// XP is personal (see XP below). Competitive Points live in ./points.ts.
import { addDays, autoTargets, gymStreak, mealV, snapDayState, weekStart, type StreakInput } from './logic.ts'

export const REST_FLOOR = 15

/** Place on one board. Only people strictly ahead count, so a tie shares the place. */
export function placeOf(mine: number, others: number[]) {
  return 1 + others.filter((s) => s > mine).length
}
/** One rank per board that has someone else on it. Same helper for the app and /api/progress. Points are set per
 *  space, so a board may carry its own `mine`; otherwise the shared `mine` is used. */
export function ranksFor(mine: number, boards: { others: number[]; mine?: number }[]) {
  return boards.filter((b) => b.others.length > 0).map((b) => placeOf(b.mine ?? mine, b.others))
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

/** XP is personal: it rewards finishing YOUR plan, so it scales with your own goals and is never used to rank people.
 *  - Training: a week of your gym goal is worth TRAIN_WEEK XP whatever the goal, so 3×/week earns 50 per session
 *    and 6×/week 25. Sessions beyond the weekly goal earn half.
 *  - Weight: reaching your whole weight goal is worth WEIGHT_GOAL XP, so each kg is worth more on a smaller goal.
 *  - Food on target and verified snaps are daily goals, the same for everyone.
 *  - Weekly quests use your own gym goal and pay their XP every week you complete them. */
export const XP = { trainWeek: 150, pendingShare: 0.2, extraShare: 0.5, snap: 20, food: 25, weightGoal: 200, pr: 30 } as const
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
export function xpRates(profile: { gymDaysPerWeek?: number; weightKg?: number; targetWeightKg?: number }, startW?: number) {
  const goalDays = clamp(Math.round(profile.gymDaysPerWeek ?? 3), 1, 7)
  const session = Math.round(XP.trainWeek / goalDays)
  const from = startW ?? profile.weightKg; const to = profile.targetWeightKg
  const goalKg = from != null && to != null && Math.abs(from - to) >= 0.5 ? Math.abs(from - to) : 5
  const kg = clamp(Math.round(XP.weightGoal / goalKg), 10, 100)
  return { goalDays, session, extra: Math.round(session * XP.extraShare), pending: Math.round(session * XP.pendingShare), kg, goalKg: Math.round(goalKg * 10) / 10, snap: XP.snap, food: XP.food, pr: XP.pr }
}
export const LEVEL_TITLES = ['Rookie', 'Starter', 'Regular', 'Committed', 'Athlete', 'Grinder', 'Machine', 'Elite', 'Champion', 'Legend'] as const
export function levelTitle(level: number) { return LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.floor((Math.max(1, level) - 1) / 3))] }

export interface PR { id: string; name: string; kg?: number; reps?: number; date: string }
export interface Achievement { id: string; title: string; detail: string; unlocked: boolean; progress: number; goal: number }
export interface Quest { id: string; title: string; progress: number; goal: number; xp: number; desc?: string }
export type XpPart = 'training' | 'food' | 'snaps' | 'weight' | 'records' | 'quests'
export interface GameState {
  xp: number
  xpWeek: number
  xpParts: Record<XpPart, number>
  rates: ReturnType<typeof xpRates>
  level: Level
  title: string
  streakDays: number
  streakBest: number
  calendar: { date: string; state: string }[]
  achievements: Achievement[]
  quests: Quest[]
  questDone: number
  prs: PR[]
  week: { gym: number; snap: number; food: number; train: number }
  weight?: { start?: number; now?: number; target?: number; lost: number; toward: number }
  toward: { date: string; value: number }[]
}

type Entry = { v?: unknown }
type Day = { meals?: { kcal?: number; status?: string; verified?: boolean; rejected?: boolean; coachNote?: string; confidence?: string }[]; gym?: { verified?: boolean; rejected?: boolean }[] }
type Body = { photos?: string[]; weightKg?: number; verified?: boolean; rejected?: boolean }
type Session = { date?: string; endedAt?: string; verified?: boolean; rejected?: boolean; title?: string; place?: string; exercises?: { id: string; name: string; kind?: string; sets?: { kg?: number; reps?: number; done?: boolean }[] }[] }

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
  const foodOk = (d: string) => {
    const meals = val<Day>(state, `day:${d}`)?.meals ?? []
    if (!meals.length || !meals.every((m) => mealV(m) === 'verified')) return false
    const k = meals.reduce((a, m) => a + (m.kcal || 0), 0)
    return k > 0 && k <= kcalOf(d) * 1.05
  }

  // weight first: the XP per kg depends on the size of the goal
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
  const gaining = target != null && startW != null && target > startW
  const toward = startW != null && nowW != null ? Math.max(0, Math.round((gaining ? nowW - startW : startW - nowW) * 10) / 10) : 0
  const rates = xpRates(profile, startW)

  // per week (Sat → Fri) since the start: training XP against the weekly goal, and quests
  const parts: Record<XpPart, number> = { training: 0, food: 0, snaps: 0, weight: 0, records: 0, quests: 0 }
  let xpWeek = 0
  let quests: Quest[] = []
  for (let w = weekStart(start); w <= ws; w = addDays(w, 7)) {
    const end = addDays(w, 6) < today ? addDays(w, 6) : today
    const inWeek = sessions.filter((s) => s.date && s.date >= w && s.date <= end && s.date >= start)
    const verified = inWeek.filter((s) => s.verified).sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    const pend = inWeek.filter((s) => !s.verified && !s.rejected).length
    const train = verified.slice(0, rates.goalDays).length * rates.session + verified.slice(rates.goalDays).length * rates.extra + pend * rates.pending
    let snapD = 0, foodD = 0, snapDays = 0, mealDays = 0
    const trained = new Set<string>()
    for (const s of inWeek) if (!s.rejected) trained.add(s.date!)
    for (let d = w; d <= end; d = addDays(d, 1)) {
      if (d < start) continue
      const body = val<Body>(state, `body:${d}`)
      if (snapDayState(body) === 'verified') snapD++
      if (body?.photos?.length) snapDays++
      if ((val<Day>(state, `day:${d}`)?.meals ?? []).length) mealDays++
      if (foodOk(d)) foodD++
    }
    const q: Quest[] = [
      { id: 'train', title: `Train ${rates.goalDays} day${rates.goalDays === 1 ? '' : 's'}`, progress: Math.min(rates.goalDays, trained.size), goal: rates.goalDays, xp: 40, desc: `Finish a verified training session on ${rates.goalDays} different day${rates.goalDays === 1 ? '' : 's'} this week, at the gym or at home. Your weekly goal from your plan.` },
      { id: 'snap', title: 'Snap 3 days', progress: Math.min(3, snapDays), goal: 3, xp: 30, desc: 'Take your daily progress snap on 3 different days this week. Same spot, same light, so the before / after tells the truth.' },
      { id: 'meals', title: 'Log food 5 days', progress: Math.min(5, mealDays), goal: 5, xp: 30, desc: 'Log what you eat on 5 days this week. A photo or a quick “I ate…” both count.' },
      { id: 'target', title: 'On target 3 days', progress: Math.min(3, foodD), goal: 3, xp: 40, desc: 'Finish 3 days this week inside your calorie target with meals your coach verified.' },
    ]
    const qx = q.filter((x) => x.progress >= x.goal).reduce((a, x) => a + x.xp, 0)
    parts.training += train; parts.snaps += snapD * rates.snap; parts.food += foodD * rates.food; parts.quests += qx
    if (w === ws) { quests = q; xpWeek = train + snapD * rates.snap + foodD * rates.food + qx }
  }
  const prs = personalRecords(sessions)
  parts.weight = Math.floor(toward) * rates.kg
  parts.records = Math.min(prs.length, 12) * rates.pr
  xpWeek += prs.filter((p) => p.date >= ws).length * rates.pr
  const xp = Object.values(parts).reduce((a, b) => a + b, 0)

  const rank1 = (extra.ranks || []).some((r) => r === 1)
  let weekGym = 0, weekSnap = 0, weekFood = 0
  for (let d = ws; d <= today; d = addDays(d, 1)) {
    if (val<Day>(state, `day:${d}`)?.gym?.some((g) => g.verified)) weekGym++
    if (snapDayState(val<Body>(state, `body:${d}`)) === 'verified') weekSnap++
    if (foodOk(d)) weekFood++
  }
  let snapAll = 0, foodAll = 0
  for (let d = start; d <= today; d = addDays(d, 1)) { if (snapDayState(val<Body>(state, `body:${d}`)) === 'verified') snapAll++; if (foodOk(d)) foodAll++ }
  const cal = Object.entries(gym.cal).map(([date, state]) => ({ date, state })).filter((x) => x.date <= today).slice(-35)
  const achievements: Achievement[] = [
    { id: 'first-workout', title: 'First workout', detail: 'Finish a session', unlocked: sessions.length > 0, progress: Math.min(1, sessions.length), goal: 1 },
    { id: 'streak-7', title: '7-day streak', detail: 'Seven days of training without a three-day gap', unlocked: gym.best >= 7 || gym.days >= 7, progress: Math.min(7, Math.max(gym.days, gym.best)), goal: 7 },
    { id: 'verified-meal', title: 'Coach-verified meal', detail: 'A meal your coach has checked', unlocked: foodAll > 0, progress: Math.min(1, foodAll), goal: 1 },
    { id: 'meals-7', title: 'Seven tidy food days', detail: 'Seven days on target, verified', unlocked: foodAll >= 7, progress: Math.min(7, foodAll), goal: 7 },
    { id: 'first-pr', title: 'First personal record', detail: 'A heaviest set or most reps', unlocked: prs.length > 0, progress: Math.min(1, prs.length), goal: 1 },
    { id: 'kg-1', title: '1 kg down', detail: 'A kilogram toward your target', unlocked: lost >= 1, progress: Math.min(1, lost), goal: 1 },
    { id: 'kg-3', title: '3 kg down', detail: 'Three kilograms, steadily', unlocked: lost >= 3, progress: Math.min(3, lost), goal: 3 },
    { id: 'kg-5', title: '5 kg down', detail: 'Five kilograms toward the goal', unlocked: lost >= 5, progress: Math.min(5, lost), goal: 5 },
    { id: 'snap-7', title: 'Snap week', detail: 'Seven verified daily snaps', unlocked: snapAll >= 7, progress: Math.min(7, snapAll), goal: 7 },
    { id: 'group-win', title: 'Group win', detail: 'Lead your partner, family or a group on points', unlocked: rank1, progress: rank1 ? 1 : 0, goal: 1 },
  ]
  const level = levelOf(xp)
  return {
    xp, xpWeek, xpParts: parts, rates, level, title: levelTitle(level.level), streakDays: gym.days, streakBest: gym.best, calendar: cal,
    achievements, quests, questDone: quests.filter((q) => q.progress >= q.goal).length,
    prs: prs.slice(0, 8),
    week: { gym: weekGym, snap: weekSnap, food: weekFood, train: quests[0]?.progress ?? 0 },
    weight: { start: startW, now: nowW, target, lost, toward },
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
