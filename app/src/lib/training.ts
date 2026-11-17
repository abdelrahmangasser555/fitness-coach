// Training catalogue + session model. Pure and import-free so `node scripts/coach.mjs` can import it directly
// (Node strips the types). Exercise illustrations live in app/src/assets/ex/ex-<id>.webp and ex-f-<id>.webp.

export type Place = 'inside' | 'gym'
/** reps: bodyweight reps per set · weighted: kg + reps per set · time: seconds held per set · cardio: minutes (+ km) */
export type ExKind = 'reps' | 'weighted' | 'time' | 'cardio'
export interface Video { id: string; channel: string }
export interface Exercise { id: string; name: string; kind: ExKind; sets: number; reps?: number; sec?: number; min?: number; rest: number; cue: string; video: Video }
export interface Workout { id: string; place: Place; title: string; sub: string; icon: string; minutes: number; kcal: number; items: string[] }

export interface SetLog { reps?: number; kg?: number; sec?: number; min?: number; km?: number; done?: boolean }
export interface ExLog { id: string; name: string; kind: ExKind; sets: SetLog[]; done: boolean; note?: string }
export interface Proof { photos: string[]; text?: string }
export interface TrainingSession {
  id: string; date: string; place: Place; workout: string; title: string
  startedAt: string; endedAt?: string; minutes?: number; kcal?: number
  exercises: ExLog[]; proof: Proof; foods?: string[]; note?: string
  noProof?: boolean; checkin?: string
  verified?: boolean; rejected?: boolean; reviewNote?: string; verifiedAt?: string
}
export interface ActiveTraining { id: string; startedAt: string; date: string }

export const TK = { session: (id: string) => `session:${id}`, active: 'train:active' }
export const yt = (v: Video) => `https://www.youtube.com/watch?v=${v.id}`

const E = (id: string, name: string, kind: ExKind, sets: number, t: { reps?: number; sec?: number; min?: number }, rest: number, cue: string, vid: string, channel: string): Exercise =>
  ({ id, name, kind, sets, ...t, rest, cue, video: { id: vid, channel } })

export const EXERCISES: Record<string, Exercise> = Object.fromEntries([
  // ---- inside (no equipment) ----
  E('pushup', 'Push-ups', 'reps', 3, { reps: 12 }, 60, 'Hands under shoulders, body in one straight line, chest to a fist from the floor.', 'IODxDxX7oi4', 'Calisthenicmovement'),
  E('pike-pushup', 'Pike push-ups', 'reps', 3, { reps: 8 }, 75, 'Hips high, head travels between the hands, press back up through the shoulders.', 'fXgou2W10ok', 'The Bodyweight Process'),
  E('chair-dip', 'Chair dips', 'reps', 3, { reps: 12 }, 60, 'Shoulders down and back, elbows point behind you, lower to 90°.', '0326dy_-CzM', 'LIVESTRONG'),
  E('plank', 'Plank', 'time', 3, { sec: 40 }, 45, 'Elbows under shoulders, squeeze glutes, ribs down. Breathe.', 'A2b2EmIg0dA', 'E3 Rehab'),
  E('dead-bug', 'Dead bug', 'reps', 3, { reps: 10 }, 45, 'Lower back glued to the floor, opposite arm and leg reach slowly.', 'GbSC02oU3To', 'Hinge Health'),
  E('bicycle-crunch', 'Bicycle crunches', 'reps', 3, { reps: 20 }, 45, 'Slow twist, elbow towards the opposite knee, other leg long.', 'HWX93vAoLvw', 'Hinge Health'),
  E('leg-raise', 'Lying leg raises', 'reps', 3, { reps: 12 }, 45, 'Hands by your hips, lower the legs slowly, stop before the back arches.', 'Zr-PtqcpeWM', 'Nuffield Health'),
  E('mountain-climber', 'Mountain climbers', 'time', 3, { sec: 30 }, 40, 'Strong plank, drive the knees fast without bouncing the hips.', 'cnyTQDSE884', 'Well+Good'),
  E('air-squat', 'Air squats', 'reps', 3, { reps: 20 }, 60, 'Feet shoulder-width, sit back and down, knees track the toes, chest proud.', '8uoaYwS6iFM', 'IU Health'),
  E('reverse-lunge', 'Reverse lunges', 'reps', 3, { reps: 10 }, 60, 'Step back, both knees to 90°, push through the front heel. Reps per leg.', 'Ry-wqegeKlE', 'Dr. Carl Baird'),
  E('glute-bridge', 'Glute bridge', 'reps', 3, { reps: 15 }, 45, 'Drive through the heels, squeeze at the top for a second, ribs down.', 'PhTDzR0TpZs', 'Hinge Health'),
  E('wall-sit', 'Wall sit', 'time', 3, { sec: 45 }, 60, 'Back flat on the wall, thighs parallel to the floor, knees over ankles.', 'JaZNYM3zAP0', 'Well+Good'),
  E('burpee', 'Burpees', 'reps', 3, { reps: 10 }, 75, 'Hands down, jump back to plank, chest down, jump in and up. Smooth, not sloppy.', 'qLBImHhCXSw', 'Well+Good'),
  E('jumping-jack', 'Jumping jacks', 'time', 3, { sec: 45 }, 30, 'Light on the balls of the feet, arms all the way overhead.', 'uLVt6u15L98', 'NASM'),
  E('high-knees', 'High knees', 'time', 3, { sec: 30 }, 40, 'Knees to hip height, pump the arms, stay tall.', 'sTvekaq6vOU', 'PureGym'),
  E('worlds-greatest-stretch', 'World’s greatest stretch', 'reps', 2, { reps: 5 }, 20, 'Lunge, hand inside the foot, rotate the arm to the ceiling. Reps per side.', '-CiWQ2IvY34', 'Squat University'),
  E('cat-cow', 'Cat-cow', 'reps', 2, { reps: 10 }, 20, 'Round the spine up, then let the belly drop and look forward. Move with the breath.', '1Y0YjXS9sKI', 'Hinge Health'),
  E('deep-squat-hold', 'Deep squat hold', 'time', 3, { sec: 40 }, 30, 'Heels down, elbows push the knees out, chest up. Relax into it.', 'IHApHfNA2Ag', 'Hinge Health'),
  E('brisk-walk', 'Brisk walk', 'cardio', 1, { min: 15 }, 0, 'Fast enough that talking is a bit of an effort. Arms swing, tall posture.', 'gknH0pQwohc', 'LIVESTRONG'),
  // ---- gym ----
  E('bench-press', 'Bench press', 'weighted', 4, { reps: 8 }, 120, 'Shoulder blades pinned, feet planted, bar to the lower chest, press up and slightly back.', '4Y2ZdHCOXok', 'Jeremy Ethier'),
  E('overhead-press', 'Overhead press', 'weighted', 3, { reps: 8 }, 120, 'Glutes tight, bar from the collarbones straight up, head through at the top.', 'QAQ64hK4Xxs', 'Jeremy Ethier'),
  E('incline-db-press', 'Incline dumbbell press', 'weighted', 3, { reps: 10 }, 90, 'Bench at 30°, elbows about 45° from the body, press up and in.', 'IP4oeKh1Sd4', 'Max Euceda'),
  E('dips', 'Dips', 'reps', 3, { reps: 8 }, 90, 'Slight forward lean, lower until the shoulders are just below the elbows.', '2z8JmcrW-As', 'Calisthenicmovement'),
  E('lateral-raise', 'Lateral raises', 'weighted', 3, { reps: 12 }, 60, 'Soft elbows, lead with the elbows out to shoulder height, slow on the way down.', 'PzsMitRdI_8', 'Max Euceda'),
  E('triceps-pushdown', 'Triceps pushdown', 'weighted', 3, { reps: 12 }, 60, 'Elbows pinned to your sides, spread the rope at the bottom.', '-zLyUAo1gMw', 'Max Euceda'),
  E('pull-up', 'Pull-ups', 'reps', 4, { reps: 6 }, 120, 'Full hang, pull the elbows down to the ribs, chin over the bar.', 'eGo4IYlbE5g', 'Calisthenicmovement'),
  E('lat-pulldown', 'Lat pulldown', 'weighted', 3, { reps: 10 }, 90, 'Chest up, pull the bar to the upper chest, control it back up.', 'SALxEARiMkw', 'ATHLEAN-X'),
  E('cable-row', 'Seated cable row', 'weighted', 3, { reps: 10 }, 90, 'Tall spine, pull to the belly button, squeeze the shoulder blades.', 'vwHG9Jfu4sw', 'Max Euceda'),
  E('db-curl', 'Dumbbell curls', 'weighted', 3, { reps: 12 }, 60, 'Elbows still, curl up, lower slowly. No swinging.', 'cBSD6mQIPQk', 'Nuffield Health'),
  E('back-squat', 'Back squat', 'weighted', 4, { reps: 6 }, 150, 'Brace, sit down between the hips, knees out, drive up through the mid-foot.', 'gcNh17Ckjgg', 'Jeremy Ethier'),
  E('rdl', 'Romanian deadlift', 'weighted', 3, { reps: 8 }, 120, 'Soft knees, hips back, bar close to the legs, feel the hamstrings, flat back.', '_oyxCn2iSjU', 'Jeff Nippard'),
  E('leg-press', 'Leg press', 'weighted', 3, { reps: 12 }, 90, 'Feet mid-platform, lower until the knees reach 90°, don’t lock out hard.', 'K5n2vg3oZa4', 'Colossus Fitness'),
  E('db-lunge', 'Dumbbell walking lunge', 'weighted', 3, { reps: 10 }, 90, 'Long stride, back knee kisses the floor, torso upright. Reps per leg.', 'kRzcRkKy1ns', 'Kelly Matthews'),
  E('deadlift', 'Deadlift', 'weighted', 4, { reps: 5 }, 150, 'Bar over mid-foot, flat back, push the floor away, lock out with the glutes.', 'XxWcirHIwVo', 'Jeremy Ethier'),
  E('kb-swing', 'Kettlebell swing', 'weighted', 4, { reps: 15 }, 60, 'Hinge, snap the hips, the bell floats to chest height. Arms are just ropes.', 'sSESeQAir2M', 'Well+Good'),
  E('hanging-leg-raise', 'Hanging leg raise', 'reps', 3, { reps: 10 }, 60, 'Dead hang, curl the pelvis up, lower slowly without swinging.', 'Pr1ieGZ5atk', 'ATHLEAN-X'),
  E('treadmill-walk', 'Incline treadmill walk', 'cardio', 1, { min: 12 }, 0, '10–12% incline, brisk pace, don’t hold the rails.', 'NAsObfFJXvE', 'Live Lean TV'),
  E('rower', 'Rowing machine', 'cardio', 1, { min: 10 }, 0, 'Legs, body, arms on the drive; arms, body, legs on the way back.', '4zWu1yuJ0_g', 'Concept2'),
].map((x) => [x.id, x]))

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
]
export const workoutById = (id: string) => WORKOUTS.find((w) => w.id === id)

export function blankSets(e: Exercise): SetLog[] {
  return Array.from({ length: e.sets }, () => (e.kind === 'weighted' ? { reps: e.reps } : e.kind === 'reps' ? { reps: e.reps } : e.kind === 'time' ? { sec: e.sec } : { min: e.min }))
}
export function newSession(w: Workout, id: string, date: string, now = new Date().toISOString()): TrainingSession {
  return { id, date, place: w.place, workout: w.id, title: w.title, startedAt: now, exercises: w.items.map((x) => { const e = EXERCISES[x]; return { id: e.id, name: e.name, kind: e.kind, sets: blankSets(e), done: false } }), proof: { photos: [] } }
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
