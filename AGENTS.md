# AGENTS.md — Fitness Coach

This is the project guide for anyone (human or agent) continuing work on **Fitness Coach**. Read this file first, then `docs/BACKEND.md` for Firebase, Vercel and the coach HTTP API, and `COACH_API.md` for command shapes. Do not guess at storage keys, streak rules, deploy steps, or secret locations.

**Current backend:** Vercel project `fitness-coach` (root directory `app`, functions in `app/api/*`, production https://fitness-coach-steel-omega.vercel.app) and Firebase project `shining-sol-392312`. Identity is Firebase Auth (Google and email/password). Firestore is the database. The here.now notes below describe the previous design and the migration source. Do not deploy rules or the site until review. Local emulators use `--project demo-fitness-coach`, not the live project. The live Storage bucket is not created yet.

---

## What this product is

Fitness Coach is a personal, installable Progressive Web App that acts as Abdelrahman Gasser's AI fitness coach. It is not a generic "log every meal and obsess over the gym" tracker. It is built around a busy work life: some days he is at home (the gym is five minutes away), some days he is at the office or out (a 20-minute bodyweight session is the right call), and food should come from what is actually available — home cooking, his mum's dishes, the fridge, groceries, or eating out — within a monthly budget.

The app itself is the client: it captures photos, location changes, plans, streaks and settings, and syncs an encrypted replica to here.now. The "coach" is not a model running inside the site. here.now cannot run server code or cron. The coach is a Grok Bot on the box, driven by two scheduled routines, that reads pending photos and logs through `scripts/coach.mjs`, verifies them, files images to Google Drive, writes the next day's meal and workout plan, and sends web-push reminders.

Gasser should never feel that using the app is a second job. The product principle is **photo-first, coach-verified, low data entry**. The user takes a picture (food, a daily body snap, a gym check-in). Optional notes and numbers are allowed but stay unverified. The coach reviews the photo later, sets or corrects calories and macros, confirms that a gym photo really is a gym photo, and only then does the entry count toward streaks.

---

## Who it is for, and the standing goals

Built first for **Abdelrahman Gasser** (Africa/Cairo, UTC+2). Multi-user is supported — anyone with a Sync ID can use the app, with no login — but the plans, budget, tone and gym assumptions are tuned to him.

- **Goal:** reduce lower-belly fat and get slimmer, firmer and stronger (body recomposition, not a crash cut).
- **Background:** former gymnast until age 17, can do 50 push-ups, used to go to the gym, coming back around a heavy work schedule.
- **Work:** TailoredTech / Bahri. Office vs home days vary. Bahri work is roughly 07:00–15:00 Cairo, Monday–Friday, with short-notice morning calls. Some evenings are development work. Client meetings often arrive as Teams invites, so both Google Calendar and Outlook Calendar matter. A sibling agent, "my buddy", knows the work calendar and is the right place to ask about a given day's meetings when writing the daily plan.
- **Training shape:** gym at most 3–4 days a week (sometimes 2), five minutes from home. On office or out days, a 20-minute home or office bodyweight session is fine.
- **Food budget:** 6,000 EGP per month. Currency is EGP. Plans should say where to get each item (home, mum, fridge/pantry, groceries, eating out) and stay inside the budget. After an overshoot (for example a Papa John's night), the following day or two should rebalance gently — see `adaptiveTarget` in `app/src/lib/model.ts`.
- **Week:** Saturday to Friday (Egypt). Streak weeks and budget weeks follow this, not Monday–Sunday.
- **Timezone:** `Africa/Cairo`. Date helpers in `app/src/lib/model.ts` default to this.

Onboarding (in the app) collects name, sex, age, height, weight, a weekly home/office/off pattern, preferred gym time, work hours, budget split, reminder times, and an optional profile photo (still or a frame from a short video).

---

## Live deployment and identities

| | |
|---|---|
| Live app | https://blissful-sonnet-qjq8.here.now/ |
| here.now slug | `blissful-sonnet-qjq8` |
| Display name | Fitness Coach |
| Gasser's Sync ID | `FIT-BSES-SNT6-4HG7` |
| Device link | https://blissful-sonnet-qjq8.here.now/#/join/FIT-BSES-SNT6-4HG7 |
| Demo Sync ID (tests only) | `FIT-ED3F-FFD9-CD6S` |

The real Sync ID may appear in docs and in `DRIVE.json`. That is acceptable only because this repository is **private**. Never make the repo public without stripping IDs, Drive folder IDs, and any personal screenshots.

---

## Feature list

### Onboarding and identity

- No username or password. Identity is a **Sync ID** of the form `FIT-XXXX-XXXX-XXXX` (alphabet `23456789ABCDEFGHJKMNPQRSTVWXYZ` — 0, 1, I, L, O, U are omitted).
- A new user can generate an ID or paste an existing one. `#/join/<SyncID>` deep-links a device into that account.
- Sex (male/female) switches the clay character set and the onboarding "user" illustration. Female characters are modest, with a soft lavender hijab. That was a design choice; it can be redone without the hijab if Gasser asks.
- Optional **profile photo**: take a photo or a short video still. Used in the Today greeting, comparisons, and (when shared) couples/family views.

### Today

- No fixed top app bar. Today opens with the profile photo (or character) and a greeting.
- **Live location, not "today's pitch".** The user is *currently* at home, at the office, or out. The first open of a calendar day writes an automatic `home` event. A manual change within 10 minutes replaces that auto event (so a morning correction is not logged as a real trip). Every later change is timestamped on a timeline (`loc:YYYY-MM-DD`).
- After **7 observed days**, the app (and `coach.mjs patterns --save`) learns a weekday routine: usual blocks, when he typically leaves and returns, and free-at-home windows. Workout reminders then prefer a free-at-home slot, and only fire while he is actually home (the gym is five minutes away).
- **Streaks** (gym, food, daily snaps) are visible from Today in a Duolingo-like calendar. Full view is `#/streaks`.
- **Start training** and **Take a snap** sit side by side as the two primary actions (training gradient and blue). Start training no longer needs a gym photo; it opens the place picker (see Training). Take a snap opens the daily snap sheet.
- Quick tiles under them: Log food, Records (`#/train`), Scan, Streaks.
- A tiny **"Coach in Xm"** pill (top right, `components/coach-timer.tsx`) counts to `coach:lastRun + 15 min`, rolled forward in 15-minute steps.
- A **notifications card** appears on Today until that device has enabled push. On iPhone it explains that the app must be added to the Home Screen first (iOS 16.4+).

### Streaks

Shared logic lives in `app/src/lib/logic.ts` and is used by both the app and `coach.mjs`. Do not fork the rules.

- **Gym (daily count):** starts at the first verified session. It stays alive while the gap since the last verified-or-pending session is ≤ 3 days. **Three days in a row without a session breaks it.** At risk = third day with nothing today. Rest days in between show as ❄️ rest.
- **Food (weekly, Saturday→Friday):** a week passes when the logged days' verified kcal total is ≤ 105% of those days' targets (plan targets, else profile targets, else auto). Going over 105% breaks the streak. Weeks with fewer than 3 logged days, or with pending meals, are neutral. The current week shows on-track or at-risk.
- **Daily snaps (daily):** consecutive days with a body snap, counting back from today (or yesterday if today's snap is not in yet). Display uses verified days; pending days keep the streak alive.
- **Pending items never break a streak** while they wait for coach review.
- Milestones: gym/snap at 3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365 days; food at 1, 2, 4, 8, 12, 16, 26, 52 weeks. Celebrated once per device.

### Verification model

Every upload (meal, daily snap, gym check-in) starts **unverified** and shows a "Pending review" badge. It becomes **verified** only after the coach runs `verify` (or `meal-update`, which also verifies). The coach may change user-typed calories. Reject with a reason; the app shows it. Legacy meals with `status: analysed` plus a `coachNote` or `confidence` count as verified.

### Food, plans, budget, pantry

- Food logging is photo-first. Title/source/place/cost and typed macros are optional. Typed numbers set `userEntered` and stay unverified until review.
- Sources: home, mum, outside, groceries — each has a 3D icon, not an emoji.
- Built-in planner templates exist in `app/src/lib/planner.ts` until the daily coach plan (`plan:YYYY-MM-DD`) overrides them.
- Budget screen tracks the 6,000 EGP month, split across eating out, groceries and other. Meal costs count automatically; manual expenses live under `exp:YYYY-MM`.
- **Pantry & fridge** (`screens/Pantry.tsx`, logic in `lib/pantry.ts`; opens from Food and More): items with a count or weight (unit chips, −/+ steppers), place (fridge/cupboard/freezer), optional photo, "running low". 18 seeded staples (6 with clay images in `assets/pantry/`, the rest emoji tiles). "Cook at home" shows recipes the stock covers; **I made this** takes the stock off. Mum's dishes and notes stay. When the user is at home, the in-app planner and the coach (`pantry` → `canMake`) plan meals from it and call `pantry-use` once a matching meal is logged.
- **Detailed calendar** (`screens/Calendar.tsx`, More → Detailed calendar, `#/calendar?d=`): month grid (Saturday-first) with training/food/snap dots and where the day was mostly spent; tapping a day shows a timeline of home/office/out with times, meals with photos, sessions with proof, the daily snap, gym check-ins and body scans, plus totals, expenses, the plan and coach notes.

### Training (records + training mode)

- **Train tab = records only** (`screens/Train.tsx`): finished sessions grouped by day (90 days), with a Start button. Tap a session → detail (`#/train?s=<id>`): exercises and sets, snaps, justification, meals logged during the session, verification badge and coach note. Tap a day header → day detail (`#/train?d=<date>`). Older WorkoutLogs without a session show as simple records.
- **Start training** (`components/training.tsx` `StartTrainingSheet`): Inside or At the gym (two big cards) → workout grid with icons (6 inside, 8 gym, from `lib/training.ts`) → session starts.
- **Training mode** (`screens/Training.tsx`): while `train:active` is set the app is **locked**. No navigation; only **Add food**, **Take a snap** and **Finish**. Header with live timer, set progress bar and counts; exercise strip; current exercise card with the clay illustration (male/female by profile sex), an **eye** button that opens a YouTube reference (`youtube-nocookie` embed + "Watch on YouTube" link), a done tick, and set rows whose inputs fit the exercise (weighted: kg + reps; reps-only: reps, no weight for push-ups; time: seconds + hold timer; cardio: minutes + km). Ticking a set starts a rest timer overlay (+15 s, skip). Next-up card underneath.
- **Exercise library** (`components/exercise-library.tsx`, data in `lib/catalog.ts`): 220 exercises across 11 groups, search box, group chips (All, Mine, then each group), a **No equipment** toggle (on by default inside), eye button for the video, add button. Opens from the Train tab (**Library**) and from training mode (**Add exercise** / the + tile; it opens automatically for an empty **Build your own** session). Workouts are suggestions; any exercise can be added or removed mid-session (remove asks first if sets were ticked).
- **Custom exercises** (`ex:custom`): name, metric (reps / kg+reps / time / distance), sets and target, group, optional YouTube link, icon picked from the fx set (default: a generic initials tile in the group colour). Edit or delete from **Mine**. The coach reads them with `exercises --custom`.
- **Named workouts** (`ex:templates`, `lib/workouts.ts`): **Build your own** asks for a name first, saves the workout, and keeps its exercise list in step with the session. Saved and shared workouts appear under **Your workouts** on Train and in the Start sheet, with Start, Share and delete. **Share** makes a link (`#/w/<recordId>~<secret>`, one anonymous encrypted `ops` record; see COACH_API.md → Shared workouts). Opening it imports the workout; without an account the user onboards first and the import follows.
- **Videos**: YouTube Error 153 in the installed PWA came from the site-wide `Referrer-Policy: no-referrer`; the iframe now sends `strict-origin-when-cross-origin`. **Open in YouTube** is always shown as a fallback. `scripts/check_videos.mjs` validates all ids via oEmbed.
- **Proof** is a snap or a short justification on the Finish sheet (both optional). A session with neither shows **Not verified**; others show Pending review until the coach verifies. Gym sessions also write a GymCheckin so the gym streak works.
- Writes are throttled: live state is in `localStorage fc.train.<id>`; the store gets `session:<id>` on start, exercise done, snap/food, every 2 min if changed, and Finish (each put is one Site Data create).
- Art: exercise clay figures `app/src/assets/ex/ex-<id>.webp` (male) and `ex-f-<id>.webp` (female: lavender hijab, lime long-sleeve top, olive trousers), loaded lazily and excluded from the SW precache; icons `train-start`, `place-inside`, `place-gym`, `t-*` in `assets/fx`. Sources in `design-assets/exercises/`. `GymMode.tsx` and the photo-first gym check-in sheet were removed; `#/gym` redirects to `#/train`.

### Progress, body scans, snap review

- Daily body-photo reminder. Weight and waist are optional fields on a snap (useful when the photo does not clearly show weight).
- **Snap review** (`#/snaps`) plays daily snaps in sequence (including a Turbo/Play mode) so body changes are visible over time. Linked from Progress.
- Body scan entries (scale metrics: weight, body fat, muscle, visceral, waist, BMR, water) live under `scans`.

### Notifications

- Web push with VAPID. The public key is baked into `app/src/lib/push.ts` as `VAPID_PUBLIC`. The private key lives only in `~/.fitness-coach/vapid.json` on the box (regenerated 17 Nov 2026; `ensurePush()` re-subscribes devices made with the old key on next launch). Pushes are sent from the box by `coach.mjs tick` / `remind` / `push` / `tip`, because here.now has no server runtime. Delivery depends on the 15-minute routine actually running.
- **Engagement:** every push is logged to `nlog:<date>` and its url carries `&n=<id>`; opening it writes `nack:<date>:<device>`. "Acted" is derived from data (snap, session or meal after the push). `engagement` reports sent/opened/acted and the best hour.
- **Learned habits** (`coach:habits`, `learnHabits` / `habitPlan` in `logic.ts`): usual snap, training and meal times from the last 21 days (4+ samples). Reminders move towards them. Until a habit is learned, an unopened, undone reminder is re-sent at 13:00 and 21:00 (max 2 follow-ups/day).
- **Tips:** `tip "<text>"` adds a coach note and queues a push for the user's best hour.
- In-app, while the app is open, `checkLocalReminders` can fire the same reminders locally.
- Once a routine is learned, the workout nudge moves to that weekday's free-at-home window and only fires at home. Streak-at-risk pushes (gym on the third empty day, snap before midnight) go out at the evening free slot (default 20:00).
- Deep links: `#/today`, `#/today?train=1`, `#/food?add=1`, `#/progress?photo=1`, `#/train`, `#/train?s=<id>`, `#/streaks`, `#/snaps`.

### Settings, sign out, delete

- **Edit profile** opens an in-place sheet (`components/profile-edit.tsx`): name, sex, age, height, weight, goal, week pattern, work hours, gym days and time. Only changed fields are saved; it never re-runs onboarding (the old Edit button did). If body fields change and targets were automatic, they recompute; targets set by the user or coach stay (a toast says so). "Redo the full setup" is still there.
- **Adaptive timing** is logged: every reminder time shift (habit learned, coach override, profile edit) goes to `coach:adapt` with the reason. Review with `coach.mjs --user <u> adapt`; the coach changes times with `adapt-set` (always with a reason, stored in `coach:timing`).
- Settings (under More) includes profile photo, notifications, appearance (dark default, light toggle), Sync ID, **Sign out**, and **Delete account data**.
- Sign out is local: forget the IndexedDB replica, drop `fc.sid`, reload. It does not delete server data.
- Delete account data writes an `account:deleted` marker (every device that syncs signs out) and posts an RSA-OAEP encrypted deletion request (`o: fc-deletions`) that only the coach private key can read. The hourly job purges all `ops`/`blobs` records for that Sync ID, trashes the user's Google Drive folder, and removes the `DRIVE.json` entry. The public key is baked into `app/src/lib/account.ts` as `COACH_PUB`. The private key is `~/.fitness-coach/deletion-key.json`.

### Google Drive

Root folder **Fitness Coach**. Layout:

```
Fitness Coach / <SyncID> / Body Progress/<date>
                         / Food
                         / Body Scans
                         / Gym Check-ins
                         / Profile
```

Folder IDs are in `DRIVE.json` under `users[<SyncID>]`. The hourly job files every pending blob into the right folder (creating the user tree when needed via `drive-folders` / `drive-set`). Each user has their own folder; do not dump everyone's photos into a shared pile.

### Couples mode and family mode (Phase B)

Implemented in `app/src/lib/together.ts`, `app/src/lib/crypto.ts` (share/family codes and `deriveSpace`), `app/src/components/together.tsx`, `app/src/screens/Together.tsx`, and wired from Today / Settings (`#/together`). This work was in flight when the repo was first pushed — if something looks half-finished, check the latest commit before rewriting it.

- **Nothing here ever shares a Sync ID.** Each user has a one-way **partner code** `FC-XXXXX-XXXXX`, derived with SHA-256(`fc-share:` + canonical Sync ID). You can *type* a Sync ID in the link box; the app converts it to a partner code and never stores or transmits the Sync ID as the share identity.
- Shared data lives in separate encrypted spaces inside the same `ops` collection:
  - `card:<code>` — public card `{name, sex, avatar, coachName}`
  - `inbox:<code>` — link requests
  - `circle:<secret>` — the couple space (secret = both codes, ordered) or a family space (secret = `FAM-XXXX-XXXX-XXXX`)
- In a circle, each member writes one `share:<code>` record built only from fields their privacy toggles allow. Private data never leaves the device.
- **Couples mode is for a man and a woman only** (`coupleAllowed` in `logic.ts`). Same-gender requests are rejected with a message pointing to groups (Home → + → Add group). Each partner chooses what the other can see: streaks, gym, food, location, snaps, weight. Defaults for a couple: streaks, gym, food, location on; snaps and weight off.
- Couples Today is a head-to-head view: you on the left, partner on the right, targets and a streak competition, then whatever details privacy allows.
- **Family mode** supports several people. A family has a `FAM-…` code, shared as an invite link `#/f/<FAM-code>` with a QR. Today shows a podium + ranking (weekly points) with position badges on avatars. Each member can set a coach name for their own AI (e.g. "Captain Nour"). Family privacy defaults are tighter: streaks and gym on; food, location, snaps, weight off.
- Space keys use PBKDF2 (60k iterations, salt `fc-<label>-v1`) — weaker than the personal store (150k, `fc-salt-v1`) because these secrets are random codes, not a human-facing Sync ID used as the only credential, but still not something to log or paste into chats.

### Bottom navigation

**Do not change the bottom navigation bar.** Gasser has said this explicitly, more than once. The five tabs are Today, Food, Train, Progress, More. Icons, labels, glass pill, layout and motion stay as they are. Desktop uses a left side nav with the same five items; that may be refined, but the mobile bar may not.

---

## Architecture

```
Browser PWA  ──encrypted records──►  here.now Site Data (ops, blobs)
     ▲                                      │
     │  30s pull while open                 │ owner API (API key on the box)
     │                                      ▼
  IndexedDB replica              scripts/coach.mjs  ──►  Google Drive (per-user folders)
                                      │
                                      └── web-push (VAPID) ──►  the user's devices
```

### Hosting: here.now

The site is a static PWA on here.now (`blissful-sonnet-qjq8`). There is **no KV product and no server runtime**. The only server storage is **Site Data**, a validated record database declared in `app/public/.herenow/data.json`. Collections:

| Collection | Fields | Purpose |
|---|---|---|
| `ops` | `o` (owner hash, max 40), `e` (ciphertext, max 15200) | event-sourced key/value writes |
| `blobs` | same shape | encrypted image chunks (~10.8 KB plaintext each) |

Access: public read and insert, no update, owner-only delete. Rate limits in the manifest: 4000/hour/IP for ops, 20000/hour/IP for blobs. Platform limits: 16 KB per record, 25,000 records per collection, **1,000 writes per hour per site**. There is no query/filter API; lists return newest-first with a cursor.

### Encrypted KV layer

`app/src/lib/store.ts` + `app/src/lib/crypto.ts` implement an encrypted, event-sourced store on top of Site Data.

- **Owner hash** = first 16 bytes, hex, of SHA-256(`fc-owner:` + canonical Sync ID). Canonical form is uppercase, no dashes, no `FIT` prefix.
- **Encryption key** = PBKDF2 (SHA-256, 150,000 iterations, salt `fc-salt-v1`) of the canonical ID, used as AES-GCM-256. The server only ever sees `o` + ciphertext.
- Each `ops` write appends a record `{k, v, ts, d}`. The last write (server `createdAt`) wins. `v=null` deletes a key.
- Each device keeps a replica in IndexedDB (`idb-keyval`) and only pulls records newer than the last one it saw. Sync every 30 seconds while the tab is visible, and on focus / online.
- Run `coach.mjs compact` and `gc-blobs` weekly so the 25k-record cap and the 1,000 writes/hour cap stay healthy.

### Blob chunking

Images are resized in the browser (JPEG, about 1280 px on the long side for body photos, 1080 px for food, plus a 360 px thumbnail), then split into encrypted pieces of 10,800 bytes so the base64 ciphertext stays under the 15,200-character field cap. `putBytes` uploads chunks with four concurrent workers and retries.

### Service worker and PWA

- `app/public/manifest.webmanifest` — name "Fitness Coach", short name "Coach", standalone, portrait, black theme, shortcuts for Log food, Body check-in, Start workout.
- `app/public/sw.js` — caching and push display. `app/scripts-postbuild.mjs` injects a precache list and a build version after `vite build`. It does **not** walk dot-folders when building that list, but it does confirm `dist/.herenow/data.json` is present (Vite copies `public/`).
- Registered from `app/src/main.tsx`. Push notification clicks post an `open` message; the app sets `location.hash`.

### Stack

React 19, Vite, TypeScript, Tailwind CSS v4, framer-motion / motion, EvilCharts (Recharts wrappers under `app/src/components/evilcharts`), lucide-react for a few monochrome UI marks (not the branded 3D icons), idb-keyval, class-variance-authority / clsx / tailwind-merge. Lint: oxlint. Hash-based routing (`#/today`, `#/food`, …) so it works as a static site.

---

## How the AI coach works

Grok Bot routines on the box drive `node /workspace/fitness-coach/scripts/coach.mjs <cmd>`. The CLI talks to the here.now owner API with the key in `~/.herenow/config.json`. All CLI output is JSON. For Gasser, the Sync ID is in `~/.fitness-coach/config.json`, so `--sid` is optional; extra users go in its `users` array or DRIVE.json. Full command contract: `COACH_API.md`.

### Every 15 minutes: `tick` (replaces the hourly sync)

Schedule: `*/15 * * * *`. Several bots may run it; it is safe.

Delivery timing (be honest about it): the app checks shared spaces every ~30 s while open (every 4 s on an open chat page), so kisses, nudges, messages and the training ring arrive in seconds in-app. When the app is closed, a push goes out on the next `tick` (up to 15 min) and only if the recipient opened the app once since round 3 (registration) and allowed notifications. Coach replies come on the next tick that the routine handles (≤15 min); a faster reply needs a faster routine schedule.

1. `node scripts/coach.mjs tick` → one JSON line. `{"work":false}` = stop immediately (reminders were already sent mechanically). Users handled < 10 min ago are skipped (`~/.fitness-coach/tick.json` + shared `coach:lastRun`).
2. For each `users[].u`: `pending --user <u>` → Drive filing (`export-blob` → upload → `mark-drive`); `unverified --user <u>` → review photos:
   - meal: `verify <mealId> '{…numbers, coachNote}'`; photo doesn't match → `{"verified":false,"reason":…}`; not food at all (selfie) → `remove-photo <mealId> --reason …` (then delete the Drive copy it lists).
   - session: `verify session:<id>` (snap or believable justification), else reject with a reason.
   - snap: `verify snap:<date>`.
   - optional `tip --user <u> "<text>"` when there's something genuinely useful; `together --user <u>` for partner/family context; write in the user's `coachName` voice.
   - `chat` > 0: `chat --user <u>` → answer with `chat-reply --user <u> "<text>" --mood <m>` in the user's language (`lang`), in their coach's name/voice.
     When a message states a choice ("I'm not going to the gym today", "I ate koshari"), drop a reaction too: `--react like|dislike` on the reply, or `react --user <u> <msgId|last> like|dislike`.
   - `media` > 0: `chat-media --user <u>` → `export-chat-media` → upload to `target` → `mark-chat-media`.
   - `newUsers` in the tick output, or `pending`/`chat-media` giving `folderId: null`: `drive-folders --user <u>`, create the folders, `drive-set`.
3. `tick --mark <u>` for each user handled.
4. `pending-deletions` (read-only). Purge only when the owner confirms (see the current status section).

### Daily plan: `fitness-coach-daily-plan`

Schedule: `30 6 * * *` (flexible, `lateMinutes: 0`). Reads `summary` (location, patterns, streaks, unverified, reminders with learned habits, training sessions, together brief, engagement), optionally asks "my buddy" about the work day, chooses gym vs a 20-minute session, writes `plan <date> @plan.json`, may `profile-patch` targets, and leaves a `note`. Also `patterns --save`.

When writing plans or notes for Gasser, use **"insha Allah"** respectfully in coach copy (for example when talking about tomorrow's plan or a feature that is on the way). Do not force it into every sentence.

### Other useful commands

`keys`, `dump`, `get`, `put`, `del`, `summary`, `location-log`, `patterns`, `streaks`, `import-image`, `push`, `compact`, `gc-blobs`, `purge --yes`, `new-id`, `drive-folders`, `drive-set`, `together`, `exercises`, `exercise-add`, `exercise-del`, `sessions`, `session`, `remove-photo`, `tip`, `engagement`, `habits`, `adapt`, `adapt-set`, `pantry`, `pantry-use`, `pantry-set`, `pantry-del`, `templates`, `tick`. Any command takes `--user <8-char id>` instead of `--sid`. See `COACH_API.md`.

---

## Directory map

```
fitness-coach/
  AGENTS.md                 this file
  README.md                 short clone / dev / deploy intro
  COACH_API.md              storage keys, CLI contract, Drive layout, push, deploy
  DRIVE.json                Google Drive folder IDs (root + per Sync ID)
  app/                      the PWA
    public/
      .herenow/data.json    Site Data manifest (commit this; it is not a secret)
      manifest.webmanifest
      sw.js
      icons/                PWA and notification icons
    src/
      App.tsx               shell, hash routing, desktop side nav, mobile bottom nav
      main.tsx              React mount + service worker
      index.css             design tokens, dark/light, scroll rules
      screens/              Today, Food, Train, Progress, More, Onboarding,
                            Training (locked mode), SnapReview, Streaks, Together
      components/           UI kit, 3D icons (fx, icons), clay characters (char),
                            streaks, sheets, charts, together, badges, rings,
                            training (start sheet, exercise art, video sheet), coach-timer, …
      assets/ex/            exercise clay figures ex-<id>.webp / ex-f-<id>.webp
      lib/
        store.ts            encrypted KV + blob chunking
        crypto.ts           Sync ID, key derivation, share/family codes, spaces
        model.ts            types, keys (K), dates, adaptive targets
        logic.ts            streaks, verification, location, patterns, coupleAllowed, learned habits
        training.ts         exercises (38 core + catalog), templates, workouts, session types/keys, sessionV (pure, also used by coach.mjs)
        live.ts             morning home event, pattern refresh, live streak helpers
        planner.ts          in-app plan templates until the coach writes a plan (uses the pantry at home)
        pantry.ts           pantry seeds, units, recipes, canMake/useItems (shared with coach.mjs)
        catalog.ts          220-exercise library; videos-auto.ts auto-picked YouTube ids
        workouts.ts         named workouts (ex:templates), share links and import
        together.ts         couples / family sync and privacy
        account.ts          sign out, delete-account request
        push.ts             VAPID public key, subscribe, local reminders
        app.ts, hooks.ts, sheets.ts, utils.ts
    scripts-postbuild.mjs   inject SW precache after vite build
    vite.config.ts          base: './'  (required for here.now path hosting)
  scripts/
    coach.mjs               coach CLI (needs ~/.herenow and ~/.fitness-coach)
    deploy.mjs              deploy a folder *including* dot-folders such as .herenow
    shots.py                visual screenshots (demo ID; avoid welcome mode on real data)
    verify_phase_a.py       Playwright checks for Phase A (demo ID only)
    verify_phase_b.py       Playwright checks for couples/family (demo + throwaway IDs)
    verify_library.py       exercise library + custom exercises
    verify_round2.py        videos, calendar, pantry, profile edit, named workouts + share/import
    check_videos.mjs        oEmbed check of every stored YouTube id
    package.json            web-push dependency for the CLI
  screenshots/              phone-sized captures from builds and Playwright
  design-assets/            original One UI-style icons and clay characters
                            (jpg sources + cutouts/ transparent versions + characters/)
                            The app uses resized webp copies under app/src/assets/
```

On the original build machine the icon sources also live at `/workspace/fitness-icons`. In this repo they are `design-assets/`.

Box-local, **never committed**:

```
~/.herenow/config.json           { apiKey } — here.now owner API
~/.herenow/credentials           here.now login material
~/.fitness-coach/config.json     { sid, slug } — default Sync ID and site
~/.fitness-coach/vapid.json      Web Push VAPID key pair + subject
~/.fitness-coach/deletion-key.json
```

The here.now CLI, if installed, is typically `~/.local/bin/herenow` with config in `~/.herenow`. Do not use the stock CLI to publish this site.

---

## Local development, build and deploy

```bash
cd app
npm install
npm run dev          # Vite dev server
npm run typecheck
npm run lint
npm run build        # vite build && node scripts-postbuild.mjs
npm run preview
```

`vite.config.ts` sets `base: './'` so asset URLs work on here.now. Keep that.

**Deploy must use `scripts/deploy.mjs`, not the stock `herenow` command.** The stock CLI skips dot-folders, so it would publish the site **without** `app/public/.herenow/data.json`. Without that manifest, Site Data (and therefore the entire encrypted store) does not exist on the site.

```bash
cd app && npm run build && cd ..
node scripts/deploy.mjs app/dist blissful-sonnet-qjq8
```

`deploy.mjs` reads the API key from `~/.herenow/config.json`, walks every file including `.herenow/`, uploads via the here.now REST API, and finalizes the version. It needs network and the key; it will not work on a machine that has not been set up.

After a successful deploy, hard-refresh the live app (and, on a phone, close and reopen the installed PWA) so the new service worker is picked up.

---

## Environment and secrets on a new machine

Clone this private repo, then set up the box-local files **out of band**. Do not commit them, do not paste private keys into chat, and do not put them in Cursor cloud logs.

1. **here.now auth.** Install the here.now CLI if you need it, and sign in so `~/.herenow/config.json` contains `apiKey` and `~/.herenow/credentials` is present. The same API key is what `coach.mjs` and `deploy.mjs` read. Without it you can still develop the UI against a local Vite server, but you cannot deploy or run the coach CLI.
2. **VAPID.** To send push notifications, `~/.fitness-coach/vapid.json` must hold the key pair that matches `VAPID_PUBLIC` in `app/src/lib/push.ts`. If you generate a new pair, you must update the public key in the app and redeploy, and existing device subscriptions will need to be recreated.
3. **Deletion key.** `~/.fitness-coach/deletion-key.json` must be the RSA-OAEP key pair whose public JWK is `COACH_PUB` in `app/src/lib/account.ts`. If you rotate it, update the baked-in public key and redeploy, or in-flight deletion requests become unreadable.
4. **Coach defaults.** `~/.fitness-coach/config.json` should look like `{ "sid": "FIT-…", "slug": "blissful-sonnet-qjq8" }` so the CLI targets the right account by default.
5. **Coach CLI extras.** `cd scripts && npm install` (brings in `web-push`). Google Drive filing needs whatever Drive connector or credentials the bot already uses on the original box; `DRIVE.json` has folder IDs but is not a credential.
6. **App install.** `cd app && npm install`.

Values are intentionally not written here. Copy them from the original box through a private channel, or regenerate and update the baked-in public material as above.

---

## Design system

Follow these as product rules, not suggestions.

- **Dark is the default.** Light mode is a toggle (desktop side nav, and Settings). Tokens live in `app/src/index.css`. Dark background is `#000000`; cards are `#111113` / `#1a1a1d`. Accent rings: move/fuel/train (`#ff2d55`, `#a3ff12`, `#19e3ff` in dark; slightly different in light), plus gold and violet.
- **Typography:** system / SF Pro / Inter stack. Tabular numerals for timers and calorie counts (`.num`).
- **No sideways page scroll.** `overflow-x` is clipped on `body`, but `html`/`body` must remain able to scroll vertically. A previous rule that set both to `overflow-x: hidden` and constrained height made phones unable to scroll; do not bring that back. Main column padding must clear the bottom nav: `pb-[calc(8rem+env(safe-area-inset-bottom))]`.
- **Bottom nav is frozen.** See above. Do not restyle, rename, reorder, or hide it.
- **No fixed top bar** on the app chrome. Today carries its own greeting.
- **Icons** are Samsung One UI-like, soft 3D, with depth, on a **transparent** background — never a grey tile that makes them look like a generated image. Sources are in `design-assets/` (jpgs) and `design-assets/cutouts/` (transparent). The app uses webp cutouts via `app/src/components/fx.tsx` and `icons.tsx`. If you add an icon, cut out the background and export 96 and 192 webp under `app/src/assets/fx/`.
- **Characters** are 3D clay / cake-figurine people: round heads, dark dot eyes, not photorealistic humans. Every "me" pose has a **male and female** variant (`wave`, `lift`, `office-pushup`, `food-photo`, `progress-scale`, `celebrate`, `home-sofa`, `desk`, `out-walk`). Shared poses (`couple`, `family`) are single assets. `Char` in `app/src/components/char.tsx` picks the set from the profile sex. Location on Today should show the matching character (sofa at home, desk at the office, walking when out).
- Charts should feel Apple Fitness-like (EvilCharts / Recharts). Prefer rings, simple area/bar, and calm motion (framer-motion). Respect `useReducedMotion`.
- Mobile-first, comfortable hit targets, no dense admin-tool layouts.

---

## Coding conventions

- TypeScript, function components, hash routing. Keep domain rules in `lib/logic.ts` and `lib/model.ts` so the CLI can stay in sync — `coach.mjs` mirrors those rules in JavaScript; if you change streak or verification behaviour, change both and update `COACH_API.md`.
- Keys and collection field names are short on purpose (`o`, `e`, `k`, `v`) because of the 16 KB record cap. Do not rename stored keys without a migration.
- Photo-first: do not add required text fields to upload flows. Optional is fine.
- Do not log Sync IDs, partner codes, ciphertext, or API keys. Do not print `~/.herenow` or `~/.fitness-coach` file contents.
- Do not invent a login system, a backend server, or a different host "just for now". The Sync ID *is* the account.
- Do not use the stock `herenow` publish path.
- Keep training mode writes throttled (localStorage first); every `store.put` is a Site Data create.
- Prefer editing the existing screens over adding new top-level tabs. New surfaces belong under More, or as a hash route that still highlights an existing tab (as `#/streaks` → Today, `#/snaps` → Progress, `#/together` → More, `#/pantry` and `#/budget` → Food). Partner / family / groups are managed from the Home wheel and its + button, not from More.
- Comments in the source are in straightforward British/international English, same as the UI (`colour` tokens aside — CSS uses the existing token names). UI copy should sound like a calm coach, not a gym-bro or a medical form.

---

## Testing

Playwright scripts live in `scripts/`. They drive the **live** site at phone size (390×844, `Africa/Cairo`, Android Chrome UA) and write into `screenshots/`.

| Script | Role |
|---|---|
| `scripts/verify_phase_a.py` | Phase A: no top bar, live location copy, streaks, photo-first food, snap review, Start training (old gym-photo flow; superseded by `verify_training.py`), settings delete confirm, male/female onboarding. |
| `scripts/verify_training.py` | Homepage actions, coach pill, place picker, workout grid, locked training mode, eye/video, sets, rest timer, finish, records and session detail (demo/throwaway IDs). |
| `scripts/verify_phase_b.py` | Couples/family: same-gender reject, request banner, head-to-head, privacy toggles, family code, member wheel, coach names. |
| `scripts/verify_library.py` | Library browse/filter/search, custom exercise, add/remove mid-session (demo). |
| `scripts/verify_round2.py` | YouTube embed (no Error 153), detailed calendar day, pantry (seed, stepper, own item, CLI read-back), profile edit without onboarding, Build your own → name → share → import on a second throwaway ID and on a fresh device through onboarding. Purge the fresh account afterwards (`coach.mjs --sid "$(cat /tmp/fresh-sid)" purge --yes`). |
| `scripts/shots.py` | General screenshots. `welcome` mode has historically read the real `~/.fitness-coach/config.json` Sync ID — **do not use that mode against Gasser's account.** |
| `scripts/verify_scroll.py` | Earlier scroll / bottom-nav clearance checks. |

**Never test against Gasser's real Sync ID (`FIT-BSES-SNT6-4HG7`) or his real photos, meals, or Drive folder.** Use the demo ID `FIT-ED3F-FFD9-CD6S` and throwaway IDs from `coach.mjs new-id`. The verify scripts read IDs from `/tmp/demo-sid`, `/tmp/mariam-sid`, `/tmp/omar-sid` — write those files yourself, do not hard-code new personal IDs into the repo.

Chrome is launched with `--no-sandbox` at `/usr/bin/google-chrome` on the original box. Install Playwright's browsers if you are on a new machine.

Visual regression is manual: compare new files in `screenshots/` with the ones already checked in.

---

## Known limitations and untested items

- **Push on a real iPhone / Android is not fully verified.** Enabling the permission in a desktop or Playwright session is not the same as an installed PWA. iPhone requires Add to Home Screen and iOS 16.4+.
- Training mode has no plate maths or per-exercise history ("last time: 40 kg × 8") yet. Some clay illustrations are approximate (male pull-up holds the bar, wall-sit has no wall, female burpee looks like a jump).
- `tick` change detection compares the latest writer per key; if the coach writes a key after the user, that user change is assumed handled.
- **Meal suggestions** fall back to in-app templates until the daily plan job writes a real plan.
- **Pattern learning** needs 7 days of location events before reminders become smart. Until then, fixed reminder times are used.
- **here.now write cap** (1,000 creates/hour/site) is shared by every user of the site. Heavy image uploads (many blob chunks) plus couples/family space writes can approach it. Compact regularly; do not add chatty sync.
- **Site Data is append-only from the client.** There is no update. Deleting records on the server requires the owner API key (coach CLI).
- **Couples/family** was actively being finished when this repo was first created. Some Phase B screenshots (for example later family-wheel and privacy frames) may have landed after the first commit. Pull before continuing that work, and expect a follow-up commit.
- Female character hijab was a judgement call, not an explicit request.
- Fasting and prayer preferences have not been collected yet; do not assume them in plans.
- `shots.py` welcome mode can touch the real account — treat it as unsafe.
- The encrypted store has no official multi-device conflict UI: last server write wins.
- YouTube playback and the Web Share sheet are verified in Playwright only, not yet on a real installed Android PWA. Pantry photo upload has not been driven by Playwright. 12 of the 18 pantry seeds use emoji tiles (image generation was unavailable).

---

## Roadmap

1. **Training mode polish** — last-time weights per exercise, plate maths, custom workouts, better art for the weak illustrations.
2. **Couples and family on real phones** — unlink / relink, more than two devices.
3. **Real-phone push verification** once Gasser enables notifications on an installed PWA.
4. **Richer learned-routine behaviour** after a week or two of location data (smarter gym nudges, quieter office hours).
5. **Coach quality** — better meal estimates, consistent Drive filing, gentle rebalancing after overshoots, staying within 6,000 EGP.
6. Further product ideas Gasser still wants to walk through after these foundations feel right.

---

## Tone and writing rules

- Speak to Gasser in a calm, direct voice. No hustle culture, no shame about a pizza night, no medical claims.
- Use **"insha Allah"** respectfully in coach-facing copy when talking about plans or things that are coming, not as decoration and not in sarcastic contexts.
- British-leaning English is fine (`colour` in prose, existing American CSS token names stay).
- Never send mail to Bahri or to Gasser's clients from this project. Never put client material in this repo.
- In group chat with "my buddy", stay in your lane (fitness, food, training, recovery); let that agent handle work schedule details, then use what it tells you.

---

## If you are an agent picking this up

1. Read this file and `COACH_API.md`.
2. Do not commit `~/.herenow/*` or `~/.fitness-coach/*`. Grep for keys before you commit (API keys, PEM material, `vapid`, `gho_`, `ghp_`).
3. Do not rewrite the bottom nav, the encryption scheme, or the Sync ID model.
4. Do not test on the real Sync ID.
5. Deploy only with `scripts/deploy.mjs`.
6. If you change storage keys, streak rules, or CLI commands, update `COACH_API.md` in the same change.
7. When in doubt about product behaviour, look at the live app and at `screenshots/` rather than inventing a new pattern.

## Phase B status / what's left (couples & family mode) — 17 Nov 2026

**Shipped and live** (deployed with `node scripts/deploy.mjs app/dist blissful-sonnet-qjq8`):
- `app/src/lib/together.ts`: partner code `FC-XXXXX-XXXXX` (a one-way hash of the Sync ID, so the Sync ID is never shared). It also covers the encrypted shared spaces `card:<code>`, `inbox:<code>` and `circle:<secret>` in the `ops` collection, privacy-filtered `share:<code>` snapshots, the sync tick (every 30 s and when the page becomes visible), and link, accept, decline, unlink, family create, join and leave.
- `app/src/components/together.tsx` and `screens/Together.tsx` (More → Couples & family):
  - CoupleBoard (me on the left, VS badge, partner on the right, crown for the weekly leader).
  - Head-to-head tug-of-war bars, week strips and RequestBanner.
  - FamilyWheel, MemberCard, privacy toggles, and the "Name your AI coach" setting.
- Today switches to the couple layout when a couple is active. It shows the family wheel when a family has more than one member.
- The coach name shows on the Today coach note and in Coach notes.
- Couples must be one man and one woman, and both profiles need `sex` set. Same-gender pairs get a polite message.
- Deleting an account calls `leaveAll()` first.
- New art: fx `vs`, `lock`, `link`, `rope`; characters `couple` and `family`.
- `lib/logic.ts` has `weekScore` (3 points per verified gym day, plus 1 per verified snap day, plus 1 per food day at or under 105% of target, counting Saturday to today), `calString` and `coupleAllowed`.
- Fixed bug: a 12-character FC code was being parsed as a bare Sync ID. The prefix now decides.

**Verified on the live site using only demo and throwaway IDs** (`scripts/verify_phase_b.py`, screenshots `screenshots/b-*.png`):
- The same-gender rejection works.
- A link request is sent and accepted.
- The couples Today screen and head-to-head show from both sides.
- Privacy toggles work: turning food off shows "Food private" to the partner, and turning snaps and weight on shows them.

**Done 17 Nov 2026 (second pass):**
- Family flow verified end to end with demo + throwaway IDs (`verify_phase_b.py family`): create, join, wheel, member cards, coach names. Screens `b-family-*.png`.
- `coach.mjs together`, a `together` block in `summary`, and `pending-deletions --purge` / `purge --yes` also delete the card, inbox, `share:` records and sent requests. COACH_API.md has a Together section with the semi-private code note.
- The Together screen asks for Male / Female inline when `sex` is missing. "Coach Coach Salma" double prefix fixed (`coachLabel`).

**Still open:**
1. Gasser's real profile has no `sex` yet; he sets it in More → Couples & family (or Settings → Edit) before linking. Nobody touched his account during testing.
2. Couples Today not checked on a real phone, with more than two devices, or after unlink + relink.
3. Real push delivery after the VAPID rotation is unverified (Playwright Chrome refuses push registration); signing with the new keys was checked offline.

## Round 3 status (18 Nov 2026)

Shipped:
* **HD partner photos**: 512 px avatar published as encrypted blob chunks (`card.avatarHd` / `share.avatarHd`), fallback thumbnail 96 px. Own photo is still `profile.avatar` (blob, kind profile) filed to Drive `Profile/`.
* **Person drawer** (tap a partner/family avatar on Today, a member card, or the partner row in Together): stats, training/location chips, **Chat**, **Send a kiss** (couple only, heart burst on their screen), **Nudge to snap**.
* **Chat** (`#/dm?c=<code>`): text, photos, videos (compressed), voice notes (tap to record or hold and release), Seen/Sent, kiss/nudge rows. Full-screen without the bottom nav, header = back · avatar+name pill · menu panel (Media & files, Memories, Profile, kiss, nudge). Composer follows the visual viewport (`interactive-widget=resizes-content`).
* **Memories** (`#/memories?s=dm:<code>|fam`): dated photos and stories per pair or per family, month timeline and "On this day".
* **Live training ring** with a timer on the partner's avatar (Today couple board, family wheel, drawer).
* **Talk to coach** (`#/talk`, More, Home quick action): chat with the mascot (7 moods, `app/src/assets/coach/`), "Available within N min" from the coach timer, "will respond within N minutes" after sending, badge with the mascot and count on the user's avatar (also in couple/family mode). Coach name and target weight in onboarding and Edit profile.
* **Today's workout** opens the planned workout (e.g. Leg day / Pull day) with Start + Swap. Swap rules: home = gym + home workouts; office = home/indoor only; out = "best when you get home" notice, training still usable. Gym place locked away from home.
* **tick**: registrations (`fc-hello`), chat work, media filing work, partner/family pushes; fixed: coach's own `profile-patch` was reported as a user profile change.

Not verified on a real phone: push delivery for kiss/nudge/messages, keyboard behaviour on iOS Safari, video re-encode on iOS (MediaRecorder + canvas), voice notes in iOS Safari (MP4/AAC). The coach cannot listen to voice notes or watch videos, so coach chat is text + photos only.

New files: `app/src/lib/{peers,coachchat,media,today-workout}.ts`, `app/src/components/{chat,person-sheet,peer-avatar,peer-live,mascot}.tsx`, `app/src/screens/{Chat,Talk,Memories}.tsx`, mascot art in `app/src/assets/coach/` (sources + `cut.py` in `design-assets/coach/`), tests `scripts/verify_round3.py` (throwaway couple Omar + Mariam).

## Round 4 status (18 Nov 2026)

* **Person drawer redesign** (`components/person-sheet.tsx`): flat solid surfaces, no gradients (checked in tests): avatar with live ring, location/training chips, Chat / Kiss / Nudge, three streak tiles (gym, snap, food weeks; best; done-today tick), this week's points as a segmented bar, a 5-week Monday-first training calendar from the shared `gym.cal`, and the last 4 messages.
* **Haptics + sounds** (`lib/feedback.ts`): `navigator.vibrate` patterns (tap on every button, send, receive, kiss, nudge, success, like/dislike, error) and synthesised sounds with **ZzFX** (MIT, ~1 KB gzip, lazy-loaded, no audio files). Settings → Sounds & haptics has separate toggles (`localStorage fc.sound / fc.haptics`, per device). iPhone Safari has no vibration API, so haptics silently do nothing there.
* **Coach notes live in the chat**: the Coach notes page is gone (`#/coach` → `#/talk`); notes appear as "Note" bubbles and in a Notes sheet grouped by day (chat menu).
* **Coach name drawer** (`components/coach-name.tsx`): money-app style: big centred name with a blinking caret, hidden input; opened from the chat header pill, the chat menu and Edit profile; the same display is used in onboarding.
* **Coach reactions**: `react` / `chat-reply --react` → 👍/👎 badge on the user's bubble, push, Notifications entry.
* **Nav**: compact bar on the left plus a separate round coach button on the right showing only the current mood mascot (small dot when unread); opens the chat. Bottom nav hidden on chat pages as before.
* **Own avatar** opens Settings. The badge on it = unread notifications (mascot shown inside when the coach wrote); tapping the badge opens **Notifications** (`#/notifications`, `lib/notifs.ts`, `screens/Notifications.tsx`): coach messages/notes/reactions, partner & family messages, photos, voice notes, kisses, nudges, memories, with tabs, unread dots, mark-all-read.
* Tests: `scripts/verify_round4.py` (throwaway couple Omar + Mariam).

## Round 5 status (18 Nov 2026) — groups, Home wheel, family-join fix

* **Family-join bug (root cause):** the Together page said "Give this [partner code] to your partner or family", so people shared their partner code `FC-XXXXX-XXXXX`. A partner code is `FC` + 10 characters = 12 characters, which also passed `validFamilyCode` (the `FAM` prefix was optional). Join then looked up a family `FAM-FC…` that does not exist and said "No family found". Nothing was saved, and two men pasting it into Link partner were refused too. Real data showed Boody's family intact (meta + his share) and the invitee's profile never recorded a join. **Fix:** `findCode()` in `crypto.ts` (accepts invite links, whole chat messages, `FAM-`/`GRP-` codes; rejects anything that could be a partner code or Sync ID), specific hints (`notFamilyHint`, `notGroupHint`, partner field detects FAM/GRP), invite links + QR instead of copying raw codes, try/catch on every join (no more silent stuck buttons), and a fresh re-read of the space if the meta isn't cached yet. Existing families and partner links are unchanged (same spaces, same keys, no migration needed).
* **Dominance bars** replace the tug-of-war (`Dominance` in `components/together.tsx`): each side's width = its share of the total; the leader is full colour with a crown, the trailing side fades (min 14% so its number stays readable).
* **Rankings** (`Leaderboard` in `components/groups.tsx`): podium 2-1-3 with crown, gold/silver/bronze `RankBadge` on avatars, list for 4th+. Family board on Home (`FamilyBoard`), group board (`GroupBoard`), and my position badge on wheel items.
* **Groups** (`lib/groups.ts`): encrypted space `group:<GRP-XXXX-XXXX-XXXX>` with `meta {name, desc, tier C|B|A|S, icon, by, createdAt}`, `image` (≤10 KB square JPEG data URL), `role:<canon code> {admin, plays, kicked}`, `share:<code>` (privacy mode `group`: streaks + gym by default, toggles on the Together page). Unlimited members. Creator picks **Competitor** (admin + on the leaderboard) or **Admin only**. Admins can make/remove admins, remove members (kicked member's app drops the group on its next tick), change their own role, edit name / picture / description / tier. Admin rights are client-honoured (no server), like everything else here. Profile: `groups: [{code, name, joined, owner?}]`, `quick: true` for invite-link sign-ups.
* **Tiers:** C/B/A are bronze/silver/gold shield emblems (no letters); S is an iridescent shield with an S. Art in `app/src/assets/groups/` (`tier-*`, 8 group avatars `g-{girls,boys,geeks,nerds,squad,gamers,runners,lifters}`), sources in `design-assets/groups/`.
* **Invites:** `#/g/<GRP-code>` and `#/f/<FAM-code>` (`screens/Invite.tsx`). QR is rendered on the device with `qrcode-generator` (MIT). If the person isn't set up, a 3-field quick setup runs (name, sex, optional athletic background) and creates the Sync ID; then they join. Set-up users get a one-tap confirm sheet.
* **Home wheel** (`components/wheel.tsx`, `lib/ctx.ts`): semicircle dial with partner (couple art), family (family art) and groups (picture or icon). Drag or tap to bring an item to the top; the top item is in colour and named ("Omar & Mariam", family name, group name + tier); others are greyscale. Persisted in `localStorage fc.ctx`. Tap the top item again → options sheet (group admin panel / family / partner). The **+** button: Add group, Join group, Join/Create family or Invite to family, Add partner or Remove partner, Leave family. No context yet → a "Train together" card.
* **Onboarding** ends with a "Train together" step (join a group / partner code / join a family, or skip). Onboarding saves keep links made during setup.
* **More cleanup:** removed Couples & family, Pantry, Budget and Talk to coach tiles. Food page has the Pantry button and a Food budget card (opens `#/budget`, back → Food). `#/together` (privacy) is still reachable from Settings and the wheel option sheets.
* **coach.mjs:** `together` now returns `groups[] {name, desc, tier, creator, admin, competing, removed, myRank, size, leaderboard[{rank, name, weekScore, gymDays, trainingNow}], members[]}`; `summary.together.groups` has the brief; purge also deletes the user's `share:`/`role:` records in groups. New `history <key> [fields]` (read-only debugging of a key's record history).
* Tests: `scripts/verify_round5.py` (fresh `new-id` accounts + Omar/Mariam/Demo): family join via link, partner-code hint, existing family podium, dominance, group create + QR/link join (set-up user and brand-new user), wheel persistence + drag, admin actions, More cleanup, onboarding step. Screens `screenshots/r5-*.png`.

## Round 7 status (19 Nov 2026) — XP + Points, points systems, member drawer, rankings

* **Two currencies only.** **XP** is personal (levels, never compared) and scales with the user's own goals (`xpRates` in `lib/game.ts`). **Points** are per space (partner, family, group) and drive every leaderboard (`lib/points.ts`, `lib/boards.ts`). The old `weekScore` is gone from the UI; old shares still read via `streaks.week.score`.
* **Branding from one place:** `app/src/config/branding.ts` (names, colours, glow) + `app/src/assets/brand/{xp,points}.svg`. Draw them with `components/currency.tsx` (`XpIcon`, `PointsIcon`, `Xp`, `Pts`). Change the SVG or config and every screen follows.
* **Points system drawer** (`components/points-system.tsx`): one charge wheel per item (drag, scroll or −/+; glows as it fills; tap the icon for the description; 0 turns it off). Shown when creating a group, family or partner link (`PointsPreview`) and from **Points system** in each space's tools. Couple: either partner; family: any member; group: admins only (members get a view-only drawer). Enforced in `firestore.rules`.
* **Space tools** (`components/space-tools.tsx`): Rankings / Points system / What I share, on Today boards, the group/family/partner sheets and Head-to-head.
* **Member drawer** (`components/person-sheet.tsx`): Chat + general Nudge (👋, no longer "nudge to snap"), Points in the space it was opened from (week, month, place) and a by-day log of how they were earned; food/snap pictures show only when that member shares them in that space, otherwise a "hidden" tile (points still show).
* **Per-space privacy** (`components/sharing.tsx` → `SharingDrawer`): each toggle follows the default for that kind of space or is set just here (`profile.privacy.spaces`). New toggle **Food photos** (off by default). `#/together` edits the defaults.
* **Ranking drawer** (`RankingDrawer`): ranked bars with profile pictures, week/month.
* **Progress:** XP card + Level card on top (XP icon, title, ring, XP to next level, breakdown by source, the user's own rates). Quests show XP with the icon; "With your people" uses Points and opens the ranking drawer.
* **Fixes:** a second `store.put` of the same key while the first was in flight was dropped (two quick privacy toggles lost one); forced ticks now republish group shares immediately.
* **Tests:** `scripts/game.test.mjs` (XP scaling, points ledger), `scripts/rules.test.mjs` (points permissions, per-space picture privacy), `scripts/verify_round7.mjs` (Playwright against the local emulator stack: `vite --mode emulator`, `scripts/dev-api.mjs`, auth+firestore emulators). Screens `screenshots/r7-*.png`.


## Round 8 status (19 Nov 2026) — cleanup, Today rings drawer, chat controls

* **Points system for everyone:** `components/points-link.tsx` (`PointsLink`) opens the points drawer from the ranking drawer and the member drawer. People who can't edit get it read-only. `savePoints` moved there; `space-tools.tsx` re-exports it.
* **Location status is opt-in:** `profile.locationOn` (default off, also for existing users; `locationOn(p)` in `lib/model.ts`, `locOn()` in `lib/live.ts`). Settings → "Location status". When it's off there's no LocationCard, location badges, morning prompt or privacy row, and shares carry no `location`. The rules reject `location` unless `locationOn == true`.
* **Today:** a mini 3-ring (`components/fuel.tsx` → `MiniRings`) sits next to the avatar (`ContextWheel` `beside` prop). It opens `RingsDrawer`, which has the big rings, notes, this week's fuel budget, and two buttons: Add food log and Food page. The rings card, week budget and Talk to coach are gone from the end of Today. The quick tiles sit right under Start training / Snap: Log food, Records (→ `#/calendar`), Progress (level ring), Streaks. Alone users (no partner, family or group) get `AloneToday`: XP, today's targets and weekly quests.
* **Wheel road fix:** `components/wheel.tsx` pads the SVG (`PAD = 26`) so the thick arc isn't clipped at the top. The bar behind it stays transparent.
* **Food:** `WeekFuelPager` uses the fill-container bars. Swipe or use the arrows to move between weeks, from the start date up to this week, each with its own week fuel target. Tapping a day selects it (`#/food?d=YYYY-MM-DD` works too).
* **Progress:** "With your people" is removed (Progress is only about you). The header has Snap and Scan. Weekly quests are icon rings with a count (`components/me-game.tsx` → `Quests`); tap one for its description (`Quest.desc` in `lib/game.ts`).
* **Chat (`screens/Chat.tsx`, `lib/peers.ts`):**
  * **Mute** is personal: `profile.mutedThreads` (thread doc ids). `/api/notify` skips muted recipients; in-app notifications and toasts skip them too.
  * **Disappearing messages** are shared on the thread doc: `disappear {sec, by, name, at}`, with options Off / 1h / 12h / 1d / 1w and a system `kind:'event'` line. New messages get `exp`. Expired messages are hidden on the client right away, the sender's device sweeps them, and the 15-minute cron (`purgeExpired` in `api/_lib/chat.ts`) deletes them and their S3 media. There's no placeholder. Memories are separate docs and are never touched.
  * **Delete** for your own message, photo or voice note uses `POST /api/chat {op:'delete', threadId, msgId}`. It deletes the S3 media and overwrites the doc with a `deletedAt` placeholder. The other person sees "Deleted (HH:MM)".
  * **Reactions** are long-press → emoji bar, stored in `threads/{id}/reactions/{msgId}__{code}` (one per person).
  * **Reply:** swipe a bubble right, or use Reply in the long-press sheet. It stores `reply {id, from, name, kind, text?, media?}`, and tapping the quote jumps to the original.
  * Overlay backdrops use `pointerEvents: 'none'` on exit, so a closing menu can't swallow the next long-press.
* **Kiss icon:** `BRAND.kiss` in `config/branding.ts` + `assets/brand/kiss.svg`, drawn with `KissIcon` (`components/currency.tsx`). It's used in the chat menu and bubble, the kiss overlay, the member drawer and notifications.
* **Tests:**
  * `scripts/rules.test.mjs` (message placeholder or delete by the sender only, reactions owner-only, location off by default); run it with `RULES_PORT=<port>`.
  * `scripts/verify_round8.mjs` (15 Playwright checks at 390×844 against the emulator stack). Note: background Playwright pages don't run animation frames, so call `page.bringToFront()` before driving a page.
  * Screens are in `screenshots/r8-*.png`.

## Round 9 status (19 Nov 2026) — device photo pickers

* **`components/photo-pick.tsx`:** `usePhotoInputs({ multiple, onFiles })` gives two hidden inputs. The camera one is `accept="image/*" capture="environment"`, which opens the camera directly. The gallery one is `accept="image/*"` with no capture, which opens the phone's photo picker; `multiple` is optional. `usePhotoSource(onFile, title)` adds a "Take photo / Gallery" drawer for single pictures. Don't use one input with `multiple` and no camera option: Android then opens the Files / Drive browser.
* **Memories (`screens/Memories.tsx`):**
  * The form has Take photo + Gallery buttons, and the gallery lets you pick several at once (up to 10). Previews can be removed before saving; each one shows its own upload ring and there's an overall progress bar.
  * Photos are resized by `prepImage` and uploaded to the space's S3 media through the existing `uploadMedia` flow (no new function).
  * Each memory shows a WhatsApp-style grid: 1, 2, 3 = tall + 2, or 4+ = 2×2 with "+N". Tapping opens the viewer, which swipes through all of them.
  * The memory shape (`photos: Media[]`) didn't change, so the rules didn't either.
* **Group / family pictures:** `ImagePick`, the family create form and `FamilyPic` use `usePhotoSource`. They're still stored as the small square JPEG data URL (`groupImage`, ≤10 KB) on the space doc.
* **Tests:** `scripts/verify_round9.mjs` (5 checks). Screens are in `screenshots/r9-*.png`.

## Round 10 status (19 Nov 2026) — typing, chat presence, deep links, live coach updates

- **Typing indicator**: `noteTyping/stopTyping/useTyping` in `lib/peers.ts` write `threads/{id}/presence/{myCanonCode}` (throttled to one write per 3 s, stops after 4 s idle or on send). Chat header shows "typing…" plus a `TypingBubble`; the person sheet's Chat button shows it too (there is no chat list). Presence writes per chat are serialised and always send the latest state (a slow first write that creates the thread used to land after "typing" and undo it).
- **No notifications from the chat you're in**: `useChatPresence` keeps `viewing` true (20 s heartbeat, false on leave/hide). `/api/notify` skips the push when the recipient's presence is viewing and < 50 s old. The service worker also drops a push for the chat that is on screen: the page posts `{type:'screen', url}` on every hash change (Client.url does not follow hash routes). In-app banners are not shown for the open chat.
- **Deep links**: push urls and in-app banners for messages/kisses/nudges open `#/dm?c={code}`. notificationclick reuses a visible window (posts `open`), else opens one.
- **Live coach updates**: the store already listens in realtime. Fixed: a pending key no longer ignores server values once its write is out of the outbox; a refused write (permission-denied / invalid-argument / failed-precondition) rolls back and no longer blocks the outbox; after > 30 s hidden the Firestore stream restarts on return. Verified: `/api/coach/verify` lands in the open app and on the partner card without reload.
- **Today meals hidden**: the static planned-meals block moved to `components/planned-meals.tsx` (not rendered). Meals and the store are still pending.
- Repo: PR #6 accidentally committed a `node_modules` symlink pointing at itself; it is removed and `.gitignore` now ignores `node_modules` (file or dir).
- Test: `scripts/verify_round10.mjs` (two throwaway users on the emulator). Real-phone push untested.

## Round 11 status (20 Nov 2026) — points periods, wheel drag, photo zoom

- **Points period per space.** The points config (`points` on the couple, family or group document) now has `period: week | month | half | year` and an optional `anchor` (`YYYY-MM-DD`). With no anchor the window is the calendar one: Saturday–Friday, the calendar month, Jan–Jun / Jul–Dec, or the calendar year. **Reset now** (confirmed in the drawer) sets `anchor` to today and the same length repeats from that day, rolling forward on its own when the window ends. The running total (`points.total`, with `ps` / `pe`) counts only the current window. The shared log still includes earlier days, marked “Before this period” in the member drawer. Week and month totals stay on the share for older readers. Boards, rankings, the couple card, family and group cards, and the member drawer all show the period and how many days are left. The same editors as before can change it (either partner, any family member, group admins); `firestore.rules` `pointsShape()` also rejects a period or anchor that isn’t one of those values. `app/api/_lib/shares.ts`, the coach `together` brief and `ranks.ts` score the current window.
- **Wheel drag.** The arc and knob take a pointer (touch and mouse), snap to a whole point, and tick the same tap haptic as the rest of the app. − and + stay. The centre icon still opens the explanation. A read-only member cannot drag. The sheet no longer swallows the pointer in the capture phase, and a non-passive `touchmove` on the wheel keeps the drawer from scrolling or closing.
- **Photo viewer freeze.** Opening a photo and pinch-zooming could blank the image and freeze the page. The viewer scaled the bitmap with React state inside an `overflow: hidden` frame and never cancelled the browser’s own pinch (`touch-action: manipulation` on `body` still allows it, and React’s touch listeners are passive). The visual viewport zoomed on top of the CSS scale, WebKit dropped the clipped layer, and a large bitmap plus that extra scale ran the GPU out of texture memory so the close button was no longer under the finger. Zoom is now a direct transform on an unclipped layer, `touchmove` / Safari `gesture*` are non-passive, same-origin bitmaps are capped at 1600 px before display, double-tap and the mouse wheel zoom, and Close stays on top.
- **Tests:** `scripts/game.test.mjs` (period windows, reset keeps the log), `scripts/rules.test.mjs` (who may set the period or reset), `scripts/verify_round11.mjs` (phone-size Playwright on the emulator). Screenshots `screenshots/r11-*.png`.
