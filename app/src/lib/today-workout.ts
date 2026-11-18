// Today's workout: one concrete, startable workout (e.g. "Leg day") picked for today, plus location-aware swaps.
// Rules: the gym is 5 minutes from home, so gym workouts are only offered while the user is at home.
//   home   → planned gym day ? next gym split (Push → Pull → Legs) : next home workout; swap between gym and home workouts
//   office → indoor / home workouts only (desk-friendly first)
//   out    → "best when you get home", but indoor workouts can still be started
import { dow, type DayPlan, type Loc, type Profile, gymDays } from './model'
import { WORKOUTS, templateToWorkout, workoutById, type TrainingSession, type Workout, type WorkoutTemplate } from './training'

const GYM_SPLIT = ['gym-push', 'gym-pull', 'gym-legs']
const GYM_SPLIT4 = ['gym-upper', 'gym-lower', 'gym-push', 'gym-legs']
const HOME_ROT = ['inside-full', 'inside-core', 'inside-lower', 'inside-upper']
const OFFICE_ROT = ['inside-upper', 'inside-core', 'inside-mobility', 'inside-lower']
const KEYWORDS: [RegExp, string, string][] = [[/leg|squat/i, 'gym-legs', 'inside-lower'], [/push|chest/i, 'gym-push', 'inside-upper'], [/pull|back/i, 'gym-pull', 'inside-upper'], [/upper/i, 'gym-upper', 'inside-upper'], [/lower|glute/i, 'gym-lower', 'inside-lower'], [/core|abs|belly/i, 'gym-core', 'inside-core'], [/cardio|burn|hiit/i, 'gym-cardio', 'inside-cardio'], [/mobil|stretch|recover|rest/i, 'inside-mobility', 'inside-mobility'], [/full/i, 'gym-full', 'inside-full']]

function nextIn(rot: string[], sessions: TrainingSession[]) {
  const last = sessions.find((s) => rot.includes(s.workout)); if (!last) return rot[0]
  return rot[(rot.indexOf(last.workout) + 1) % rot.length]
}
export interface TodayWorkout { workout: Workout; why: string; gymDay: boolean; gymAllowed: boolean; notice?: string; options: Workout[]; where: Loc | 'home' }

export function todayWorkout(p: Profile, date: string, loc: Loc | undefined, plan: DayPlan | undefined, sessions: TrainingSession[], templates: WorkoutTemplate[] = [], swap?: string | null): TodayWorkout {
  const where: Loc = loc ?? (p.weekPattern?.[dow(date)] === 'office' ? 'office' : 'home')
  const gymDay = gymDays(p).includes(dow(date)); const gymAllowed = where === 'home'
  const done = sessions.filter((s) => s.endedAt).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const inside = WORKOUTS.filter((w) => w.place === 'inside' && !w.id.endsWith('-own'))
  const gym = WORKOUTS.filter((w) => w.place === 'gym' && !w.id.endsWith('-own'))
  const mine = templates.filter((t) => t.items.length).map(templateToWorkout)
  const options = [...(gymAllowed ? [...gym, ...mine.filter((w) => w.place === 'gym')] : []), ...inside, ...mine.filter((w) => w.place === 'inside')]
  let id: string; let why: string
  const planned = plan?.workout?.title || ''
  const kw = KEYWORDS.find(([re]) => re.test(planned))
  if (kw && planned) { id = gymAllowed && plan?.workout?.kind === 'gym' ? kw[1] : kw[2]; why = 'Planned by your coach' }
  else if (gymAllowed && gymDay) { id = nextIn((p.gymDaysPerWeek ?? 3) >= 4 ? GYM_SPLIT4 : GYM_SPLIT, done); why = 'Gym day · next in your split' }
  else if (where === 'office') { id = nextIn(OFFICE_ROT, done); why = 'Office day · indoor session' }
  else if (where === 'out') { id = nextIn(HOME_ROT, done); why = 'You’re out · do it when you get home' }
  else if (p.weekPattern?.[dow(date)] === 'off' && !gymDay) { id = 'inside-mobility'; why = 'Rest day · light mobility' }
  else { id = nextIn(HOME_ROT, done); why = 'Home day · no-kit session' }
  let workout = workoutById(id) ?? inside[0]
  if (!gymAllowed && workout.place === 'gym') workout = workoutById(kw?.[2] ?? 'inside-full') ?? inside[0]
  const sw = swap ? options.find((w) => w.id === swap) : undefined
  if (sw) { workout = sw; why = 'Swapped by you' }
  const notice = where === 'out' ? 'You’re out right now. Best done when you get home, insha Allah, but you can start an indoor session anywhere.' : where === 'office' ? 'At the office: indoor and home workouts only. Gym sessions open up when you’re home.' : gymDay ? undefined : 'Not a gym day, but you can swap to a gym session since you’re home.'
  return { workout, why, gymDay, gymAllowed, notice, options, where }
}
export const swapKey = (date: string) => `fc.swap.${date}`
