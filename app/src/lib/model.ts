import type { Loc, GymCheckin, Reviewable, LocDay } from './logic'
export type { Loc, GymCheckin, Reviewable, LocDay, LocEvent } from './logic'
export { bmr, autoTargets, mealV, reviewV } from './logic'
import { autoTargets, bmr } from './logic'
export type DayKind = 'office' | 'home' | 'off'
export type Source = 'home' | 'mum' | 'outside' | 'groceries'
export type GymTime = 'early' | 'after3' | 'evening' | 'custom'

export interface Macros { kcal?: number; protein?: number; carbs?: number; fat?: number; fibre?: number }

export interface Profile {
  name: string
  sex?: 'male' | 'female'
  age?: number
  heightCm?: number
  weightKg?: number
  goal: string
  focus: string[]
  tz: string
  startDate: string
  weekPattern: Record<number, DayKind> // 0=Sun..6=Sat
  gymTime?: GymTime
  gymTimeCustom?: string
  gymDaysPerWeek?: number
  gymNote?: string
  workHours?: string
  budget: { total: number; out: number; groceries: number; other: number; currency: string }
  reminders: { photo: string; meals: string[]; workout: string; enabled: boolean }
  targets?: Macros & { setBy?: 'auto' | 'coach' | 'me'; note?: string }
  athletic?: string
  onboarded: boolean
  drive?: Record<string, { id: string; link: string }>
  avatar?: string // blob id
  coachName?: string
  targetWeightKg?: number
  couple?: { code: string; name?: string; sex?: 'male' | 'female'; status: 'pending' | 'active'; since: string; incoming?: boolean; points?: import('./points').PointsConfig }
  family?: { code: string; name?: string; joined: string; owner?: boolean }
  /** Groups I'm in (code = GRP-…). The group's own name/image/roles live in its shared space. */
  groups?: { code: string; name?: string; joined: string; owner?: boolean }[]
  /** Defaults per kind of space, plus per-space overrides keyed by the space document id (couple id, FAM…, GRP…). */
  /** Round 8: the home / office / out live status is off unless switched on in Settings (new flag, so existing users start off too). */
  locationOn?: boolean
  /** Round 8: muted 1:1 chats (thread ids `DM_<a>_<b>`): no push, no in-app notification. */
  mutedThreads?: string[]
  privacy?: { couple?: Privacy; family?: Privacy; group?: Privacy; spaces?: Record<string, Partial<Privacy>> }
  /** Joined from an invite link with the short setup (name, sex, background only). */
  quick?: boolean
  /** Partner code (FC-…). Set from the account; a legacy claim keeps the old one. */
  code?: string
  createdAt: string
}

export interface Privacy { streaks: boolean; gym: boolean; food: boolean; foodPhotos: boolean; location: boolean; snaps: boolean; weight: boolean }
/** Is the home / office / out status switched on? Off by default for everyone. */
export const locationOn = (p?: Pick<Profile, 'locationOn'> | null) => !!p?.locationOn
export const PRIVACY_DEFAULT: Record<'couple' | 'family' | 'group', Privacy> = {
  couple: { streaks: true, gym: true, food: true, foodPhotos: false, location: false, snaps: false, weight: false },
  family: { streaks: true, gym: true, food: false, foodPhotos: false, location: false, snaps: false, weight: false },
  group: { streaks: true, gym: true, food: false, foodPhotos: false, location: false, snaps: false, weight: false },
}

export interface FoodEntry extends Macros, Reviewable {
  id: string
  time: string // ISO
  title: string
  text?: string
  photo?: string // blob id
  source: Source
  place?: string
  cost?: number
  status: 'pending' | 'analysed'
  confidence?: 'low' | 'medium' | 'high'
  coachNote?: string
  slot?: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  userEntered?: boolean // kcal/protein typed by the user (unverified until the coach reviews)
  session?: string // training session id when logged during training mode
  photoRemoved?: { at: string; reason?: string } // coach removed a non-food image
}
export interface WorkoutLog { id: string; time: string; kind: 'gym' | 'home' | 'office' | 'walk' | 'other'; title: string; minutes: number; kcal?: number; done: string[]; note?: string }
export interface DayLog { location?: Loc; meals: FoodEntry[]; workouts: WorkoutLog[]; gym?: GymCheckin[]; water?: number; note?: string; checkin?: string }

export interface PlanMeal { slot: string; title: string; items?: string[]; where?: string; source?: Source; kcal?: number; protein?: number; cost?: number; time?: string }
export interface PlanWorkout { kind: 'gym' | 'home' | 'office' | 'rest' | 'walk'; title: string; minutes: number; when?: string; blocks: { name: string; detail: string }[]; note?: string }
export interface DayPlan { date: string; targets?: Macros; meals: PlanMeal[]; workout?: PlanWorkout; workoutAlt?: PlanWorkout; note?: string; by: 'coach' | 'auto'; updatedAt?: string }

export interface BlobMeta { id: string; kind: 'food' | 'body' | 'scan' | 'gym' | 'profile' | 'pantry' | 'chat' | 'memory'; mime: string; w: number; h: number; bytes: number; chunks: string[]; thumb: string[]; date: string; pose?: string; drive?: { status: 'pending' | 'done'; fileId?: string; link?: string }; createdAt: string; name?: string }
export interface BodyDay extends Reviewable { date: string; photos: string[]; weightKg?: number; waistCm?: number; note?: string }
export interface BodyScan { id: string; date: string; weightKg?: number; bodyFatPct?: number; muscleKg?: number; visceral?: number; waistCm?: number; bmr?: number; waterPct?: number; note?: string; photo?: string }
export type { Pantry, PantryItem } from './pantry'
export interface Expense { id: string; date: string; amount: number; cat: 'out' | 'groceries' | 'other'; note?: string }
export interface CoachNote { id: string; date: string; title: string; body: string; kind?: 'tip' | 'plan' | 'win' | 'warn'; at?: string; mood?: string }

export const K = {
  profile: 'profile',
  day: (d: string) => `day:${d}`,
  plan: (d: string) => `plan:${d}`,
  body: (d: string) => `body:${d}`,
  blob: (id: string) => `blob:${id}`,
  scans: 'scans',
  pantry: 'pantry',
  exp: (ym: string) => `exp:${ym}`,
  notes: 'coach:notes',
  push: (dev: string) => `push:${dev}`,
  loc: (d: string) => `loc:${d}`,
  patterns: 'patterns',
  session: (id: string) => `session:${id}`,
  active: 'train:active',
  rest: 'train:rest',
  lastRun: 'coach:lastRun',
  habits: 'coach:habits',
  nack: (d: string, dev: string) => `nack:${d}:${dev}`,
}

// ---------- dates (Africa/Cairo by default) ----------
export const TZ = 'Africa/Cairo'
export function today(tz = TZ) { return ymd(new Date(), tz) }
export function ymd(d: Date, tz = TZ) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  return p
}
export function addDays(s: string, n: number) { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
export function dow(s: string) { return new Date(s + 'T12:00:00Z').getUTCDay() }
export function weekStart(s: string) { const d = dow(s); return addDays(s, -((d + 1) % 7)) } // week starts Saturday (Egypt)
export function fmtDate(s: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) { return new Date(s + 'T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' }) }
export function fmtTime(iso?: string | null): string {
  if (!iso) return ''
  if (/^\d{1,2}:\d{2}$/.test(iso)) return iso
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
export function nowHM(tz = TZ) { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()) }
export function uid() { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4) }
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// ---------- targets ----------
export function baseTargets(p: Profile) {
  const a = autoTargets(p)
  const t = p.targets
  return { kcal: t?.kcal ?? a.kcal, protein: t?.protein ?? a.protein, carbs: t?.carbs ?? a.carbs, fat: t?.fat ?? a.fat, fibre: t?.fibre ?? a.fibre, estimated: !t?.kcal && a.estimated }
}
export function sumMacros(m: FoodEntry[]) {
  return m.reduce((a, e) => ({ kcal: a.kcal + (e.kcal || 0), protein: a.protein + (e.protein || 0), carbs: a.carbs + (e.carbs || 0), fat: a.fat + (e.fat || 0), fibre: a.fibre + (e.fibre || 0) }), { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 })
}

/** Weekly balance: overshoot earlier in the week is paid back gently over the next 1-2 days. */
export function adaptiveTarget(p: Profile, date: string, getDay: (d: string) => DayLog | undefined, getPlan: (d: string) => DayPlan | undefined) {
  const base = baseTargets(p)
  const ws = weekStart(date)
  const days: { date: string; target: number; eaten: number; logged: boolean }[] = []
  let carry = 0
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i)
    const plan = getPlan(d)
    let t = plan?.targets?.kcal ?? base.kcal
    if (!plan?.targets?.kcal) t = Math.round(t - carry)
    const floor = Math.max(1500, (bmr(p) ?? 1700) * 0.95)
    t = Math.max(floor, Math.min(base.kcal + 250, t))
    const log = getDay(d)
    const eaten = log ? sumMacros(log.meals).kcal : 0
    const logged = !!log && log.meals.length > 0
    days.push({ date: d, target: t, eaten, logged })
    if (d < date && logged) {
      const over = eaten - t
      carry = over > 0 ? Math.min(450, over / 2) : Math.max(-200, over / 3)
    } else if (d < date) carry = 0
  }
  const todayT = days.find((x) => x.date === date)!.target
  const weekTarget = days.reduce((a, d) => a + d.target, 0)
  const weekEaten = days.reduce((a, d) => a + d.eaten, 0)
  const adj = todayT - base.kcal
  return { base, today: todayT, adj, days, weekTarget, weekEaten }
}

// ---------- workouts ----------
export type Session = { id: string; kind: 'gym' | 'home' | 'office' | 'rest' | 'walk'; title: string; subtitle: string; minutes: number; kcal: number; blocks: { name: string; detail: string }[] }
export const GYM: Session[] = [
  { id: 'gA', kind: 'gym', title: 'Lower + Core', subtitle: 'Legs strength, lower-belly focus', minutes: 50, kcal: 380, blocks: [
    { name: 'Warm-up', detail: '5 min bike + hip openers' },
    { name: 'Back squat', detail: '4 × 6-8, 2 min rest' },
    { name: 'Romanian deadlift', detail: '3 × 8-10' },
    { name: 'Walking lunges', detail: '3 × 12 / leg' },
    { name: 'Hanging leg raise', detail: '4 × 10-12, slow down' },
    { name: 'Cable crunch', detail: '3 × 12-15' },
    { name: 'Finisher', detail: '8 min incline walk, 10-12%' },
  ] },
  { id: 'gB', kind: 'gym', title: 'Upper Push + Pull', subtitle: 'Chest, back, shoulders density', minutes: 50, kcal: 340, blocks: [
    { name: 'Warm-up', detail: 'Band pull-aparts, scap push-ups' },
    { name: 'Bench press', detail: '4 × 6-8' },
    { name: 'Weighted pull-ups', detail: '4 × 5-8' },
    { name: 'Overhead press', detail: '3 × 8' },
    { name: 'Chest-supported row', detail: '3 × 10' },
    { name: 'Dips', detail: '3 × max-2' },
    { name: 'Hollow body hold', detail: '3 × 40 s' },
  ] },
  { id: 'gC', kind: 'gym', title: 'Full Body Power', subtitle: 'Metabolic, fat-burning circuit', minutes: 45, kcal: 420, blocks: [
    { name: 'Warm-up', detail: '5 min rower' },
    { name: 'Trap-bar deadlift', detail: '4 × 5' },
    { name: 'Push press', detail: '4 × 6' },
    { name: 'KB swings', detail: '4 × 15' },
    { name: 'Rower intervals', detail: '8 × 30 s hard / 30 s easy' },
    { name: 'Pallof press', detail: '3 × 12 / side' },
  ] },
  { id: 'gD', kind: 'gym', title: 'Gymnast Strength', subtitle: 'Your 17-year base, rebuilt', minutes: 45, kcal: 300, blocks: [
    { name: 'Wrist + shoulder prep', detail: '5 min' },
    { name: 'Handstand practice', detail: '6 × 30 s wall / free' },
    { name: 'Ring rows → ring dips', detail: '4 × 8 each' },
    { name: 'L-sit', detail: '6 × 10-15 s' },
    { name: 'Dragon flag negatives', detail: '4 × 4' },
    { name: 'Pistol squat', detail: '3 × 5 / leg' },
  ] },
]
export const QUICK: Record<'home' | 'office', Session> = {
  home: { id: 'qH', kind: 'home', title: '20-min Home Burn', subtitle: 'EMOM, no equipment', minutes: 20, kcal: 200, blocks: [
    { name: 'Min 1', detail: '20 push-ups (tempo 2-0-1)' },
    { name: 'Min 2', detail: '20 air squats' },
    { name: 'Min 3', detail: '40 s hollow hold' },
    { name: 'Min 4', detail: '10 burpees' },
    { name: 'Repeat', detail: '× 5 rounds = 20 min' },
  ] },
  office: { id: 'qO', kind: 'office', title: '20-min Desk Reset', subtitle: 'No sweat-through, between calls', minutes: 20, kcal: 120, blocks: [
    { name: 'Incline push-ups (desk)', detail: '3 × 20' },
    { name: 'Chair squats', detail: '3 × 20' },
    { name: 'Wall sit', detail: '3 × 45 s' },
    { name: 'Plank', detail: '3 × 45 s' },
    { name: 'Stairs', detail: '5 min easy climbs' },
  ] },
}
export const REST: Session = { id: 'r', kind: 'rest', title: 'Recovery', subtitle: '8k steps + mobility', minutes: 15, kcal: 80, blocks: [
  { name: 'Walk', detail: '8,000 steps across the day' },
  { name: 'Mobility', detail: '10 min hips + thoracic' },
] }

/** Which weekdays are gym days, preferring home days (gym is 5 min from home). */
export function gymDays(p: Profile): number[] {
  const n = Math.max(2, Math.min(4, p.gymDaysPerWeek ?? 3))
  const order = [0, 1, 2, 3, 4, 5, 6]
  const score = (d: number) => (p.weekPattern?.[d] === 'home' ? 0 : p.weekPattern?.[d] === 'off' ? 1 : 2)
  const picked: number[] = []
  const sorted = order.slice().sort((a, b) => score(a) - score(b) || a - b)
  const adj = (x: number, d: number) => Math.abs(x - d) === 1 || Math.abs(x - d) === 6
  for (const d of sorted) { if (picked.length >= n) break; if (!picked.some((x) => adj(x, d))) picked.push(d) }
  for (const d of sorted) if (picked.length < n && !picked.includes(d)) picked.push(d)
  return picked.sort()
}
export function sessionFor(p: Profile, date: string, loc: Loc | undefined): { main: Session; alt: Session; isGymDay: boolean } {
  const d = dow(date)
  const gd = gymDays(p)
  const kind = p.weekPattern?.[d] ?? 'home'
  const where: 'home' | 'office' = loc === 'office' || (!loc && kind === 'office') ? 'office' : 'home'
  const isGymDay = gd.includes(d)
  const idx = Math.floor((new Date(date + 'T12:00:00Z').getTime() / 86400000)) // stable rotation
  const gymSession = GYM[(Math.max(0, gd.indexOf(d)) + Math.floor(idx / 7) * gd.length) % (gd.length >= 4 ? 4 : 3)]
  if (isGymDay && where === 'home' && loc !== 'out') return { main: gymSession, alt: QUICK.home, isGymDay }
  if (isGymDay) return { main: QUICK[where], alt: gymSession, isGymDay }
  return { main: kind === 'off' ? REST : QUICK[where], alt: REST, isGymDay }
}
export function gymWindow(p: Profile) {
  switch (p.gymTime) {
    case 'early': return '06:00 – 06:50'
    case 'after3': return '15:30 – 16:30'
    case 'evening': return '19:00 – 20:00'
    case 'custom': return p.gymTimeCustom || 'Custom'
    default: return '15:30 – 16:30'
  }
}

export const DEFAULT_PROFILE = (name = ''): Profile => ({
  name,
  goal: 'Recomposition: lose lower-belly fat, get leaner, firmer and stronger',
  focus: ['Lower belly fat', 'Firmer muscle', 'Strength'],
  tz: TZ,
  startDate: today(),
  weekPattern: { 0: 'home', 1: 'office', 2: 'office', 3: 'home', 4: 'office', 5: 'off', 6: 'off' },
  gymDaysPerWeek: 3,
  gymTime: 'after3',
  budget: { total: 6000, out: 2400, groceries: 2600, other: 1000, currency: 'EGP' },
  reminders: { photo: '08:30', meals: ['14:00', '21:00'], workout: '16:00', enabled: true },
  onboarded: false,
  createdAt: new Date().toISOString(),
})
