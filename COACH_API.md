# Fitness Coach: coach API (for the bot on the box)

The CLI is `node scripts/coach.mjs <cmd>`. It calls `POST $COACH_API_URL/api/coach/<cmd>` with `Authorization: Bearer $COACH_API_TOKEN` (or `apiUrl` / `coachToken` in `~/.fitness-coach/config.json`). Production URL: https://fitness-coach-steel-omega.vercel.app . Schema, rules and deploy steps: `docs/BACKEND.md`.

Command names and JSON shapes below are unchanged. `tick` returns `{"work":false}` when `users.signal.open` is empty. `chat` includes `pendingChat`. `chat-reply` writes the message and sends a push on that request, not on the next 15-minute loop. Meal, snap and workout reminders run from `GET /api/cron/remind` (Vercel Cron), not from `tick`.

Gasser's old Sync ID `FIT-BSES-SNT6-4HG7` still identifies the legacy account until he claims it. After claim, use `--user` (the uid prefix from `tick`) rather than `--sid`.

The here.now storage notes further down are the migration source. New writes go to Firestore.

## How storage works
here.now has no separate KV product; its server-side storage is **Site Data** (a validated record database per site,
declared in `app/public/.herenow/data.json`). There is no query/filter API; lists return newest-first with a cursor.
On top of that the app runs an **encrypted, event-sourced key/value store**:

| Collection | Fields | Purpose |
|---|---|---|
| `ops`   | `o` (owner hash), `e` (AES-GCM ciphertext of `{k, v, ts, d}`) | every write of a key appends one record; last write (server `createdAt`) wins; `v=null` deletes |
| `blobs` | `o`, `e` (ciphertext of a ≤10.8 KB binary chunk) | images, chunked (JPEG 1280px body / 1080px food + 360px thumb) |

* Owner hash = first 16 bytes hex of SHA-256(`fc-owner:` + canonical Sync ID). Key = PBKDF2(SHA-256, 150k, salt `fc-salt-v1`) of the canonical ID (uppercase, no dashes, no `FIT` prefix).
* Browser: public read/insert on both collections (Origin-checked by here.now, rate limits 4000/h ops, 20000/h blobs per IP). Update is disabled; delete is owner-only (API key).
* Each device keeps a replica in IndexedDB and only pulls records newer than the last one it saw. Sync every 30 s while open.
* Site limits: 16 KB per record, 25k records per collection, 1000 creates/hour per site. Run `compact` + `gc-blobs` weekly.

### Keys
| key | value |
|---|---|
| `profile` | Profile (name, sex, age, heightCm, weightKg, goal, focus[], weekPattern {0..6: office/home/off}, gymDaysPerWeek, gymTime early/after3/evening/custom, gymTimeCustom, workHours, budget {total,out,groceries,other,currency}, reminders {photo, meals[], workout, enabled}, targets {kcal,protein,carbs,fat,fibre,setBy,note}, onboarded, drive{…}) |
| `day:YYYY-MM-DD` | `{location: home/office/out (latest, kept for compatibility), meals: FoodEntry[], workouts: WorkoutLog[], gym?: GymCheckin[]}` |
| GymCheckin | `{id: g<sessionId>, at, photo? (first proof snap), session (session id), endedAt, minutes, verified?, rejected?, reviewNote?, verifiedAt?}`. Since Nov 2026 it is written only when an **At the gym** training session finishes, so the gym streak keeps working; no proof → `rejected` with "No snap or note added". Older check-ins (photo-first gym mode) have no `session` |
| `session:<id>` | TrainingSession (see **Training sessions** below) |
| `ex:custom` | the user's own exercises: `[{id: c-…, name, kind reps/weighted/time/cardio, sets, reps?/sec?/min?, rest, cat?, video? (YouTube URL), icon? (fx icon name, e.g. t-back; none = initials tile), cue?, createdAt}]`. Usable in every later session; manage with `exercises --custom`, `exercise-add`, `exercise-del` |
| `train:active` | `{id, startedAt, date}` while a session runs (the app is locked to training mode), `null` otherwise |
| FoodEntry | `{id, time, title, text, photo?(blob id), session? (training session id when added from training mode), photoRemoved? {at, reason} (coach removed a non-food image), source home/mum/outside/groceries, place, cost, slot, status pending/analysed, kcal, protein, carbs, fat, fibre, confidence, coachNote, userEntered?, verified?, rejected?, reviewNote?, verifiedAt?}`. Photo-first: the note and numbers are optional; numbers typed by the user set `userEntered` and stay unverified |
| `plan:YYYY-MM-DD` | DayPlan `{targets?, meals:[{slot,time,title,items[],where,source,kcal,protein,cost}], workout?:{kind,title,minutes,when,blocks:[{name,detail}],note}, note}`; overrides the in-app auto plan and targets |
| `body:YYYY-MM-DD` | Daily snap `{date, photos:[blobId], weightKg?, waistCm?, note, verified?, rejected?, reviewNote?, verifiedAt?}`. A new upload resets `verified` |
| `loc:YYYY-MM-DD` | `{date, events:[{state home/office/out, at ISO, auto?}]}`. First open of the day writes an `auto` home event; a manual change within 10 min replaces it |
| `patterns` | Learned routine (app recomputes daily; `patterns --save` from the box): `{ready, observedDays, needed:7, from, to, updatedAt, weekdays:{0..6:{observed, blocks:[{state,from,to,p}], freeHome:[{from,to}], leaves, returns, gymWindow}}}`. 30-min slots, a state needs ≥60% of observed days to form a block; free home = home blocks ≥60 min within 06:00–22:30 minus work hours |
| `account:deleted` | `{at, device}`. Written by Delete account; every device that syncs it signs out. The coach purges everything via `pending-deletions` |
| `blob:<id>` | `{id, kind body/food/scan/gym/profile, chunks[], thumb[], w, h, bytes, date, pose, drive:{status pending/done, fileId, link}}` |
| `scans` | BodyScan[] `{id,date,weightKg,bodyFatPct,muscleKg,visceral,waistCm,bmr,waterPct,photo}` |
| `pantry` | `{fridge: PantryItem[] (every place, despite the name), mum:[{date,dish}], notes?, seeded?}`. PantryItem `{id, item, added, amount?, unit? pcs/g/kg/ml/l/loaf/can/pack/cup, where? fridge/cupboard/freezer, seed? (id from `SEEDS` in `app/src/lib/pantry.ts`: eggs, aish, foul, cheese, rice, yoghurt, chicken, tuna, tomatoes, …), photo? (blob id, kind `pantry`), low? (user flagged), qty? (legacy text), updatedAt?, usedAt?}`. Recipes and stock maths live in `pantry.ts` (`RECIPES`, `canMake`, `useItems`), shared by the app, the in-app planner and coach.mjs |
| `ex:templates` | named workouts `[{id: t-…, name, place inside/gym, items:[{id, name, kind, sets, reps?, sec?, min?, rest?, cue?, video?, cat?}], createdAt, updatedAt, share? (share token, see **Shared workouts**), imported? {from: share record id, at}}]`. Created by **Build your own** (the name comes first) and kept in step with that session's exercise list; shared workouts land here too |
| `coach:timing` | coach overrides for reminder times `{photo?, workout?, streakCheck?, tip?, meals?: ['HH:MM'], off?: [kinds], until?: date, reason, at}`. Applied by `applyTiming` in `logic.ts` (app and coach). Set with `adapt-set` |
| `coach:adapt` | adaptive-timing change log `{log: [{at, type baseline/shift/coach-set/profile, what, from, to, why}] (last 80), last: {kind: time}}`. Written by `remind`/`tick` whenever a reminder time moves, and when the user edits their profile |
| `exp:YYYY-MM` | manual expenses `[{id,date,amount,cat out/groceries/other,note}]` (meal costs are counted automatically) |
| `coach:notes` | last 30 `{id,date,title,body,kind tip/plan/win/warn}`; newest shows on Today |
| `push:<deviceId>` | `{sub (PushSubscription JSON), ua, at, tz}`. The app re-subscribes on launch when the subscription was made with an old VAPID key |
| `nlog:YYYY-MM-DD` | last 40 pushes sent that day `[{id: n…, k: photo/workout/streak/meal0/tip, at, follow: false/"13:00"/"21:00", title, devices}]` (written by `remind`/`tick`) |
| `nack:YYYY-MM-DD:<deviceId>` | notification opens from one device `[{id, at, url}]` (per device so two devices never overwrite each other). The push url carries `&n=<id>` |
| `coach:habits` | learned usual times `{snap, train, meals[], samples, ready, updatedAt}` (recomputed once a day by `remind`/`tick`; `habits --save`) |
| `coach:tips` | queued tips `[{id, title, body, url, at, sentAt?}]` |
| `coach:lastRun` | `{at, by, state: claimed/done}`; the app's "Coach in Xm" pill counts to `at + 15 min` |
| profile extras | `avatar` (blob id, kind profile: photo or a still frame of a short video), `coachName`, `drive {root, user, bodyProgress, food, bodyScans, gymCheckins, profile}` (each `{id, link}`) |

### Verification model
Every upload (meal, daily snap, gym check-in) starts **unverified** and shows a "Pending review" badge. It is **verified** only
after the coach reviews it with `verify` (or `meal-update`). Only verified items extend streaks; pending items never break
a streak (they keep it alive). Legacy meals with `status: analysed` plus `coachNote` or `confidence` count as verified.
Reject with `{"verified":false,"reason":"…"}`; the app shows the reason, and the badge reads **Not verified**. Unverified items always stay visible.

Review rules for the coach:
* **Food photo doesn't match the entry** (photo of pasta, entry says salad; or numbers far off): `verify <mealId> '{"verified":false,"reason":"The photo doesn’t match this meal"}'`. Not verified.
* **Not food at all** (a selfie, a screenshot, a random picture) in a food entry: `remove-photo <mealId> --reason "This wasn’t a food photo, so I removed it"` deletes the image entirely (blob meta, chunks and thumb; delete the Drive copy listed in `driveFilesToDelete`). Add `--reject` to also mark it not verified; otherwise judge the remaining text normally.
* **Training session** (`session:<id>`): proof is a snap **or** a written justification. Verify a believable justification (e.g. "Trained at home, phone was charging") just like a photo. A session with neither is shown as Not verified automatically. Gym sessions: `verify session:<id>` also stamps the linked gym check-in, so the gym streak updates. A gym-proof snap that is clearly unrelated: `remove-photo session:<id> <blobId> --reason …`.

### Streak rules (shared code: `app/src/lib/logic.ts`, used by the app and coach.mjs)
* **Gym** (daily count): starts at the first verified session and counts calendar days. It stays alive while the gap since the last verified-or-pending session is ≤ 3 days; **3 days in a row without a session breaks it**. At risk = 3rd day with nothing today. Rest days in between show as ❄️ "rest".
* **Food** (weekly, Sat→Fri): a week passes when its logged days' verified kcal total is ≤ 105% of those days' targets (plan targets, else profile targets, else auto). Over 105% breaks the streak. Weeks with < 3 logged days or with pending meals are neutral. The current week shows on-track / at-risk.
* **Daily snap** (daily): consecutive days with a snap, counting back from today (or yesterday if no snap yet today). Display = verified days; pending days keep it alive.
* Milestones: gym/snap 3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365 days; food 1, 2, 4, 8, 12, 16, 26, 52 weeks (celebrated once per device).

### Training sessions (`session:<id>`, pure helpers in `app/src/lib/training.ts`)
`{id, date, place inside/gym, workout (e.g. gym-push), title, startedAt, endedAt?, minutes?, kcal?, exercises:[{id, name, kind reps/weighted/time/cardio, done?, sets:[{reps?, kg?, sec?, min?, km?, done?}]}], proof:{photos:[blobId], text?}, foods?:[mealId], note?, noProof?, checkin? (gym check-in id), verified?, rejected?, reviewNote?, verifiedAt?}`.
Flow in the app: **Start training** → Inside or At the gym → pick a workout → locked training mode (only Finish, Add food, Take a snap). Live edits stay on the device and are saved to `session:<id>` on start, when an exercise is ticked done, on every snap/meal, every 2 minutes while changed, and on Finish. Finish also adds a WorkoutLog (`note: session:<id>`) to `day:<date>` and, for gym sessions, a GymCheckin. Meals added during the session carry `session: <id>`.
Exercise catalogue: **220 exercises** in `app/src/lib/catalog.ts` (one pipe-delimited row each: `id|name|kind|cat|equip|SETSxTARGET|rest|cue`; groups chest, back, shoulders, arms, legs, glutes, core, full, cardio, mobility, sports). Workouts (`training.ts`, 7 inside, 9 gym, including **Build your own**) are only suggestions: in training mode the user can add any catalogue or custom exercise and remove any exercise. Videos: 38 hand-picked in `catalog.ts VIDEOS`, ~178 auto-picked top search results in `videos-auto.ts` (generated by `scripts/pick_videos.py`, not hand-verified), and a YouTube search link for the rest. 50 exercises have clay illustrations; illustrations are `app/src/assets/ex/ex-[f-]<id>.webp` (male / female clay figures).

### Couples and family (Together)
Each user has a one-way **partner code** `FC-XXXXX-XXXXX` = SHA-256(`fc-share:` + canonical Sync ID) mapped to 10 chars. It cannot open their data. Shared spaces sit in the same `ops` collection with their own owner hash and key: owner = SHA-256(`fc-<label>:<secret>`)[:16], key = PBKDF2(60k, salt `fc-<label>-v1`):
* `card:<code>` holds `card` `{code, name, sex, avatar, coachName, at}`
* `inbox:<code>` holds `req:<fromCode>` link requests
* `group:<GRP-XXXX-XXXX-XXXX>` (Round 5): `meta {name, desc, tier, icon, by, createdAt}`, `image` (small JPEG data URL), `role:<canon code> {admin, plays, kicked, by, at}`, `share:<code>` built with the member's `group` privacy (streaks + gym by default). Profile keeps `groups:[{code, name, joined, owner?}]`; `quick: true` means they signed up through an invite link with only name / sex / athletic background, so ask for age, height and weight gently in chat.
* Invite links: `#/f/<FAM-code>` (family) and `#/g/<GRP-code>` (group), with a QR in the app. They are keys: never print them.
* `circle:<secret>` holds one `share:<code>` per member (built on the device from that member's privacy toggles: streaks, gym, food, location, snaps, weight) and, for families, `meta {name}`. Couple secret = `COUPLE` + both codes sorted; family secret = the `FAM-XXXX-XXXX-XXXX` code.
Profile also has `targetWeightKg` and `coachName` (asked in onboarding and in Edit profile). Profile keeps `couple {code, name, sex, status pending/active, since}` and `family {code, name, joined, owner}`. Couples need `sex` set on both sides (one man, one woman); the Together screen now asks for it inline.

* `dm:<secret>` (secret = `DM` + both canonical codes sorted) is a pair's chat: `m:<id>` `{id, from: <code>, name, kind: text|kiss|nudge|media, text?, media?, at}` (one record per message, so nothing is overwritten), `read:<code>` = the `at` of the last message that person has seen, `drive:<msgId>` = `{fileId, link, at}` once the coach filed the sender's media to Drive, and `mem:<id>` pair memories.
* `media` = `{kind: image|video|voice, chunks: [blob ids, 10.8 KB each, encrypted with the dm key], mime, bytes, w?, h?, dur?, thumb (48 px data URL)}`. Limits on the device: photos re-encoded to 1280 px JPEG; videos up to 60 s, re-encoded to ≤480 px / ~600 kbps when over 3 MB; voice notes Opus/WebM (MP4/AAC on iPhone) at 32 kbps, up to 2 min.
* Memories: `mem:<id>` `{id, by: <code>, byName, date, title, text?, photos: [media], at}` in the pair's `dm` space, or in the family `circle` for family-wide memories. `drive:<memId>:<n>` marks photo n filed.
* Profile photos: the user's own photo is `profile.avatar` (a `blob:` id, kind `profile`, in their own store; filed to Drive `Profile/`). Partners see `card.avatar` (96 px data URL, the fallback) and `card.avatarHd` = `{chunks, w, h, src}` (a 512 px JPEG q0.86 stored as blob chunks under the card key). Share snapshots carry the same `avatarHd`. This is the fix for the pixelated partner photo (it used to be a 48 px thumbnail stretched to 74–88 px).
* `share.gym` now has `active`, `since` (training start), `title` and `place`. The partner's avatar shows a live ring with a timer while `active` and the snapshot is < 4 h old. The app publishes immediately when training starts and finishes.

**Security note:** partner and family codes are *semi-private*. Chats and memories use the same model as the couple circle: anyone holding both codes of a pair could derive the dm key, so treat codes like invite links. Anyone who has a partner code can read that person's public card (name, sex, avatar, coach name) and send a request; anyone who has a family code can read every member's shared snapshot and join. Neither code ever reveals a Sync ID or private data, but treat them like an invite link: share them only with family, and never print them in logs (`together` and `summary` omit all codes). Leaving or deleting the account removes your share.

### Talk to coach (own store)
* `cmsg:<id>` `{id, from: me|coach, text?, at, kind: text|media, image?: <blob id, kind chat>, mood?}`. The user writes `from: me`; `chat-reply` writes `from: coach` with a mascot mood (`happy, proud, thinking, lazy, fedup, mad, sad`).
* `creact:<msgId>` `{r: like|dislike, at}` = the coach's 👍/👎 on one of the user's messages (badge on the bubble, a push, and a Notifications entry). Written by `react` or `chat-reply --react`.
* `notif:read` `{at, ids[]}` = the Notifications page read state (mark-all time + individually opened items). Quiet for `tick`.
* `coach:notes` entries now carry `at` and `mood` and also show in the chat. There is no separate notes page any more (`#/coach` redirects to `#/talk`); the chat menu has a Notes sheet grouped by day. Several `note`s in a row are fine: each one pushes. `chat:read {at}` = last coach message seen (drives the badge on the avatar). `coach:chat {answered}` = everything up to that time has been answered.

### Registration (`fc-hello`)
On first open the app posts `{sid, at}` RSA-OAEP encrypted with the coach key (same key as deletion requests) to owner `fc-hello`, once per device per Sync ID. `tick` / `users-scan` decrypts these into `~/.fitness-coach/users.json` (box only, `ignore[]` for demo/test IDs) and deletes the record. This is how partners and family become known users (pushes, Drive folders, chat). Tests set `localStorage['fc.nohello']`.

### Google Drive layout (per user)
`Fitness Coach` (`1rqg4cOik9HyQQEZDzh4TAbZI0gyIyUJa`) / `<SyncID>` (new users: `<Name> (<SyncID>)`) / `Body Progress/<date>`, `Food`, `Body Scans`, `Gym Check-ins`, `Profile`, `Chat media`, `Memories`.
Folder ids live in `DRIVE.json → users[<SyncID>]` (`folder, folderName?, bodyProgress, food, bodyScans, gymCheckins, profile, chatMedia, memories, dated{bodyProgress_<date>}`). Each person's media goes to their own folder: chat media and memory photos are filed by whoever sent/added them.
`pending` returns `target {path, sub, dated, folderId, parentId}` per blob, plus `signedUrls` (storage key → 6-hour GET URL: S3 presigned while `CLOUDFRONT_DOMAIN` is unset, CloudFront signed once it is). `export-blob` still returns the file bytes. When `folderId` is null create it under `parentId`
(or create the user folder tree first: `drive-folders` says what is missing) and record it with `drive-set`.

## CLI: `node /workspace/fitness-coach/scripts/coach.mjs <cmd>`
Uses the here.now owner API with the key in `~/.herenow/config.json`. All output is JSON.

* Read: `keys`, `dump`, `get <key>`, `summary [--date D]` (profile, day log, eaten totals, plan, pantry, body, scans, expenses, plus `training {active, sessions (7 days)}`, `together` (couple/family brief), `engagement` (7 days), `lastRun`)
* Together: `together` → `{sex, canLink, requests:[{name, sex, at}], couple:{status, name, sex, since, iShare, partner: their shared snapshot}, family:{name, owner, iShare, members:[snapshots]}}`. Images are shown as `"image"`; codes are never printed. Since Round 5 also `groups:[{name, desc, tier C|B|A|S, creator, admin, competing, removed, myRank, size, leaderboard:[{rank, name ('You' for the user), weekScore (the space's current points-period total; a week by default, or the month / 6 months / year that space chose), points (same number), gymDays, trainingNow}], members:[snapshots + admin/competing]}]`. Coach groups like a team captain: celebrate rank changes, call out who is close behind, nudge before the period closes, and never shame. If the user is `competing: false` they run the group: coach them on keeping members active instead.
* Debug: `history <key> [field,field]` → every stored record of a key (oldest first) with `at` and the writing device; `family`/`couple` codes are blanked.
* Exercises: `exercises [--q text] [--cat chest|…|sports|mine] [--custom] [--full] [--limit N]` (catalogue plus the user's own; works without `--sid` for the catalogue only), `exercise-add '<json>'` (upsert into `ex:custom`; needs `name` and `kind`), `exercise-del <c-id>`. `summary.training.customExercises` lists the user's own.
* Pantry (meals from what is at home): `pantry [--date D]` → `{atHome, where, items:[{id,item,text,where,low,out}], low, finished, canMake:[recipes with kcal/protein], almost:[recipes missing one thing], mum, notes}`; `pantry-use --recipe <id>` or `pantry-use '[["eggs",3],["<itemId>",0.2]]'` (takes stock off, returns what ran low); `pantry-set '{"item":"Eggs","amount":12,"unit":"pcs"}'` (upsert by id, then by name); `pantry-del <itemId>`.
* Named workouts: `templates` → the user's `ex:templates` (name, place, items, shared?, imported?).
* Adaptive timing: `adapt [days=14]` (alias `habits-explain`) → today's reminder times with the reason for each (`fixed`, `patterns`, `habit (n samples)`, `coach override until …`), learned habits, engagement, the `coach:adapt` log and every recent send with opened/acted. `adapt-set <photo|workout|streakCheck|tip|meals> <HH:MM[,HH:MM]|off> --reason "…" [--days N]` writes `coach:timing` and logs a `coach-set` entry; `adapt-set clear --reason "…"` removes the overrides. Always give a reason; the app shows it.
* Training: `sessions [days=14] [--full]` (newest first, with status active/pending/verified/rejected, sets, volume, proof), `session <id>` (one session with every exercise and set)
* Progress: `game` → the same JSON as `GET /api/progress` (`xp`, `xpWeek`, `xpParts`, `rates`, `title`, `level`, `quests`, `achievements`, `prs`, `week`, `weight`; `week` has no `score` since Round 7, competition is Points). Computed, not stored. Rest the user picked per exercise is `train:rest`.
* Any command accepts `--user <8-char id>` (from `tick` output) instead of `--sid`, so routine logs never contain Sync IDs.
* Hourly sync job:
  1. `pending` → `{meals: [pending FoodEntry + date], blobs: [images not yet in Drive]}`
  2. For each blob: `export-blob <id> /tmp/x.jpg` → upload to the blob's `target` folder (create missing folders, then `drive-set`) → `mark-drive <id> <fileId> <link>`
  3. `unverified` → every pending meal, gym check-in, daily snap and finished training session (last 21 days). Review each photo (`export-blob <photoId> …`):
     * meal: `verify <mealId> '{"kcal":650,"protein":42,"carbs":60,"fat":24,"fibre":6,"confidence":"medium","coachNote":"…"}'` (or `meal-update`, which now also verifies). Correct user-typed numbers if they're off.
     * gym check-in: `verify <checkinId>` if the photo plausibly shows a gym / on the way; otherwise `verify <id> '{"verified":false,"reason":"Couldn’t see a gym in this photo"}'`
     * daily snap: `verify snap:<date> ['{"weightKg":90.4}']` (optionally correct the weight)
     * training session: `verify session:<id>` or `verify session:<id> '{"verified":false,"reason":"…"}'` (also stamps its gym check-in)
     * wrong image: `remove-photo <mealId|gymId|session:<id>|snap:<date>> [blobId] [--reason "…"] [--reject]`
  4. `remind [--dry] [--force]` → due web-push reminders inside a 90-min window. Times come from the fixed reminders, then `patterns`, then **learned habits** (`coach:habits`: snap 10 min before the usual snap time, training 20 min before the usual start, meal nudges 20 min after usual meal times; 4+ samples needed). A reminder that was not opened and not acted on is re-sent at **13:00** and **21:00** (max 2 follow-ups a day) until that habit is learned. Every push is logged to `nlog:<date>`; opens come back via `nack:`. Queued tips go out once a day at the user's best-responding hour (default 19:30). Before the routine is learned it uses the fixed reminder times; once `patterns.ready`, the workout nudge moves to that weekday's usual free-at-home window and only fires while the user is at home. It also sends **streak-at-risk** pushes (gym on the 3rd day, snap before midnight) at the evening free slot (default 20:00). `--dry` to preview.
  5. `pending-deletions --purge` → for each deletion request: purges all `ops`/`blobs` records of that Sync ID, plus its partner card, inbox, its `share:` record in each couple/family circle and requests it sent; then trash its `driveFolder` with the Drive connector (`trash_file`); then `deletion-done <recordId>` (removes the request and the DRIVE.json entry). Requests are RSA-OAEP encrypted with `~/.fitness-coach/deletion-key.json` (public key baked into the app). Skip `remind`/`pending` for accounts with `account:deleted`.
* Talk to coach: `chat [--user u]` → `{coach, user, lang: ar|franco|en, unanswered:[{id, at, text, image}], recent:[…14], moods, answered}`; `chat-reply "<text>" [--mood m] [--quiet]` (writes the reply, marks all answered, pushes `<Coach>: text` → `#/talk`). Reply in the user's language: `ar` = Egyptian Arabic script, `franco` = Arabic in Latin letters with 2/3/5/7, `en` = English. `note … [--mood m] [--quiet]` now pushes too (shows in the chat). Chat images: `export-blob <image>`.
* Reactions: `react <msgId|last> like|dislike [--quiet]` (ids from `chat`; `recent[].reaction` shows existing ones), or `chat-reply "…" --react like|dislike` to react to the latest unanswered message and reply in one go.
* Chat messages the sender deleted (`deletedAt`) or that ran out (disappearing messages, `exp`) are skipped by `chat-media` and never shown to the coach as content. Memories are never removed by disappearing messages.
* Chat & memory media → Drive: `chat-media [--user u]` → items `{ref, kind, mime, bytes, at, with|memory, target {path, sub, folderId, parentId, file}}`; `export-chat-media <ref> <file>` (fails with `message deleted by its sender` if the message was deleted or ran out; skip it and move on); upload to `target`; `mark-chat-media <ref> <fileId> <link>`.
* Users: `users-scan` (read `fc-hello` registrations; `tick` does it automatically and reports `newUsers`). For a new user, `drive-folders --user u` gives the folder name and subfolders to create, then `drive-set --user u '{…}'`.
* Notifications: `tip "<text>" [--title T] [--url #/x] [--now]` (adds a coach note and queues a push), `engagement [days=14]` (sent / opened / acted per kind, best hour, habits), `habits [--save]`.
* 15-minute routine: `tick` (see below).
* Daily planning job: `summary` (now also includes `location {now, events}`, `patterns {ready, observedDays, today}`, `streaks`, `unverified`, `reminders`), `patterns --save`, then `plan <date> @plan.json`, optionally `profile-patch '{"targets":{"kcal":2300,"protein":170,"setBy":"coach"}}'` and `note "<title>" "<body>" --kind plan`.
* Location & routine: `location-log [days=7]` (events per day with local times and durations, plus learning progress X/7), `patterns [--save]` (compute from `loc:*`; `--save` stores it under `patterns`), `streaks` (gym/snap/food streaks with the last 35 days of calendar states and food-week history).
* Drive: `drive-folders` (this Sync ID's folder ids, or what to create), `drive-set '<json>'` (merge folder ids into DRIVE.json; use `{"dated":{"bodyProgress_2026-11-18":"<id>"}}` for date folders).
* Other: `put <key> <json|@file>`, `del <key>`, `import-image <file> --kind body|food|scan --date D [--pose front] [--drive-id ID --drive-link URL]`, `push "<title>" "<body>" --url '#/food?add=1'`, `compact`, `gc-blobs`, `purge --yes`, `new-id`.

## The 15-minute routine: `tick`
`node scripts/coach.mjs tick` is cheap and safe to run from several bots:
* Lists `ops` once, decrypts only known users (`~/.fitness-coach/config.json` `sid` + `users[]` + DRIVE.json users), sends any due mechanical reminders (no tokens needed), and prints **one line** of JSON.
* Idle → `{"work":false}` (plus `"sent":[…]` if a reminder went out). Busy (another tick holds `~/.fitness-coach/tick.lock`, < 2 min old) → `{"work":false,"busy":true}`.
* Work → `{"work":true,"users":[{"u":"1a2b3c4d","name":"Gasser","changed":["day","session:…","chat"],"chat":1,"media":2,"meals":1,"unverified":2,"blobs":1,"active":false}]}`. `chat` = unanswered messages to the coach (these skip the 10-minute guard), `media` = chat/memory media not yet in Drive.
* Partner/family pushes are mechanical: for every user with push enabled, new kisses, nudges and messages in their dm spaces (newer than the last push and their read marker) are pushed (`sent: ["<u>:kiss|nudge|dm"]`). Only user-made changes count (the coach's own writes and quiet keys like `push:`, `nlog:`, `nack:`, `loc:`, `coach:*`, `train:active` are ignored).
* A user handled less than **10 minutes** ago (box-local `~/.fitness-coach/tick.json` or the shared `coach:lastRun`) is skipped. Reporting a user claims it for 10 minutes (`coach:lastRun.state = claimed`).
* When finished with a user: `tick --mark <u>` (stamps `coach:lastRun` = done; the app timer uses it).
* `--peek` reads without sending, claiming or saving. `--sids A,B` overrides the user list (tests with throwaway IDs).
* A work entry can carry `profile: ["weightKg","weekPattern",…]` when the user edited their profile since the last tick (field-level hashes in `tick.json`). The coach's own `profile-patch` is not reported (fixed in round 3: the latest profile write tagged `d:'coach'` is absorbed, and `--mark` refreshes the hashes). Re-plan targets when body fields changed; an adapt `profile` entry is logged automatically.
Routine prompt: see AGENTS.md → "Every 15 minutes" (round 3 adds `chat`/`chat-reply`, `chat-media` filing and new-user folders).

Notification deep links: `#/talk` (coach chat), `#/dm?c=<code>` (partner/family chat), `#/memories?s=dm:<code>|fam`, `#/today`, `#/today?train=1` (opens Start training: place → workout), `#/food?add=1` (opens log sheet), `#/progress?photo=1` (opens daily snap), `#/train` (records), `#/train?s=<sessionId>` (one session), `#/train?d=<date>` (one day), `#/streaks`, `#/snaps` (snap review), `#/calendar?d=<date>` (detailed day: places with times, meals, sessions, snaps, expenses, plan, coach notes), `#/pantry`, `#/w/<recordId>~<secret>` (shared workout import).

## Shared workouts
* **Share** on a named workout (Train → Your workouts, or the Start sheet) creates one `ops` record: a random 16-char secret → `deriveSpace('workout', secret)` (60k PBKDF2, salt `fc-workout-v1`) gives the owner hash and AES key. Payload `{k:'workout', v:{v:1, name, place, items, sharedAt}}`: no name, Sync ID, owner or photos of the sharer. The template stores `share` = `recordId~secret`; the same link is reused until the workout changes.
* Link: `<site>/#/w/<recordId>~<secret>`. Shared with the Web Share API, else copied to the clipboard.
* Opening it: the app saves the token (`localStorage fc.pendingWorkout`), fetches `./.herenow/data/ops/<recordId>` (public read), checks the owner hash matches the secret, decrypts, and adds it to `ex:templates` with `imported.from` (opening twice does not duplicate). Custom exercises in it are copied into the recipient's `ex:custom`. With no account the recipient sees the welcome screen and a toast; the import runs straight after onboarding.
* The record is not tied to anyone, so `compact`/`purge` of a user leaves shares alone; delete one with the owner API if ever needed.

## Videos
Exercise videos are `youtube-nocookie` embeds. The site sends `Referrer-Policy: no-referrer`, which makes YouTube refuse the embed with **Error 153** in installed PWAs; the iframe therefore sets `referrerPolicy="strict-origin-when-cross-origin"` plus `origin`/`widget_referrer` params. Every sheet also has **Open in YouTube**. Check all stored ids with `node scripts/check_videos.mjs` (oEmbed; prints bad ids).

## Push notifications
VAPID keys: `~/.fitness-coach/vapid.json` (private; public key is baked into the app). here.now cannot run server code or cron, so pushes are
sent from the box by `coach.mjs tick` / `remind` / `push` / `tip`. Delivery therefore depends on the 15-minute routine running. VAPID keys were regenerated on 17 Nov 2026; devices that subscribed with the old key re-subscribe automatically the next time the app opens (permission already granted), or after toggling notifications. Devices subscribe in-app
(More → Settings → Notifications, or the onboarding step). iPhone requires the app to be installed to the Home Screen (iOS 16.4+).

## Deploy
`cd app && npm run build && cd .. && node scripts/deploy.mjs app/dist blissful-sonnet-qjq8` (the stock `herenow` CLI skips dot-folders, so it would drop `.herenow/data.json`).
