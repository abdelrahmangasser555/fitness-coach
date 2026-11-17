// Training catalogue + session model. Pure and import-free so `node scripts/coach.mjs` can import it directly
// (Node strips the types). Exercise illustrations live in app/src/assets/ex/ex-<id>.webp and ex-f-<id>.webp.

import { parseRows, VIDEOS, CATS, EQUIP, type Cat, type Equip } from './catalog.ts'
import { VIDEOS_AUTO } from './videos-auto.ts'
export { CATS, EQUIP }
export type { Cat, Equip }

export type Place = 'inside' | 'gym'
/** reps: bodyweight reps per set · weighted: kg + reps per set · time: seconds held per set · cardio: minutes (+ km) */
export type ExKind = 'reps' | 'weighted' | 'time' | 'cardio'
export interface Video { id?: string; channel?: string; url?: string }
export interface Exercise { id: string; name: string; kind: ExKind; cat?: Cat; equip?: Equip; sets: number; reps?: number; sec?: number; min?: number; rest: number; cue: string; video: Video; custom?: boolean; icon?: string }
/** A user-made exercise, saved under `ex:custom` and offered in every later session. */
export interface CustomExercise { id: string; name: string; kind: ExKind; cat?: Cat; video?: string; icon?: string; sets: number; reps?: number; sec?: number; min?: number; rest: number; cue?: string; createdAt: string }
export interface Workout { id: string; place: Place; title: string; sub: string; icon: string; minutes: number; kcal: number; items: string[] }

export interface SetLog { reps?: number; kg?: number; sec?: number; min?: number; km?: number; done?: boolean }
export interface ExLog { id: string; name: string; kind: ExKind; sets: SetLog[]; done: boolean; note?: string }
export interface Proof { photos: string[]; text?: string }
export interface TrainingSession {
  template?: string // WorkoutTemplate id when started from / saved as a named workout
  id: string; date: string; place: Place; workout: string; title: string
  startedAt: string; endedAt?: string; minutes?: number; kcal?: number
  exercises: ExLog[]; proof: Proof; foods?: string[]; note?: string
  noProof?: boolean; checkin?: string
  verified?: boolean; rejected?: boolean; reviewNote?: string; verifiedAt?: string
}
export interface ActiveTraining { id: string; startedAt: string; date: string }

export const TK = { session: (id: string) => `session:${id}`, active: 'train:active', custom: 'ex:custom', templates: 'ex:templates' }
/** A named, reusable workout ("Build your own" sessions are saved as one). Items carry the full definition so a shared
 *  template still works for someone who doesn't have the sharer's custom exercises. */
export interface TemplateItem { id: string; name: string; kind: ExKind; sets: number; reps?: number; sec?: number; min?: number; rest?: number; cue?: string; video?: string; cat?: Cat }
export interface WorkoutTemplate { id: string; name: string; place: Place; items: TemplateItem[]; createdAt: string; updatedAt: string; share?: string; imported?: { from: string; at: string } }
export const ytSearch = (name: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`how to do ${name} exercise`)}`
export const ytId = (url?: string) => url?.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/)?.[1]
export const yt = (v: Video, name = '') => (v.id ? `https://www.youtube.com/watch?v=${v.id}` : v.url || ytSearch(name))

const vid = (id: string, name: string): Video => { const v = VIDEOS[id] ?? VIDEOS_AUTO[id]; if (!v) return { url: ytSearch(name) }; const [i, c] = v.split('|'); return { id: i, channel: c } }
/** The full library (catalog.ts), keyed by id. */
export const EXERCISES: Record<string, Exercise> = Object.fromEntries(parseRows().map((r) => [r.id, { ...r, video: vid(r.id, r.name) }]))
export const EX_LIST: Exercise[] = Object.values(EXERCISES)
export function customToExercise(c: CustomExercise): Exercise {
  const id = ytId(c.video)
  return { id: c.id, name: c.name, kind: c.kind, cat: c.cat, sets: c.sets || 3, reps: c.reps, sec: c.sec, min: c.min, rest: c.rest ?? 60, cue: c.cue || 'Your own exercise. Move with control and log what you did.', video: id ? { id, channel: 'Your link' } : { url: c.video || ytSearch(c.name) }, custom: true, icon: c.icon }
}
/** Library or custom exercise by id; falls back to the logged name/kind if the exercise no longer exists. */
export function exById(id: string, custom: CustomExercise[] = [], log?: Pick<ExLog, 'name' | 'kind' | 'sets'>): Exercise | undefined {
  if (EXERCISES[id]) return EXERCISES[id]
  const c = custom.find((x) => x.id === id); if (c) return customToExercise(c)
  if (log) return { id, name: log.name, kind: log.kind, sets: log.sets.length || 3, rest: 60, cue: '', video: { url: ytSearch(log.name) }, custom: true }
  return undefined
}
export function exLog(e: Exercise): ExLog { return { id: e.id, name: e.name, kind: e.kind, sets: blankSets(e), done: false } }
/** Case-insensitive search over name, category and equipment. */
export function searchEx(list: Exercise[], q: string, cat?: string) {
  const t = q.trim().toLowerCase()
  return list.filter((e) => (!cat || e.cat === cat) && (!t || e.name.toLowerCase().includes(t) || (e.cat ?? '').includes(t) || (e.equip ?? '').includes(t)))
}

const W = (place: Place, id: string, title: string, sub: string, icon: string, minutes: number, kcal: number, items: string[]): Workout => ({ id: `${place}-${id}`, place, title, sub, icon, minutes, kcal, items })
export const WORKOUTS: Workout[] = [
  W('inside', 'core', 'Core & lower belly', 'Planks, dead bugs, slow leg raises', 't-core', 20, 140, ['plank', 'dead-bug', 'bicycle-crunch', 'leg-raise', 'mountain-climber']),
  W('inside', 'upper', 'Upper body', 'Push-ups, pike push-ups, dips', 't-upper', 25, 170, ['pushup', 'pike-pushup', 'chair-dip', 'plank']),
  W('inside', 'lower', 'Legs & glutes', 'Squats, lunges, bridges, wall sit', 't-lower', 25, 190, ['air-squat', 'reverse-lunge', 'glute-bridge', 'wall-sit']),
  W('inside', 'full', 'Full-body burn', 'Burpees and big movers, no kit', 't-full', 25, 240, ['burpee', 'air-squat', 'pushup', 'mountain-climber', 'glute-bridge']),
  W('inside', 'cardio', 'Cardio blast', 'Heart rate up, then a brisk walk', 't-cardio', 25, 230, ['jumping-jack', 'high-knees', 'burpee', 'mountain-climber', 'brisk-walk']),
  W('inside', 'mobility', 'Mobility reset', 'Loosen hips, back and shoulders', 't-mobility', 15, 60, ['cat-cow', 'worlds-greatest-stretch', 'deep-squat-hold', 'glute-bridge']),
  W('gym', 'push', 'Push day', 'Chest, shoulders, triceps', 't-push', 55, 330, ['bench-press', 'overhead-press', 'incline-db-press', 'dips', 'lateral-raise', 'triceps-pushdown']),
  W('gym', 'pull', 'Pull day', 'Back, biceps, grip', 't-pull', 50, 300, ['pull-up', 'lat-pulldown', 'cable-row', 'db-curl', 'hanging-leg-raise']),
  W('gym', 'legs', 'Leg day', 'Squat, hinge, press, lunge', 't-legs', 60, 420, ['back-squat', 'rdl', 'leg-press', 'db-lunge', 'hanging-leg-raise']),
  W('gym', 'upper', 'Upper body', 'Push and pull in one session', 't-upper', 55, 320, ['bench-press', 'cable-row', 'overhead-press', 'lat-pulldown', 'db-curl', 'triceps-pushdown']),
  W('gym', 'lower', 'Lower body power', 'Deadlift, leg press, swings', 't-lower', 50, 400, ['deadlift', 'leg-press', 'db-lunge', 'kb-swing']),
  W('gym', 'full', 'Full body', 'Big lifts plus a rower finisher', 't-full', 55, 420, ['deadlift', 'bench-press', 'lat-pulldown', 'kb-swing', 'rower']),
  W('gym', 'cardio', 'Fat-burn cardio', 'Rower, incline walk, swings', 't-cardio', 35, 330, ['rower', 'kb-swing', 'treadmill-walk']),
  W('gym', 'core', 'Core & abs', 'Hanging raises, planks, swings', 't-core', 30, 200, ['hanging-leg-raise', 'plank', 'dead-bug', 'kb-swing']),
  W('inside', 'own', 'Build your own', 'Pick anything from the library', 'train', 30, 200, []),
  W('gym', 'own', 'Build your own', 'Pick anything from the library', 'train', 50, 300, []),
]
export const workoutById = (id: string) => WORKOUTS.find((w) => w.id === id)

export function blankSets(e: Exercise): SetLog[] {
  return Array.from({ length: e.sets }, () => (e.kind === 'weighted' ? { reps: e.reps } : e.kind === 'reps' ? { reps: e.reps } : e.kind === 'time' ? { sec: e.sec } : { min: e.min }))
}
export function newSession(w: Workout, id: string, date: string, now = new Date().toISOString(), custom: CustomExercise[] = []): TrainingSession {
  const exs = w.items.map((x) => exById(x, custom)).filter((e): e is Exercise => !!e)
  return { id, date, place: w.place, workout: w.id, title: w.title, startedAt: now, exercises: exs.map((e) => ({ id: e.id, name: e.name, kind: e.kind, sets: blankSets(e), done: false })), proof: { photos: [] } }
}
export const toTemplateItem = (e: Exercise): TemplateItem => ({ id: e.id, name: e.name, kind: e.kind, sets: e.sets, reps: e.reps, sec: e.sec, min: e.min, rest: e.rest, cue: e.custom ? e.cue : undefined, video: e.custom ? (e.video.id ? `https://www.youtube.com/watch?v=${e.video.id}` : e.video.url?.includes('/results?') ? undefined : e.video.url) : undefined, cat: e.cat })
export function templateToWorkout(t: WorkoutTemplate): Workout {
  const est = t.items.reduce((a, i) => a + (i.min ? i.min : (i.sets || 3) * 2.2), 0)
  return { id: `tpl:${t.id}`, place: t.place, title: t.name, sub: `${t.items.length} exercise${t.items.length === 1 ? '' : 's'} · ${t.imported ? 'shared with you' : 'yours'}`, icon: 'train', minutes: Math.max(10, Math.round(est / 5) * 5), kcal: Math.round(Math.max(10, est) * 6), items: t.items.map((i) => i.id) }
}
/** Display state: verified by coach, pending review (has a snap or a justification), or not verified (rejected, or no proof at all). */
export function sessionV(s: Pick<TrainingSession, 'verified' | 'rejected' | 'noProof' | 'endedAt' | 'proof'>): 'verified' | 'pending' | 'rejected' {
  if (s.rejected) return 'rejected'
  if (s.verified) return 'verified'
  if (s.endedAt && (s.noProof || (!s.proof?.photos?.length && !s.proof?.text?.trim()))) return 'rejected'
  return 'pending'
}
export function sessionStats(s: TrainingSession) {
  const sets = s.exercises.flatMap((e) => e.sets.filter((x) => x.done))
  const volume = s.exercises.filter((e) => e.kind === 'weighted').flatMap((e) => e.sets.filter((x) => x.done)).reduce((a, x) => a + (x.kg || 0) * (x.reps || 0), 0)
  const reps = sets.reduce((a, x) => a + (x.reps || 0), 0)
  return { setsDone: sets.length, setsTotal: s.exercises.reduce((a, e) => a + e.sets.length, 0), exDone: s.exercises.filter((e) => e.done).length, exTotal: s.exercises.length, volume: Math.round(volume), reps }
}
export function fmtSet(kind: ExKind, x: SetLog) {
  if (kind === 'weighted') return `${x.kg ?? '–'} kg × ${x.reps ?? '–'}`
  if (kind === 'reps') return `${x.reps ?? '–'} reps`
  if (kind === 'time') return `${x.sec ?? '–'} s`
  return `${x.min ?? '–'} min${x.km ? ` · ${x.km} km` : ''}`
}
