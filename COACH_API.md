# Fitness Coach: coach API (for the bot on the box)

Live app: https://blissful-sonnet-qjq8.here.now/  (here.now slug `blissful-sonnet-qjq8`, display name "Fitness Coach")
Gasser's Sync ID: `FIT-BSES-SNT6-4HG7` (saved in `~/.fitness-coach/config.json`, so `--sid` is optional for him)
Device link for Gasser: https://blissful-sonnet-qjq8.here.now/#/join/FIT-BSES-SNT6-4HG7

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
| GymCheckin | `{id, at, photo (blob id, kind gym), session?, endedAt?, minutes?, verified?, rejected?, reviewNote?, verifiedAt?}`. Created by **Start training** (photo is mandatory), then gym mode; End session adds a WorkoutLog with `note: checkin:<id>` |
| FoodEntry | `{id, time, title, text, photo?(blob id), source home/mum/outside/groceries, place, cost, slot, status pending/analysed, kcal, protein, carbs, fat, fibre, confidence, coachNote, userEntered?, verified?, rejected?, reviewNote?, verifiedAt?}`. Photo-first: the note and numbers are optional; numbers typed by the user set `userEntered` and stay unverified |
| `plan:YYYY-MM-DD` | DayPlan `{targets?, meals:[{slot,time,title,items[],where,source,kcal,protein,cost}], workout?:{kind,title,minutes,when,blocks:[{name,detail}],note}, note}`; overrides the in-app auto plan and targets |
| `body:YYYY-MM-DD` | Daily snap `{date, photos:[blobId], weightKg?, waistCm?, note, verified?, rejected?, reviewNote?, verifiedAt?}`. A new upload resets `verified` |
| `loc:YYYY-MM-DD` | `{date, events:[{state home/office/out, at ISO, auto?}]}`. First open of the day writes an `auto` home event; a manual change within 10 min replaces it |
| `patterns` | Learned routine (app recomputes daily; `patterns --save` from the box): `{ready, observedDays, needed:7, from, to, updatedAt, weekdays:{0..6:{observed, blocks:[{state,from,to,p}], freeHome:[{from,to}], leaves, returns, gymWindow}}}`. 30-min slots, a state needs ≥60% of observed days to form a block; free home = home blocks ≥60 min within 06:00–22:30 minus work hours |
| `account:deleted` | `{at, device}`. Written by Delete account; every device that syncs it signs out. The coach purges everything via `pending-deletions` |
| `blob:<id>` | `{id, kind body/food/scan/gym/profile, chunks[], thumb[], w, h, bytes, date, pose, drive:{status pending/done, fileId, link}}` |
| `scans` | BodyScan[] `{id,date,weightKg,bodyFatPct,muscleKg,visceral,waistCm,bmr,waterPct,photo}` |
| `pantry` | `{fridge:[{id,item,qty,added}], mum:[{date,dish}], notes}` |
| `exp:YYYY-MM` | manual expenses `[{id,date,amount,cat out/groceries/other,note}]` (meal costs are counted automatically) |
| `coach:notes` | last 30 `{id,date,title,body,kind tip/plan/win/warn}`; newest shows on Today |
| `push:<deviceId>` | `{sub (PushSubscription JSON), ua, at, tz}` |
| profile extras | `avatar` (blob id, kind profile: photo or a still frame of a short video), `coachName`, `drive {root, user, bodyProgress, food, bodyScans, gymCheckins, profile}` (each `{id, link}`) |

### Verification model
Every upload (meal, daily snap, gym check-in) starts **unverified** and shows a "Pending review" badge. It is **verified** only
after the coach reviews it with `verify` (or `meal-update`). Only verified items extend streaks; pending items never break
a streak (they keep it alive). Legacy meals with `status: analysed` plus `coachNote` or `confidence` count as verified.
Reject with `{"verified":false,"reason":"…"}`; the app shows the reason.

### Streak rules (shared code: `app/src/lib/logic.ts`, used by the app and coach.mjs)
* **Gym** (daily count): starts at the first verified session and counts calendar days. It stays alive while the gap since the last verified-or-pending session is ≤ 3 days; **3 days in a row without a session breaks it**. At risk = 3rd day with nothing today. Rest days in between show as ❄️ "rest".
* **Food** (weekly, Sat→Fri): a week passes when its logged days' verified kcal total is ≤ 105% of those days' targets (plan targets, else profile targets, else auto). Over 105% breaks the streak. Weeks with < 3 logged days or with pending meals are neutral. The current week shows on-track / at-risk.
* **Daily snap** (daily): consecutive days with a snap, counting back from today (or yesterday if no snap yet today). Display = verified days; pending days keep it alive.
* Milestones: gym/snap 3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365 days; food 1, 2, 4, 8, 12, 16, 26, 52 weeks (celebrated once per device).

### Google Drive layout (per user)
`Fitness Coach` (`1rqg4cOik9HyQQEZDzh4TAbZI0gyIyUJa`) / `<SyncID>` / `Body Progress/<date>`, `Food`, `Body Scans`, `Gym Check-ins`, `Profile`.
Folder ids live in `DRIVE.json → users[<SyncID>]` (`folder, bodyProgress, food, bodyScans, gymCheckins, profile, dated{bodyProgress_<date>}`).
`pending` returns `target {path, sub, dated, folderId, parentId}` per blob; when `folderId` is null create it under `parentId`
(or create the user folder tree first: `drive-folders` says what is missing) and record it with `drive-set`.

## CLI: `node /workspace/fitness-coach/scripts/coach.mjs <cmd>`
Uses the here.now owner API with the key in `~/.herenow/config.json`. All output is JSON.

* Read: `keys`, `dump`, `get <key>`, `summary [--date D]` (profile, day log, eaten totals, plan, pantry, body, scans, expenses)
* Hourly sync job:
  1. `pending` → `{meals: [pending FoodEntry + date], blobs: [images not yet in Drive]}`
  2. For each blob: `export-blob <id> /tmp/x.jpg` → upload to the blob's `target` folder (create missing folders, then `drive-set`) → `mark-drive <id> <fileId> <link>`
  3. `unverified` → every pending meal, gym check-in and daily snap (last 21 days). Review each photo (`export-blob <photoId> …`):
     * meal: `verify <mealId> '{"kcal":650,"protein":42,"carbs":60,"fat":24,"fibre":6,"confidence":"medium","coachNote":"…"}'` (or `meal-update`, which now also verifies). Correct user-typed numbers if they're off.
     * gym check-in: `verify <checkinId>` if the photo plausibly shows a gym / on the way; otherwise `verify <id> '{"verified":false,"reason":"Couldn’t see a gym in this photo"}'`
     * daily snap: `verify snap:<date> ['{"weightKg":90.4}']` (optionally correct the weight)
  4. `remind` → due web-push reminders inside a 90-min window, once per day each. Before the routine is learned it uses the fixed reminder times; once `patterns.ready`, the workout nudge moves to that weekday's usual free-at-home window and only fires while the user is at home. It also sends **streak-at-risk** pushes (gym on the 3rd day, snap before midnight) at the evening free slot (default 20:00). `--dry` to preview.
  5. `pending-deletions --purge` → for each deletion request: purges all `ops`/`blobs` records of that Sync ID; then trash its `driveFolder` with the Drive connector (`trash_file`); then `deletion-done <recordId>` (removes the request and the DRIVE.json entry). Requests are RSA-OAEP encrypted with `~/.fitness-coach/deletion-key.json` (public key baked into the app). Skip `remind`/`pending` for accounts with `account:deleted`.
* Daily planning job: `summary` (now also includes `location {now, events}`, `patterns {ready, observedDays, today}`, `streaks`, `unverified`, `reminders`), `patterns --save`, then `plan <date> @plan.json`, optionally `profile-patch '{"targets":{"kcal":2300,"protein":170,"setBy":"coach"}}'` and `note "<title>" "<body>" --kind plan`.
* Location & routine: `location-log [days=7]` (events per day with local times and durations, plus learning progress X/7), `patterns [--save]` (compute from `loc:*`; `--save` stores it under `patterns`), `streaks` (gym/snap/food streaks with the last 35 days of calendar states and food-week history).
* Drive: `drive-folders` (this Sync ID's folder ids, or what to create), `drive-set '<json>'` (merge folder ids into DRIVE.json; use `{"dated":{"bodyProgress_2026-11-18":"<id>"}}` for date folders).
* Other: `put <key> <json|@file>`, `del <key>`, `import-image <file> --kind body|food|scan --date D [--pose front] [--drive-id ID --drive-link URL]`, `push "<title>" "<body>" --url '#/food?add=1'`, `compact`, `gc-blobs`, `purge --yes`, `new-id`.

Notification deep links: `#/today`, `#/today?train=1` (opens Start training), `#/food?add=1` (opens log sheet), `#/progress?photo=1` (opens daily snap), `#/train`, `#/streaks`, `#/snaps` (snap review).

## Push notifications
VAPID keys: `~/.fitness-coach/vapid.json` (private; public key is baked into the app). here.now cannot run server code or cron, so pushes are
sent from the box by `coach.mjs remind` / `push`. Delivery therefore depends on the hourly job running. Devices subscribe in-app
(More → Settings → Notifications, or the onboarding step). iPhone requires the app to be installed to the Home Screen (iOS 16.4+).

## Deploy
`cd app && npm run build && cd .. && node scripts/deploy.mjs app/dist blissful-sonnet-qjq8` (the stock `herenow` CLI skips dot-folders, so it would drop `.herenow/data.json`).
