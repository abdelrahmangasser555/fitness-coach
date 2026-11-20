// Points: the competitive currency of partners, families and groups. Pure and Node-safe: the app, /api/progress,
// /api/coach (`together`, `game`) and the tests all call this, so every member's total is computed the same way.
//
// Each space (couple, family, group) stores its own PointsConfig on its parent document (`points`). Every member's
// device computes their own ledger from their verified data with that config and publishes it in their share.
// Who may change the config is enforced by firestore.rules: either partner, any family member, group admins only.
import { addDays, daysBetween, gymDayState, mealV, snapDayState, weekStart } from './logic.ts'

export type PointKey = 'eatDay' | 'eatWeek' | 'eatMonth' | 'trainOut' | 'trainIn' | 'streak3' | 'streakWeek' | 'snapDay'
export type PointGroup = 'eating' | 'training' | 'body'
export interface PointItem { key: PointKey; group: PointGroup; title: string; short: string; desc: string; fx: string; color: string; def: number; max: number }

/** A food day only counts once it has at least this many coach-verified items. Unlogged days never count. */
export const MIN_VERIFIED_FOODS = 2
/** On target = verified calories between these fractions of the target (day, week total or month total). */
export const TARGET_LOW = 0.7
export const TARGET_HIGH = 1.05
export const WEEK_MIN_DAYS = 4
export const MONTH_MIN_DAYS = 12

export const POINT_ITEMS: PointItem[] = [
  { key: 'eatDay', group: 'eating', title: 'Day on target', short: 'Day', fx: 'food', color: '#a3ff12', def: 3, max: 20,
    desc: 'One day where your coach-verified calories land on your target (70–105%). Only that day matters, not the week or month. The day needs at least 2 verified foods logged.' },
  { key: 'eatWeek', group: 'eating', title: 'Week on target', short: 'Week', fx: 'calendar', color: '#5ef0a0', def: 10, max: 50,
    desc: 'A Saturday–Friday week whose total verified calories are on target, even if some single days were over or under. Counts logged days only (2+ verified foods each, at least 4 days). Awarded the day after the week ends.' },
  { key: 'eatMonth', group: 'eating', title: 'Month on target', short: 'Month', fx: 'medal', color: '#19e3ff', def: 30, max: 100,
    desc: 'A calendar month whose total verified calories are on target, even if some days or weeks were not. Counts logged days only (2+ verified foods each, at least 12 days). Awarded on the 1st of the next month.' },
  { key: 'trainOut', group: 'training', title: 'Training outside', short: 'Outside', fx: 'atgym', color: '#ff2d55', def: 5, max: 20,
    desc: 'A verified training day away from home: a gym check-in or a gym session your coach confirmed. One award per day.' },
  { key: 'trainIn', group: 'training', title: 'Training inside', short: 'Inside', fx: 'inside', color: '#ff7a45', def: 3, max: 20,
    desc: 'A verified home or office workout. Counts on days without outside training (one training award per day).' },
  { key: 'streak3', group: 'training', title: '3-day streak', short: '3 days', fx: 'flame', color: '#ff9f0a', def: 5, max: 30,
    desc: 'Three verified training days in a row with no day off in between. Every full run of 3 earns it again (day 3, day 6, …). Can be set to count outside training only.' },
  { key: 'streakWeek', group: 'training', title: 'Week streak', short: 'Week', fx: 'workout', color: '#ff4fa3', def: 10, max: 50,
    desc: 'A Saturday–Friday week where you never go 2 days in a row without training. One day on, one day off is fine. Awarded the day after the week ends.' },
  { key: 'snapDay', group: 'body', title: 'Daily body snap', short: 'Snap', fx: 'photo', color: '#b07cff', def: 2, max: 10,
    desc: 'Every day you post a body snap that your coach verifies keeps your snap streak alive and earns this.' },
]
export const POINT_GROUPS: { id: PointGroup; title: string; note?: string }[] = [
  { id: 'eating', title: 'Eating', note: `A day only counts with ${MIN_VERIFIED_FOODS}+ verified foods logged. Unlogged days are skipped.` },
  { id: 'training', title: 'Training' },
  { id: 'body', title: 'Body' },
]
export const itemOf = (k: PointKey) => POINT_ITEMS.find((i) => i.key === k)!

/** How long a space's points accumulate before the total starts again. */
export type PointsPeriod = 'week' | 'month' | 'half' | 'year'
export const PERIODS: { id: PointsPeriod; label: string; phrase: string }[] = [
  { id: 'week', label: '1 week', phrase: 'This week' },
  { id: 'month', label: '1 month', phrase: 'This month' },
  { id: 'half', label: '6 months', phrase: 'These 6 months' },
  { id: 'year', label: '1 year', phrase: 'This year' },
]
const PERIOD_IDS = new Set<string>(PERIODS.map((p) => p.id))
export const periodPhrase = (p: PointsPeriod) => PERIODS.find((x) => x.id === p)?.phrase ?? 'This period'
/** Days from today until the period ends. 0 means the period ends today. */
export function daysLeftLabel(n: number) {
  if (n <= 0) return 'Ends today'
  if (n === 1) return '1 day left'
  return `${n} days left`
}

export interface PointsConfig { v: 1; values: Record<PointKey, number>; streak3Outside: boolean; period: PointsPeriod; anchor?: string; at?: string; by?: string }
export function defaultPoints(): PointsConfig {
  return { v: 1, values: Object.fromEntries(POINT_ITEMS.map((i) => [i.key, i.def])) as Record<PointKey, number>, streak3Outside: false, period: 'week' }
}
/** Accept anything (missing, old, hand-edited) and return a valid config: defaults fill gaps, values clamp to 0…max. */
export function normalizePoints(raw: unknown): PointsConfig {
  const base = defaultPoints()
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<PointsConfig>
  const vals = (r.values && typeof r.values === 'object' ? r.values : {}) as Partial<Record<PointKey, unknown>>
  for (const it of POINT_ITEMS) {
    const n = Number(vals[it.key])
    if (vals[it.key] != null && Number.isFinite(n)) base.values[it.key] = Math.max(0, Math.min(it.max, Math.round(n)))
  }
  base.streak3Outside = r.streak3Outside === true
  base.period = typeof r.period === 'string' && PERIOD_IDS.has(r.period) ? r.period : 'week'
  if (typeof r.anchor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.anchor)) base.anchor = r.anchor
  if (typeof r.at === 'string') base.at = r.at
  if (typeof r.by === 'string') base.by = r.by
  return base
}
/** Short fingerprint of the values and the period, so a share says which config it was computed with. */
export function pointsSig(c: PointsConfig) { return POINT_ITEMS.map((i) => c.values[i.key]).join('.') + (c.streak3Outside ? 'o' : 'a') + '@' + c.period + (c.anchor ? ':' + c.anchor : '') }

/** Add calendar months, clamping the day (31 Jan + 1 month → 28/29 Feb). */
export function addMonths(s: string, n: number) {
  const [y, m, d] = s.split('-').map(Number)
  const idx = m - 1 + n
  const year = y + Math.floor(idx / 12)
  const month = ((idx % 12) + 12) % 12
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10)
}
const monthEnd = (ym: string) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
const nextMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7) }

export interface PeriodWindow { period: PointsPeriod; start: string; end: string; daysLeft: number }
/** The window a space is scoring right now.
 *  No anchor: the calendar window (Sat–Fri week, calendar month, Jan–Jun / Jul–Dec, calendar year).
 *  An anchor (Reset now) repeats that length from the day the period was started, rolling forward on its own. */
export function periodWindow(today: string, cfg: { period?: PointsPeriod; anchor?: string } | undefined): PeriodWindow {
  const period: PointsPeriod = cfg?.period && PERIOD_IDS.has(cfg.period) ? cfg.period : 'week'
  const anchor = cfg?.anchor && /^\d{4}-\d{2}-\d{2}$/.test(cfg.anchor) ? cfg.anchor : undefined
  const pack = (start: string, end: string): PeriodWindow => ({ period, start, end, daysLeft: Math.max(0, daysBetween(today, end)) })
  if (!anchor) {
    if (period === 'week') { const start = weekStart(today); return pack(start, addDays(start, 6)) }
    if (period === 'month') { const start = `${today.slice(0, 7)}-01`; return pack(start, monthEnd(today.slice(0, 7))) }
    if (period === 'half') {
      const [y, m] = today.split('-').map(Number)
      return m <= 6 ? pack(`${y}-01-01`, `${y}-06-30`) : pack(`${y}-07-01`, `${y}-12-31`)
    }
    const y = today.slice(0, 4)
    return pack(`${y}-01-01`, `${y}-12-31`)
  }
  if (today < anchor) {
    if (period === 'week') return pack(anchor, addDays(anchor, 6))
    const step = period === 'month' ? 1 : period === 'half' ? 6 : 12
    return pack(anchor, addDays(addMonths(anchor, step), -1))
  }
  if (period === 'week') {
    const start = addDays(anchor, Math.floor(daysBetween(anchor, today) / 7) * 7)
    return pack(start, addDays(start, 6))
  }
  const step = period === 'month' ? 1 : period === 'half' ? 6 : 12
  let start = anchor
  for (let i = 0; i < 600; i++) {
    const end = addDays(addMonths(start, step), -1)
    if (today <= end) return pack(start, end)
    start = addMonths(start, step)
  }
  return pack(anchor, anchor)
}

export interface PointEvent { d: string; k: PointKey; p: number; n?: string }
type Meal = { id?: string; kcal?: number; status?: string; verified?: boolean; rejected?: boolean; coachNote?: string; confidence?: string }
type DayLike = { meals?: Meal[]; gym?: { verified?: boolean; rejected?: boolean }[] } | undefined
type BodyLike = { photos?: string[]; verified?: boolean; rejected?: boolean } | undefined
export interface SessionLike { date?: string; place?: string; endedAt?: string; verified?: boolean; rejected?: boolean }
export interface PointsInput { today: string; start: string; day: (d: string) => DayLike; body: (d: string) => BodyLike; kcalTarget: (d: string) => number; sessions: SessionLike[] }

/** Verified calories for a day that has enough verified foods logged, else null (the day doesn't count). */
export function foodDay(day: DayLike): number | null {
  const ok = (day?.meals ?? []).filter((m) => mealV(m) === 'verified')
  if (ok.length < MIN_VERIFIED_FOODS) return null
  return ok.reduce((a, m) => a + (m.kcal || 0), 0)
}
const onTarget = (eaten: number, target: number) => target > 0 && eaten >= target * TARGET_LOW && eaten <= target * TARGET_HIGH

/** Every point earned from `from` to today with this config. Day awards are dated that day; week and month
 *  awards are dated the day after the period ends (that's when they're earned). Days still running count only for
 *  training and snaps; eating needs the day to be over. */
export function pointsLedger(i: PointsInput, cfg: PointsConfig, from: string): PointEvent[] {
  const v = cfg.values
  const out: PointEvent[] = []
  const lo = from < i.start ? i.start : from
  const push = (d: string, k: PointKey, n?: string) => { if (v[k] > 0 && d >= lo && d <= i.today) out.push(n ? { d, k, p: v[k], n } : { d, k, p: v[k] }) }
  const sessionsOn = new Map<string, SessionLike[]>()
  for (const s of i.sessions) if (s.date && s.endedAt) sessionsOn.set(s.date, [...(sessionsOn.get(s.date) || []), s])
  const trainOn = (d: string) => {
    const ss = sessionsOn.get(d) || []
    const out = gymDayState(i.day(d) as never) === 'verified' || ss.some((s) => s.verified && !s.rejected && s.place === 'gym')
    const inside = ss.some((s) => s.verified && !s.rejected && s.place !== 'gym')
    return out ? 'out' : inside ? 'in' : null
  }
  // look back a little before `lo` so streaks and periods that end inside the window are complete
  const scanFrom = addDays(lo, -40) < i.start ? i.start : addDays(lo, -40)
  let run = 0
  for (let d = scanFrom; d <= i.today; d = addDays(d, 1)) {
    const t = trainOn(d)
    if (t === 'out') push(d, 'trainOut')
    else if (t === 'in') push(d, 'trainIn')
    const counts = cfg.streak3Outside ? t === 'out' : !!t
    run = counts ? run + 1 : d === i.today ? run : 0
    if (counts && run % 3 === 0) push(d, 'streak3', `${run} days in a row`)
    if (snapDayState(i.body(d) as never) === 'verified') push(d, 'snapDay')
    if (d < i.today) {
      const k = foodDay(i.day(d))
      if (k != null && onTarget(k, i.kcalTarget(d))) push(d, 'eatDay', `${Math.round(k)} kcal`)
    }
  }
  // weeks (Sat → Fri), finished before today
  for (let ws = weekStart(scanFrom); addDays(ws, 6) < i.today; ws = addDays(ws, 7)) {
    const award = addDays(ws, 7)
    let eaten = 0, target = 0, days = 0
    const trained: boolean[] = []
    for (let k = 0; k < 7; k++) {
      const d = addDays(ws, k)
      trained.push(d >= i.start && !!trainOn(d))
      if (d < i.start) continue
      const kc = foodDay(i.day(d)); if (kc == null) continue
      eaten += kc; target += i.kcalTarget(d); days++
    }
    if (days >= WEEK_MIN_DAYS && onTarget(eaten, target)) push(award, 'eatWeek', `${days} logged days · ${Math.round((eaten / target) * 100)}% of target`)
    const full = ws >= i.start
    if (full && trained.some(Boolean) && !trained.some((x, k) => k < 6 && !x && !trained[k + 1])) push(award, 'streakWeek', `${trained.filter(Boolean).length} of 7 days`)
  }
  // months, finished before today
  for (let ym = scanFrom.slice(0, 7); monthEnd(ym) < i.today; ym = nextMonth(ym)) {
    let eaten = 0, target = 0, days = 0
    for (let d = `${ym}-01`; d <= monthEnd(ym); d = addDays(d, 1)) {
      if (d < i.start) continue
      const kc = foodDay(i.day(d)); if (kc == null) continue
      eaten += kc; target += i.kcalTarget(d); days++
    }
    if (days >= MONTH_MIN_DAYS && onTarget(eaten, target)) push(`${nextMonth(ym)}-01`, 'eatMonth', `${days} logged days · ${Math.round((eaten / target) * 100)}% of target`)
  }
  return out.sort((a, b) => b.d.localeCompare(a.d) || POINT_ITEMS.findIndex((x) => x.key === a.k) - POINT_ITEMS.findIndex((x) => x.key === b.k))
}

export interface PointsSummary {
  v: 1; sig: string
  /** Points inside the space's current period. This is what boards rank on. */
  total: number; ps: string; pe: string; period: PointsPeriod
  /** Kept so older readers still see a week and a month. */
  week: number; month: number; ws: string; ms: string
  /** Recent awards, including days from before the current period, so a reset does not wipe the log. */
  log: PointEvent[]
}
/** The period total, plus week/month totals and a recent log. The log is wider than the period on purpose. */
export function pointsSummary(i: PointsInput, cfg: PointsConfig, logDays = 45): PointsSummary {
  const win = periodWindow(i.today, cfg)
  const ws = weekStart(i.today); const ms = `${i.today.slice(0, 7)}-01`
  const logFrom = addDays(i.today, -(logDays - 1))
  const from = [win.start, ws, ms, logFrom].reduce((a, b) => (a < b ? a : b))
  const ev = pointsLedger(i, cfg, from)
  const sum = (a: string, until = '9999-99-99') => ev.filter((e) => e.d >= a && e.d <= until).reduce((s, e) => s + e.p, 0)
  return {
    v: 1, sig: pointsSig(cfg), total: sum(win.start, win.end), ps: win.start, pe: win.end, period: win.period,
    week: sum(ws), month: sum(ms), ws, ms, log: ev.filter((e) => e.d >= logFrom),
  }
}
/** @deprecated The space period lives on the points config now. Kept so older imports still type-check. */
export type Period = PointsPeriod
/** A member's points for a board. The total counts only when it was computed for the window this config is on now.
 *  Older shares (week/month only, or a pre-Points `streaks.week.score`) still read on a default weekly board. */
export function sharePoints(s: { points?: Partial<PointsSummary>; streaks?: { week?: { score?: number } } } | undefined, today?: string, cfg?: PointsConfig): number | null {
  if (!s) return null
  const win = today && cfg ? periodWindow(today, cfg) : undefined
  if (s.points && typeof s.points.total === 'number') {
    if (win && s.points.ps && s.points.ps !== win.start) return 0
    if (win && s.points.pe && s.points.pe !== win.end) return 0
    if (!win && today && s.points.pe && (today < (s.points.ps || today) || today > s.points.pe)) return 0
    return s.points.total
  }
  if (s.points && typeof s.points.week === 'number') {
    if (cfg && (cfg.period !== 'week' || cfg.anchor)) return 0
    if (today && s.points.ws && s.points.ws !== weekStart(today)) return 0
    return s.points.week
  }
  if (cfg && (cfg.period !== 'week' || cfg.anchor)) return null
  return s.streaks?.week?.score ?? null
}
