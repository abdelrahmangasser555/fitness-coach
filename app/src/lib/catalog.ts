// Full exercise library (pure, import-free: also loaded by scripts/coach.mjs).
// Row format: id | name | kind | category | equipment | sets x target | rest s | cue
//   kind: reps (bodyweight reps) · weighted (kg + reps) · time (seconds held) · cardio (minutes + km)
//   target: reps for reps/weighted, "40s" for time, "15m" for cardio
// Videos: VIDEOS[id] = "youtubeId|channel" picked per exercise; anything missing falls back to a YouTube search link.
export type Cat = 'chest' | 'back' | 'shoulders' | 'arms' | 'legs' | 'glutes' | 'core' | 'full' | 'cardio' | 'mobility' | 'sports'
export type Equip = 'bodyweight' | 'dumbbell' | 'barbell' | 'kettlebell' | 'machine' | 'cable' | 'band' | 'bench' | 'cardio' | 'other'
export const CATS: { id: Cat; name: string; icon: string }[] = [
  { id: 'chest', name: 'Chest', icon: 't-push' }, { id: 'back', name: 'Back', icon: 't-pull' }, { id: 'shoulders', name: 'Shoulders', icon: 't-upper' },
  { id: 'arms', name: 'Arms', icon: 't-upper' }, { id: 'legs', name: 'Legs', icon: 't-legs' }, { id: 'glutes', name: 'Glutes', icon: 't-lower' },
  { id: 'core', name: 'Core', icon: 't-core' }, { id: 'full', name: 'Full body', icon: 't-full' }, { id: 'cardio', name: 'Cardio', icon: 't-cardio' },
  { id: 'mobility', name: 'Mobility & stretching', icon: 't-mobility' }, { id: 'sports', name: 'Sports drills', icon: 't-cardio' },
]
export const EQUIP: Record<Equip, string> = { bodyweight: 'Bodyweight', dumbbell: 'Dumbbell', barbell: 'Barbell', kettlebell: 'Kettlebell', machine: 'Machine', cable: 'Cable', band: 'Band', bench: 'Bench', cardio: 'Cardio machine', other: 'Other' }

export const ROWS = `
pushup|Push-ups|reps|chest|bodyweight|3x12|60|Hands under shoulders, body in one straight line, chest to a fist from the floor.
knee-pushup|Knee push-ups|reps|chest|bodyweight|3x12|60|Knees down, hips in line with the shoulders, lower the chest between the hands.
incline-pushup|Incline push-ups|reps|chest|bodyweight|3x12|60|Hands on a bench or table, straight body, chest to the edge.
decline-pushup|Decline push-ups|reps|chest|bodyweight|3x10|75|Feet on a chair, hands wide, lower slowly, keep the hips up.
diamond-pushup|Diamond push-ups|reps|arms|bodyweight|3x10|75|Hands together under the chest, elbows brush the ribs.
wide-pushup|Wide push-ups|reps|chest|bodyweight|3x12|60|Hands wider than the shoulders, lower until the chest is just off the floor.
archer-pushup|Archer push-ups|reps|chest|bodyweight|3x6|90|Shift onto one arm while the other stays long. Reps per side.
clap-pushup|Clap push-ups|reps|chest|bodyweight|3x6|90|Explode up, quick clap, land soft with bent elbows.
pike-pushup|Pike push-ups|reps|shoulders|bodyweight|3x8|75|Hips high, head travels between the hands, press back up through the shoulders.
handstand-pushup|Wall handstand push-ups|reps|shoulders|bodyweight|3x5|120|Kick up to the wall, lower the head to a tripod, press to lockout.
bench-press|Bench press|weighted|chest|barbell|4x8|120|Shoulder blades pinned, feet planted, bar to the lower chest, press up and slightly back.
incline-bench-press|Incline bench press|weighted|chest|barbell|4x8|120|Bench at 30°, bar to the upper chest, elbows slightly tucked.
decline-bench-press|Decline bench press|weighted|chest|barbell|3x8|120|Feet locked, bar to the lower chest, controlled descent.
close-grip-bench|Close-grip bench press|weighted|arms|barbell|3x8|120|Hands shoulder-width, elbows close, bar to the lower chest.
db-bench-press|Dumbbell bench press|weighted|chest|dumbbell|3x10|90|Dumbbells over the chest, lower to the sides of the chest, press up and in.
incline-db-press|Incline dumbbell press|weighted|chest|dumbbell|3x10|90|Bench at 30°, elbows about 45° from the body, press up and in.
db-fly|Dumbbell fly|weighted|chest|dumbbell|3x12|60|Soft elbows, open wide until you feel the stretch, hug back up.
incline-db-fly|Incline dumbbell fly|weighted|chest|dumbbell|3x12|60|Bench at 30°, wide arc, stop at a comfortable stretch.
db-pullover|Dumbbell pullover|weighted|chest|dumbbell|3x12|60|One dumbbell over the chest, lower behind the head with soft elbows, pull back.
machine-chest-press|Machine chest press|weighted|chest|machine|3x12|75|Handles at mid-chest, press without locking, slow return.
pec-deck|Pec deck|weighted|chest|machine|3x12|60|Elbows slightly bent, squeeze the handles together in front of the chest.
cable-crossover|Cable crossover|weighted|chest|cable|3x12|60|Step forward, slight lean, bring the handles together low in front.
low-cable-fly|Low-to-high cable fly|weighted|chest|cable|3x12|60|Pulleys low, sweep the hands up to eye level, squeeze.
svend-press|Plate squeeze press|weighted|chest|other|3x12|60|Squeeze a plate between the palms and press it straight out.
dips|Dips|reps|chest|bodyweight|3x8|90|Slight forward lean, lower until the shoulders are just below the elbows.
chair-dip|Chair dips|reps|arms|bodyweight|3x12|60|Shoulders down and back, elbows point behind you, lower to 90°.
weighted-dip|Weighted dips|weighted|chest|other|3x8|120|Belt or dumbbell between the legs, same strict dip.
pull-up|Pull-ups|reps|back|bodyweight|4x6|120|Full hang, pull the elbows down to the ribs, chin over the bar.
chin-up|Chin-ups|reps|back|bodyweight|4x6|120|Palms facing you, pull the chest to the bar, full hang at the bottom.
negative-pull-up|Negative pull-ups|reps|back|bodyweight|3x5|90|Jump to the top, lower yourself over 4–5 seconds.
assisted-pull-up|Assisted pull-ups|weighted|back|machine|3x10|90|Choose enough assistance for clean reps; kg is the assistance used.
inverted-row|Inverted rows|reps|back|bodyweight|3x10|75|Under a bar or table, body straight, pull the chest up.
weighted-pull-up|Weighted pull-ups|weighted|back|other|4x5|150|Belt or vest, strict pull-up, full range.
lat-pulldown|Lat pulldown|weighted|back|machine|3x10|90|Chest up, pull the bar to the upper chest, control it back up.
close-grip-pulldown|Close-grip pulldown|weighted|back|machine|3x10|90|V-handle, pull to the upper chest, elbows down and back.
straight-arm-pulldown|Straight-arm pulldown|weighted|back|cable|3x12|60|Arms long, sweep the bar to the thighs using the lats.
cable-row|Seated cable row|weighted|back|cable|3x10|90|Tall spine, pull to the belly button, squeeze the shoulder blades.
barbell-row|Barbell row|weighted|back|barbell|4x8|120|Hinge to 45°, flat back, pull the bar to the lower ribs.
pendlay-row|Pendlay row|weighted|back|barbell|4x6|120|Bar starts on the floor each rep, explosive pull to the chest.
db-row|One-arm dumbbell row|weighted|back|dumbbell|3x10|75|Hand and knee on the bench, pull the dumbbell to the hip. Reps per side.
chest-supported-row|Chest-supported row|weighted|back|dumbbell|3x10|75|Chest on an incline bench, row both dumbbells, squeeze.
t-bar-row|T-bar row|weighted|back|barbell|3x10|90|Chest up, pull the handle to the lower chest.
machine-row|Machine row|weighted|back|machine|3x12|75|Chest on the pad, pull the handles back, pause.
renegade-row|Renegade row|weighted|back|dumbbell|3x8|75|Plank on dumbbells, row one side without twisting. Reps per side.
face-pull|Face pull|weighted|shoulders|cable|3x15|60|Rope at face height, pull to the forehead, elbows high, thumbs back.
deadlift|Deadlift|weighted|back|barbell|4x5|150|Bar over mid-foot, flat back, push the floor away, lock out with the glutes.
rack-pull|Rack pull|weighted|back|barbell|3x6|120|Bar at knee height, flat back, drive the hips through.
back-extension|Back extension|reps|back|machine|3x12|60|Hinge at the hips, rise to a straight line, don’t over-arch.
superman|Superman|reps|back|bodyweight|3x12|45|Face down, lift arms and legs, hold a second at the top.
good-morning|Good morning|weighted|back|barbell|3x10|90|Bar on the upper back, soft knees, hinge until you feel the hamstrings.
shrug|Shrugs|weighted|back|dumbbell|3x15|60|Shoulders straight up to the ears, pause, lower slowly.
overhead-press|Overhead press|weighted|shoulders|barbell|3x8|120|Glutes tight, bar from the collarbones straight up, head through at the top.
db-shoulder-press|Dumbbell shoulder press|weighted|shoulders|dumbbell|3x10|90|Seated or standing, press overhead, don’t flare the ribs.
arnold-press|Arnold press|weighted|shoulders|dumbbell|3x10|90|Palms face you at the bottom, rotate out as you press.
push-press|Push press|weighted|shoulders|barbell|4x5|120|Dip and drive with the legs, press the bar to lockout.
machine-shoulder-press|Machine shoulder press|weighted|shoulders|machine|3x12|75|Handles at shoulder height, press without locking hard.
lateral-raise|Lateral raises|weighted|shoulders|dumbbell|3x12|60|Soft elbows, lead with the elbows out to shoulder height, slow on the way down.
cable-lateral-raise|Cable lateral raise|weighted|shoulders|cable|3x12|60|Handle across the body, raise to shoulder height.
front-raise|Front raises|weighted|shoulders|dumbbell|3x12|60|Raise to eye level with straight arms, control down.
rear-delt-fly|Rear delt fly|weighted|shoulders|dumbbell|3x15|60|Hinged over, open the arms wide, squeeze the upper back.
reverse-pec-deck|Reverse pec deck|weighted|shoulders|machine|3x15|60|Face the pad, sweep the handles back with soft elbows.
upright-row|Upright row|weighted|shoulders|barbell|3x10|75|Wide grip, pull to the lower chest, elbows lead.
band-pull-apart|Band pull-apart|reps|shoulders|band|3x15|45|Arms straight, pull the band to the chest, squeeze.
db-curl|Dumbbell curls|weighted|arms|dumbbell|3x12|60|Elbows still, curl up, lower slowly. No swinging.
barbell-curl|Barbell curl|weighted|arms|barbell|3x10|75|Elbows by the sides, curl to the shoulders, full stretch at the bottom.
ez-bar-curl|EZ-bar curl|weighted|arms|barbell|3x10|75|Angled grip, strict curl, control the way down.
hammer-curl|Hammer curls|weighted|arms|dumbbell|3x12|60|Thumbs up, curl without swinging.
incline-db-curl|Incline dumbbell curl|weighted|arms|dumbbell|3x10|60|Lie back on an incline, arms hang, curl up.
preacher-curl|Preacher curl|weighted|arms|machine|3x10|60|Arms on the pad, curl up, lower to nearly straight.
concentration-curl|Concentration curl|weighted|arms|dumbbell|3x12|45|Elbow against the inner thigh, slow curl. Reps per side.
cable-curl|Cable curl|weighted|arms|cable|3x12|60|Constant tension, elbows pinned.
triceps-pushdown|Triceps pushdown|weighted|arms|cable|3x12|60|Elbows pinned to your sides, spread the rope at the bottom.
overhead-triceps-ext|Overhead triceps extension|weighted|arms|dumbbell|3x12|60|Dumbbell behind the head, elbows forward, extend up.
skull-crusher|Skull crushers|weighted|arms|barbell|3x10|75|Lower the bar to the forehead with elbows still, extend.
triceps-kickback|Triceps kickback|weighted|arms|dumbbell|3x12|45|Hinged, upper arm still, extend the forearm back.
bench-dip|Bench dips|reps|arms|bench|3x12|60|Hands on a bench behind you, lower to 90°, press up.
wrist-curl|Wrist curls|weighted|arms|dumbbell|3x15|45|Forearms on the thighs, curl the wrists only.
farmer-carry|Farmer’s carry|time|full|dumbbell|3x40s|60|Heavy weights at your sides, tall posture, walk steadily.
air-squat|Air squats|reps|legs|bodyweight|3x20|60|Feet shoulder-width, sit back and down, knees track the toes, chest proud.
jump-squat|Jump squats|reps|legs|bodyweight|3x12|75|Squat, explode up, land soft and go straight into the next.
pistol-squat|Pistol squat (assisted)|reps|legs|bodyweight|3x5|90|Hold a door frame, sit down on one leg. Reps per side.
cossack-squat|Cossack squat|reps|legs|bodyweight|3x8|60|Wide stance, sit into one hip, other leg straight. Reps per side.
back-squat|Back squat|weighted|legs|barbell|4x6|150|Brace, sit down between the hips, knees out, drive up through the mid-foot.
front-squat|Front squat|weighted|legs|barbell|4x6|150|Bar on the front of the shoulders, elbows high, upright torso.
goblet-squat|Goblet squat|weighted|legs|dumbbell|3x12|75|Hold a dumbbell at the chest, sit between the knees.
box-squat|Box squat|weighted|legs|barbell|3x8|120|Sit back to a box, pause, drive up.
hack-squat|Hack squat|weighted|legs|machine|3x10|120|Shoulders under the pads, deep controlled squat.
smith-squat|Smith machine squat|weighted|legs|machine|3x10|120|Feet slightly forward, full depth, controlled.
leg-press|Leg press|weighted|legs|machine|3x12|90|Feet mid-platform, lower until the knees reach 90°, don’t lock out hard.
bulgarian-split-squat|Bulgarian split squat|weighted|legs|dumbbell|3x10|90|Back foot on a bench, drop straight down. Reps per leg.
split-squat|Split squat|reps|legs|bodyweight|3x10|60|Staggered stance, lower the back knee, push through the front foot. Reps per leg.
reverse-lunge|Reverse lunges|reps|legs|bodyweight|3x10|60|Step back, both knees to 90°, push through the front heel. Reps per leg.
forward-lunge|Forward lunges|reps|legs|bodyweight|3x10|60|Step forward, back knee towards the floor, push back. Reps per leg.
walking-lunge|Walking lunges|reps|legs|bodyweight|3x12|60|Continuous lunges forward, tall torso. Reps per leg.
db-lunge|Dumbbell walking lunge|weighted|legs|dumbbell|3x10|90|Long stride, back knee kisses the floor, torso upright. Reps per leg.
lateral-lunge|Lateral lunges|reps|legs|bodyweight|3x10|60|Step out wide, sit into the hip, push back. Reps per side.
step-up|Step-ups|weighted|legs|dumbbell|3x10|75|Whole foot on the box, drive up without pushing off the back leg. Reps per leg.
leg-extension|Leg extension|weighted|legs|machine|3x12|60|Pause at the top, lower slowly.
leg-curl|Lying leg curl|weighted|legs|machine|3x12|60|Hips down, curl the heels to the glutes, slow return.
seated-leg-curl|Seated leg curl|weighted|legs|machine|3x12|60|Thigh pad snug, curl down, control up.
nordic-curl|Nordic curl|reps|legs|bodyweight|3x5|120|Feet anchored, lower the body forward as slowly as you can.
rdl|Romanian deadlift|weighted|legs|barbell|3x8|120|Soft knees, hips back, bar close to the legs, feel the hamstrings, flat back.
db-rdl|Dumbbell Romanian deadlift|weighted|legs|dumbbell|3x10|90|Dumbbells slide down the thighs, hinge, flat back.
single-leg-rdl|Single-leg RDL|weighted|legs|dumbbell|3x8|60|Hinge on one leg, back leg long, hips square. Reps per side.
sumo-deadlift|Sumo deadlift|weighted|legs|barbell|4x5|150|Wide stance, hands inside the knees, chest up, push the floor apart.
trap-bar-deadlift|Trap bar deadlift|weighted|legs|barbell|4x6|150|Stand in the middle, neutral grip, drive up through the legs.
calf-raise|Standing calf raise|weighted|legs|machine|4x15|45|Full stretch at the bottom, pause at the top.
seated-calf-raise|Seated calf raise|weighted|legs|machine|4x15|45|Knees under the pad, slow full range.
single-leg-calf-raise|Single-leg calf raise|reps|legs|bodyweight|3x15|45|On a step, heel low to high. Reps per side.
wall-sit|Wall sit|time|legs|bodyweight|3x45s|60|Back flat on the wall, thighs parallel to the floor, knees over ankles.
box-jump|Box jumps|reps|legs|other|4x6|90|Swing the arms, jump, land soft on the whole foot, step down.
glute-bridge|Glute bridge|reps|glutes|bodyweight|3x15|45|Drive through the heels, squeeze at the top for a second, ribs down.
single-leg-bridge|Single-leg glute bridge|reps|glutes|bodyweight|3x10|45|One foot down, drive up, hips level. Reps per side.
hip-thrust|Barbell hip thrust|weighted|glutes|barbell|4x10|90|Upper back on a bench, chin tucked, drive the hips to full lockout.
db-hip-thrust|Dumbbell hip thrust|weighted|glutes|dumbbell|3x12|75|Dumbbell on the hips, pause at the top.
cable-kickback|Cable glute kickback|weighted|glutes|cable|3x12|45|Ankle strap, kick back and up, don’t arch. Reps per side.
donkey-kick|Donkey kicks|reps|glutes|bodyweight|3x15|45|On all fours, push one heel to the ceiling. Reps per side.
fire-hydrant|Fire hydrants|reps|glutes|bodyweight|3x15|45|On all fours, lift the knee out to the side. Reps per side.
clamshell|Clamshells|reps|glutes|band|3x15|45|Side-lying, knees bent, open the top knee against the band. Reps per side.
hip-abduction|Hip abduction machine|weighted|glutes|machine|3x15|45|Push the pads out, pause, control back.
lateral-band-walk|Lateral band walk|reps|glutes|band|3x12|45|Band above the knees, small steps sideways. Steps per side.
kb-swing|Kettlebell swing|weighted|glutes|kettlebell|4x15|60|Hinge, snap the hips, the bell floats to chest height. Arms are just ropes.
plank|Plank|time|core|bodyweight|3x40s|45|Elbows under shoulders, squeeze glutes, ribs down. Breathe.
side-plank|Side plank|time|core|bodyweight|3x30s|45|Elbow under shoulder, hips high, straight line. Time per side.
plank-shoulder-tap|Plank shoulder taps|reps|core|bodyweight|3x20|45|High plank, tap the opposite shoulder without rocking the hips.
dead-bug|Dead bug|reps|core|bodyweight|3x10|45|Lower back glued to the floor, opposite arm and leg reach slowly.
bird-dog|Bird dog|reps|core|bodyweight|3x10|45|On all fours, reach the opposite arm and leg long, pause. Reps per side.
crunch|Crunches|reps|core|bodyweight|3x20|45|Lower back down, curl the ribs towards the hips.
sit-up|Sit-ups|reps|core|bodyweight|3x15|45|Feet anchored, roll up to sitting, lower slowly.
bicycle-crunch|Bicycle crunches|reps|core|bodyweight|3x20|45|Slow twist, elbow towards the opposite knee, other leg long.
reverse-crunch|Reverse crunch|reps|core|bodyweight|3x15|45|Curl the hips off the floor towards the chest, lower slowly.
leg-raise|Lying leg raises|reps|core|bodyweight|3x12|45|Hands by your hips, lower the legs slowly, stop before the back arches.
flutter-kick|Flutter kicks|time|core|bodyweight|3x30s|45|Legs low, small fast kicks, back flat.
hollow-hold|Hollow body hold|time|core|bodyweight|3x30s|45|Lower back down, arms and legs long, banana shape.
v-up|V-ups|reps|core|bodyweight|3x12|45|Reach hands and feet together at the top.
russian-twist|Russian twists|reps|core|bodyweight|3x20|45|Lean back, chest up, rotate side to side.
mountain-climber|Mountain climbers|time|core|bodyweight|3x30s|40|Strong plank, drive the knees fast without bouncing the hips.
hanging-leg-raise|Hanging leg raise|reps|core|bodyweight|3x10|60|Dead hang, curl the pelvis up, lower slowly without swinging.
hanging-knee-raise|Hanging knee raise|reps|core|bodyweight|3x12|60|Hang, bring the knees to the chest, no swing.
ab-wheel|Ab wheel rollout|reps|core|other|3x10|60|Brace, roll out as far as you can keep a flat back, pull back.
cable-crunch|Cable crunch|weighted|core|cable|3x15|60|Kneel, rope by the head, crunch the ribs to the hips.
pallof-press|Pallof press|weighted|core|cable|3x12|45|Side-on to the cable, press out and resist the twist. Reps per side.
woodchop|Cable woodchop|weighted|core|cable|3x12|45|Rotate from high to low through the trunk. Reps per side.
decline-sit-up|Decline sit-up|reps|core|bench|3x12|60|Feet hooked, controlled down and up.
toe-touch|Toe touches|reps|core|bodyweight|3x15|45|Legs up, reach the hands to the toes.
burpee|Burpees|reps|full|bodyweight|3x10|75|Hands down, jump back to plank, chest down, jump in and up. Smooth, not sloppy.
squat-thrust|Squat thrusts|reps|full|bodyweight|3x12|60|Hands down, jump the feet back and in.
bear-crawl|Bear crawl|time|full|bodyweight|3x30s|45|Knees an inch off the floor, crawl forward and back.
inchworm|Inchworms|reps|full|bodyweight|3x8|45|Walk the hands out to plank and back to the feet.
thruster|Thrusters|weighted|full|dumbbell|3x10|90|Front squat straight into an overhead press.
clean-and-press|Clean and press|weighted|full|barbell|4x5|120|Pull the bar to the shoulders, then press overhead.
power-clean|Power clean|weighted|full|barbell|5x3|150|Explosive pull, catch on the shoulders in a quarter squat.
snatch-db|Dumbbell snatch|weighted|full|dumbbell|3x8|75|One dumbbell floor to overhead in one move. Reps per side.
man-maker|Man makers|weighted|full|dumbbell|3x6|90|Push-up, row each side, clean and press.
devil-press|Devil press|weighted|full|dumbbell|3x8|90|Burpee on the dumbbells, then swing them overhead.
kb-goblet-squat|Kettlebell goblet squat|weighted|legs|kettlebell|3x12|75|Bell at the chest, elbows inside the knees.
kb-clean|Kettlebell clean|weighted|full|kettlebell|3x8|60|Hip snap, the bell rolls onto the forearm. Reps per side.
kb-press|Kettlebell press|weighted|shoulders|kettlebell|3x8|75|From the rack, press overhead. Reps per side.
kb-snatch|Kettlebell snatch|weighted|full|kettlebell|3x8|75|Swing to overhead in one move, punch through. Reps per side.
turkish-get-up|Turkish get-up|weighted|full|kettlebell|3x3|90|Bell overhead, rise from lying to standing and back. Reps per side.
kb-deadlift|Kettlebell deadlift|weighted|glutes|kettlebell|3x12|60|Bell between the feet, hinge and stand tall.
kb-row|Kettlebell row|weighted|back|kettlebell|3x10|60|Hinged, row the bell to the hip. Reps per side.
wall-ball|Wall balls|weighted|full|other|3x15|75|Squat with the ball, throw it to a target on the wall.
battle-ropes|Battle ropes|time|full|other|4x30s|45|Athletic stance, fast alternating waves.
sled-push|Sled push|time|full|other|4x20s|90|Low body angle, drive with short powerful steps.
med-ball-slam|Medicine ball slams|reps|full|other|3x12|60|Ball overhead, slam it down hard, squat to pick up.
jumping-jack|Jumping jacks|time|cardio|bodyweight|3x45s|30|Light on the balls of the feet, arms all the way overhead.
high-knees|High knees|time|cardio|bodyweight|3x30s|40|Knees to hip height, pump the arms, stay tall.
butt-kicks|Butt kicks|time|cardio|bodyweight|3x30s|30|Heels to the glutes, quick feet.
skater-jump|Skater jumps|reps|cardio|bodyweight|3x20|45|Bound side to side, land on one foot.
jump-rope|Jump rope|cardio|cardio|other|1x10m|0|Small jumps, wrists turn the rope, stay on the toes.
shadow-boxing|Shadow boxing|time|cardio|bodyweight|3x60s|30|Guard up, jab-cross combos, move the feet.
brisk-walk|Brisk walk|cardio|cardio|bodyweight|1x15m|0|Fast enough that talking is a bit of an effort. Arms swing, tall posture.
run|Run|cardio|cardio|bodyweight|1x20m|0|Easy conversational pace, relaxed shoulders.
intervals-run|Interval sprints|cardio|cardio|bodyweight|1x15m|0|30 seconds fast, 60 seconds easy, repeat.
stair-climb|Stair climbing|cardio|cardio|bodyweight|1x10m|0|Steady steps, use the whole foot, light on the rail.
treadmill-walk|Incline treadmill walk|cardio|cardio|cardio|1x12m|0|10–12% incline, brisk pace, don’t hold the rails.
treadmill-run|Treadmill run|cardio|cardio|cardio|1x20m|0|Steady pace, 1% incline.
rower|Rowing machine|cardio|cardio|cardio|1x10m|0|Legs, body, arms on the drive; arms, body, legs on the way back.
exercise-bike|Exercise bike|cardio|cardio|cardio|1x20m|0|Seat at hip height, steady cadence.
spin-intervals|Bike intervals|cardio|cardio|cardio|1x15m|0|20 seconds hard, 40 seconds easy.
elliptical|Elliptical|cardio|cardio|cardio|1x20m|0|Tall posture, push and pull the handles.
stair-machine|Stair machine|cardio|cardio|cardio|1x15m|0|Don’t lean on the rails, full steps.
assault-bike|Air bike|cardio|cardio|cardio|1x10m|0|Push and pull with arms and legs together.
swim|Swimming|cardio|cardio|other|1x30m|0|Relaxed long strokes, breathe every 2–3 strokes.
cycling|Cycling outdoors|cardio|cardio|other|1x30m|0|Steady effort, helmet on.
cat-cow|Cat-cow|reps|mobility|bodyweight|2x10|20|Round the spine up, then let the belly drop and look forward. Move with the breath.
worlds-greatest-stretch|World’s greatest stretch|reps|mobility|bodyweight|2x5|20|Lunge, hand inside the foot, rotate the arm to the ceiling. Reps per side.
deep-squat-hold|Deep squat hold|time|mobility|bodyweight|3x40s|30|Heels down, elbows push the knees out, chest up. Relax into it.
childs-pose|Child’s pose|time|mobility|bodyweight|2x45s|15|Knees wide, hips to the heels, arms long, breathe into the back.
downward-dog|Downward dog|time|mobility|bodyweight|2x40s|15|Hips high, press the heels down, long spine.
cobra-stretch|Cobra stretch|time|mobility|bodyweight|2x30s|15|Hips down, press the chest up gently.
hip-flexor-stretch|Hip flexor stretch|time|mobility|bodyweight|2x40s|15|Half-kneeling, tuck the pelvis, lean forward. Time per side.
pigeon-stretch|Pigeon stretch|time|mobility|bodyweight|2x45s|15|Front shin across, square the hips, fold forward. Time per side.
hamstring-stretch|Hamstring stretch|time|mobility|bodyweight|2x40s|15|Leg straight, hinge from the hips, flat back. Time per side.
quad-stretch|Standing quad stretch|time|mobility|bodyweight|2x30s|15|Heel to the glute, knees together. Time per side.
butterfly-stretch|Butterfly stretch|time|mobility|bodyweight|2x40s|15|Soles together, knees drop, tall spine.
figure-four|Figure-four stretch|time|mobility|bodyweight|2x40s|15|On your back, ankle over knee, pull the thigh in. Time per side.
thread-the-needle|Thread the needle|reps|mobility|bodyweight|2x8|15|On all fours, slide one arm under and rotate. Reps per side.
thoracic-rotation|Open book rotation|reps|mobility|bodyweight|2x8|15|Side-lying, knees bent, open the top arm across. Reps per side.
shoulder-dislocate|Band shoulder pass-through|reps|mobility|band|2x10|15|Wide grip, arms straight, pass the band over and back.
doorway-chest-stretch|Doorway chest stretch|time|mobility|bodyweight|2x30s|15|Forearm on the frame, step through gently. Time per side.
neck-stretch|Neck stretch|time|mobility|bodyweight|2x30s|10|Ear to shoulder, gentle hand pressure. Time per side.
ankle-mobility|Knee-to-wall ankle mobility|reps|mobility|bodyweight|2x10|15|Drive the knee over the toes to the wall, heel down. Reps per side.
hip-circles|Hip circles|reps|mobility|bodyweight|2x10|15|On all fours, draw big circles with the knee. Reps per side.
arm-circles|Arm circles|time|mobility|bodyweight|2x30s|10|Small to big circles, both directions.
leg-swings|Leg swings|reps|mobility|bodyweight|2x12|10|Hold a wall, swing front to back. Reps per side.
foam-roll|Foam rolling|time|mobility|other|1x300s|0|Slow passes, pause on tight spots, breathe.
spiderman-lunge|Spiderman lunge|reps|mobility|bodyweight|2x6|15|Lunge, elbow to the instep, hold a breath. Reps per side.
ninety-ninety|90/90 hip switch|reps|mobility|bodyweight|2x8|15|Seated, both knees at 90°, rotate side to side.
football-dribble|Football dribbling drill|time|sports|other|4x60s|30|Small touches, both feet, head up.
cone-drill|Cone agility drill|time|sports|other|5x20s|40|Sprint and cut around cones, low hips on the turns.
ladder-drill|Agility ladder|time|sports|other|5x30s|30|Quick feet in and out, arms drive.
shuttle-run|Shuttle run|reps|sports|bodyweight|5x4|45|Sprint 10 m, touch the line, turn and back.
sprint|Sprints|reps|sports|bodyweight|6x1|90|Short all-out sprints, full recovery between.
basketball-shooting|Basketball shooting|time|sports|other|4x180s|30|Elbow in, follow through, mix spots.
tennis-footwork|Tennis split-step footwork|time|sports|other|4x45s|30|Split step, shuffle and recover.
boxing-bag|Heavy bag rounds|time|sports|other|5x120s|60|Stay balanced, combinations, breathe out on punches.
padel-session|Padel / tennis session|cardio|sports|other|1x45m|0|Warm up first, steady rallies.
football-match|Football match|cardio|sports|other|1x60m|0|Warm up and stretch after.
`.trim()

// Hand-picked references (verified by title and channel). VIDEOS_AUTO (generated) adds the top YouTube result for the rest.
export const VIDEOS: Record<string, string> = {
  pushup: 'IODxDxX7oi4|Calisthenicmovement', 'pike-pushup': 'fXgou2W10ok|The Bodyweight Process', 'chair-dip': '0326dy_-CzM|LIVESTRONG', plank: 'A2b2EmIg0dA|E3 Rehab',
  'dead-bug': 'GbSC02oU3To|Hinge Health', 'bicycle-crunch': 'HWX93vAoLvw|Hinge Health', 'leg-raise': 'Zr-PtqcpeWM|Nuffield Health', 'mountain-climber': 'cnyTQDSE884|Well+Good',
  'air-squat': '8uoaYwS6iFM|IU Health', 'reverse-lunge': 'Ry-wqegeKlE|Dr. Carl Baird', 'glute-bridge': 'PhTDzR0TpZs|Hinge Health', 'wall-sit': 'JaZNYM3zAP0|Well+Good',
  burpee: 'qLBImHhCXSw|Well+Good', 'jumping-jack': 'uLVt6u15L98|NASM', 'high-knees': 'sTvekaq6vOU|PureGym', 'worlds-greatest-stretch': '-CiWQ2IvY34|Squat University',
  'cat-cow': '1Y0YjXS9sKI|Hinge Health', 'deep-squat-hold': 'IHApHfNA2Ag|Hinge Health', 'brisk-walk': 'gknH0pQwohc|LIVESTRONG', 'bench-press': '4Y2ZdHCOXok|Jeremy Ethier',
  'overhead-press': 'QAQ64hK4Xxs|Jeremy Ethier', 'incline-db-press': 'IP4oeKh1Sd4|Max Euceda', dips: '2z8JmcrW-As|Calisthenicmovement', 'lateral-raise': 'PzsMitRdI_8|Max Euceda',
  'triceps-pushdown': '-zLyUAo1gMw|Max Euceda', 'pull-up': 'eGo4IYlbE5g|Calisthenicmovement', 'lat-pulldown': 'SALxEARiMkw|ATHLEAN-X', 'cable-row': 'vwHG9Jfu4sw|Max Euceda',
  'db-curl': 'cBSD6mQIPQk|Nuffield Health', 'back-squat': 'gcNh17Ckjgg|Jeremy Ethier', rdl: '_oyxCn2iSjU|Jeff Nippard', 'leg-press': 'K5n2vg3oZa4|Colossus Fitness',
  'db-lunge': 'kRzcRkKy1ns|Kelly Matthews', deadlift: 'XxWcirHIwVo|Jeremy Ethier', 'kb-swing': 'sSESeQAir2M|Well+Good', 'hanging-leg-raise': 'Pr1ieGZ5atk|ATHLEAN-X',
  'treadmill-walk': 'NAsObfFJXvE|Live Lean TV', rower: '4zWu1yuJ0_g|Concept2',
}
export interface CatRow { id: string; name: string; kind: 'reps' | 'weighted' | 'time' | 'cardio'; cat: Cat; equip: Equip; sets: number; reps?: number; sec?: number; min?: number; rest: number; cue: string }
export function parseRows(text = ROWS): CatRow[] {
  return text.split('\n').map((l) => {
    const [id, name, kind, cat, equip, st, rest, cue] = l.split('|')
    const [sets, t] = st.split('x'); const n = parseFloat(t)
    const target = t.endsWith('s') ? { sec: n } : t.endsWith('m') ? { min: n } : { reps: n }
    return { id, name, kind: kind as CatRow['kind'], cat: cat as Cat, equip: equip as Equip, sets: +sets, ...target, rest: +rest, cue }
  })
}
