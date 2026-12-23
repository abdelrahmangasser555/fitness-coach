# Fitness Coach backend

The PWA is the same React app under `app/`. Hosting and data moved off here.now.

| | |
|---|---|
| Hosting | Vercel project `fitness-coach` (team `tailoredtech-enviroment`) |
| Production | https://fitness-coach-steel-omega.vercel.app |
| Vercel root | `app` (Vite, output `dist`) |
| Functions | `app/api/*` (Node). Vercel only sees these because the project root is `app`. |
| Firebase project | `shining-sol-392312` (Firestore default database in **europe-west1**) |
| Auth | Email/password and Google. Authorized domain includes `fitness-coach-steel-omega.vercel.app`. |
| Media | Private S3 bucket `fitness-coach-media-euc1` in **eu-central-1**. Reads are S3 presigned GET URLs until CloudFront is available, then CloudFront signed URLs. No Firebase Storage. |

Do not deploy rules, functions, or the site from an agent machine. Review first, then deploy with the steps at the bottom.

## Environment

Public web config (also the fallback in `app/src/lib/firebase.ts` outside emulator mode):

| Variable | Value |
|---|---|
| `VITE_FIREBASE_API_KEY` | `AIzaSyBx1J4-mo7bl3OQg9WgL6E4YuLfdLxf_pE` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `shining-sol-392312.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | `shining-sol-392312` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `shining-sol-392312.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `424777454577` |
| `VITE_FIREBASE_APP_ID` | `1:424777454577:web:119f6d2f5022f835682a50` |
| `VITE_FIREBASE_VAPID_KEY` | FCM web push key. Devices subscribe when it is set. |

Server only (already set on Vercel, never commit):

| Variable | Role |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | Admin SDK JSON, one line |
| `COACH_API_TOKEN` | Bearer token for `/api/coach/*` |
| `CRON_SECRET` | Bearer token for `/api/cron/remind` |
| `FIREBASE_PROJECT_ID` | `shining-sol-392312` |
| `AWS_REGION` | `eu-central-1` |
| `S3_BUCKET` | `fitness-coach-media-euc1` (private; CORS already allows the Vercel app and `localhost:5173`) |
| `CLOUDFRONT_DOMAIN` | unset until AWS account verification finishes. When empty, `/api/media/sign` returns S3 presigned GET URLs. Set the distribution domain (no scheme) and the signer flips to CloudFront with no client change |
| `CLOUDFRONT_KEY_PAIR_ID` | trusted key group id |
| `CLOUDFRONT_PRIVATE_KEY` | PEM of the CloudFront signer. Newlines may be escaped as `\n` |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | IAM user that can put, get, list and delete in the bucket |

`vite --mode emulator` ignores the live project and uses the local emulators with project id `demo-fitness-coach`.

## Data model

Security rules in `firestore.rules` are the access control for documents. Media access is checked in `/api/media` against those documents. The Admin SDK (coach API, deletion, claim) bypasses the rules.

### `users/{uid}`

Profile fields live on the document: `profile`, `code` (partner code `FC-…`), `email`, `signal` (`open`, `chat`, `hello`, `at`), `coachLastRun`, `profileWriter` (`user` or `coach`), `drive` (Google Drive folder ids), `legacySid` after a claim.

The owner can read and write. They cannot change `code` or `coachLastRun` (the coach API sets those).

Subcollections store `{ value, updatedAt }`. The app still addresses them with the old key names (`day:YYYY-MM-DD`, `session:id`, …):

| Subcollection | Key prefix |
|---|---|
| `days` | `day:` |
| `plans` | `plan:` |
| `snaps` | `body:` |
| `locations` | `loc:` |
| `sessions` | `session:` |
| `media` | `blob:` (bytes live in Storage) |
| `expenses` | `exp:` |
| `nlogs` | `nlog:` |
| `messages` | `cmsg:` coach chat |
| `reactions` | `creact:` |
| `devices` | `push:` FCM token per device |
| `nacks` | `nack:` notification opens |
| `state` | everything else (`pantry`, `ex:custom`, `ex:templates`, `coach:notes`, `coach:timing`, `coach:habits`, `train:active`, …) |
| `history` | coach write log |

`signal.open == true` is the coach’s fast path. `signal.chat > 0` means unanswered coach chat (`pendingChat`).

### Shared spaces

Partner codes stay one-way. Document ids are the canonical code (no dashes).

| Collection | Who can read | Who can write |
|---|---|---|
| `cards/{code}` | any signed-in user who knows the code | the uid on the card |
| `inboxes/{code}/requests/{from}` | the card owner and the sender | the sender creates; either side deletes |
| `couples/{codeA_codeB}` | the two `memberUids` | a member. `shares/{code}` is that member’s privacy-filtered snapshot |
| `families/{FAM…}` | any signed-in user can read the name (the code is the invite). Shares and memories: members only | owner edits the name; a non-member adds only themselves; share fields must match that user’s privacy toggles |
| `groups/{GRP…}` | meta is readable with the code. `shares` and `roles`: members | owner or `adminUids` edit meta, roles, kicks. Join adds only yourself and only if you are not in `kickedUids` |
| `threads/DM_{code}_{code}` | the two members | messages: create by the author; the sender may only overwrite their own message with a `deletedAt` placeholder (same id/from/at) or delete it. `reactions/{msgId}__{code}`: the owner creates/changes/removes their own (emoji ≤16 chars). Thread doc `disappear {sec,by,name,at}` is set by either member. Reads and memories are the author’s. `presence/{code}` `{uid, code, viewing, typing, at}`: each member writes only their own doc (id = their canonical card code), `at` must be the server time; members read. Ephemeral: "typing…" shows for 6 s after the last update heard, "viewing" counts for 50 s |
| `workouts/{id}` | any signed-in user who knows the id | the `ownerUid`. Link shape `#/w/wk_{id}` |
| `legacy/{canonSyncId}` | nobody (Admin SDK only) | migration script |
| `deletions/{uid}` | nobody | Admin SDK |

A share document is rejected by rules when it contains `location` while `profile.locationOn` is not `true` (location status is opt-in, off by default), or when it contains `food`, `location`, `snaps`, `weight`, `streaks`, `gym`, `snapPics` (needs `snaps`) or `foodPics` (needs `foodPhotos`) while that user’s privacy toggle for the space is off. The toggle is `profile.privacy.spaces[<space doc id>][field]` when set (per-space override: couple `A_B`, `FAM…`, `GRP…`), else `profile.privacy[couple|family|group][field]`, else the default. Defaults match the app: couples share streaks, gym, food and location; family and groups share streaks and gym; food photos are off everywhere. `points` is always shared (it is the competition). Points systems live on the parent doc (`couples/{id}.points`, `families/{FAM}.points`, `groups/{GRP}.points`): either partner may change a couple's, any family member may change only `points` on the family doc, only group admins may change a group's (joiners/leavers must keep it unchanged).

Shares are written by the owner's app, so they used to go stale while that app was closed (the partner card kept a meal at 0 kcal / pending after the coach analysed it). `api/_lib/shares.ts` → `refreshShares` now recomputes the derived fields (`food`, `points`, `streaks`, `gym.cal/week`, `snaps.last/count`) the same way `shareCore` does, with the Admin SDK. It runs after any coach command that wrote `day:`, `body:`, `plan:`, `session:` or `profile` (`api/coach/[cmd].ts`), and on the 15-minute cron for any share still dated before today. It only patches fields the share already has and the user's privacy still allows, and never touches images, avatars or location. `PRIVACY_DEFAULT` is copied there; keep the two in sync. The couple card labels a share from an earlier day as "kcal on <weekday>" instead of "kcal today".

### Media (S3 + CloudFront)

There is no `storage.rules`. Access is checked in `/api/media/*` against Firestore, then the browser talks to S3 or CloudFront directly.

| Key | Write | Read |
|---|---|---|
| `users/{uid}/{kind}/{id}.{ext}` | that user | that user |
| `shared/cards/{code}/avatar/{id}.{ext}` | card owner | any signed-in user |
| `shared/threads/{id}/media/{id}.{ext}` | thread member | thread member |
| `shared/families/{code}/media/{id}.{ext}` | family member | family member |
| `shared/groups/{code}/media/{id}.{ext}` | group member | group member |

`POST /api/media/upload-url` with the Firebase ID token and `{ key, contentType, contentLength }` returns a presigned S3 PUT (5 minutes, content-type and length fixed). The client uploads, then stores the key on the Firestore record (`chunks` / `thumb` still hold those keys).

`POST /api/media/sign` with `{ keys: [...] }` returns `{ url, expires }` for each key the caller may read. The URL lasts 6 hours. The client caches it until a minute before `expires` and does not care which host it points at.

While `CLOUDFRONT_DOMAIN` is unset the URL is an S3 presigned GET for `fitness-coach-media-euc1`. Once the domain, key pair id and PEM are all set, the same response is a CloudFront signed URL. Setting the domain without the signing key is an error. Keys are immutable, so CloudFront can cache the object for a long time when it comes online.

Without `S3_BUCKET` (or with `MEDIA_DRIVER=memory`) the same routes use an in-memory adapter and `/api/media/raw`, which is what local tests use. That route 404s once S3 is configured.

Account deletion deletes the `users/{uid}/` prefix in S3. `remove-photo` deletes the object keys on the blob. The coach `pending` list includes `signedUrls` (the same 6-hour URLs) so the bot can download a file and put it in Drive. `export-blob` still returns the bytes.

CORS on the bucket already allows the Vercel app and `http://localhost:5173`. The CloudFront distribution, when it exists, uses Origin Access Control and a trusted key group; objects stay private.

## HTTP API

All coach routes take `Authorization: Bearer $COACH_API_TOKEN` and JSON `{ args, flags, user, sid, mark }`. `user` is a uid prefix (the `u` field from `tick`). `sid` is a Sync ID, used for legacy accounts and after claim.

| Method | Path | Who |
|---|---|---|
| POST | `/api/coach/:cmd` | coach bot. Commands match `scripts/coach.mjs` |
| POST | `/api/notify` | signed-in member of a thread. Body `{ threadId, title, body, url, type }`. Sends FCM to the other member, unless that member muted the thread (`users/{uid}.profile.mutedThreads` contains `threadId`; response counts it in `muted`), or has that chat open right now (their `threads/{id}/presence` doc says `viewing` and is < 50 s old; counted in `active`). Response `{pushed, recipients, muted, active}`. The notification tag is `${type}:${threadId}`, so a newer message replaces the older one. Message/kiss/nudge urls are `#/dm?c={sender code}` so a tap opens that chat |
| POST | `/api/chat` | signed-in thread member. Body `{ op: 'delete', threadId, msgId }`. Only the sender (`uid`). Deletes the message's S3 media, then overwrites the doc with `{id, from, name, kind, at, uid, deletedAt}`. Returns `{ ok, deletedAt, media }` |
| POST | `/api/account/delete` | the signed-in user. Deletes Firestore, the user's S3 prefix, Auth, and memberships |
| POST | `/api/account/claim` | the signed-in user. Body `{ syncId }`. Copies `legacy/{canon}` onto this uid. Idempotent for the same uid. Does not delete here.now or the legacy doc |
| GET | `/api/cron/remind` | `Authorization: Bearer $CRON_SECRET` or `?secret=`. Vercel Cron every 15 minutes. Also runs `purgeExpired` (disappearing messages past `exp` and their media are deleted; memories are not), reported as `expired` |
| POST | `/api/dev/google` | **emulator only**. Mints a custom token so tests can press “Continue with Google” |
| GET | `/api/progress` | the signed-in user. XP, level, weekly quests, achievements, personal records. Rankings (partner, family, groups they compete in) are read server-side and passed through `ranksFor`, the same helper the app uses, so a group win matches. `POST /api/coach/game` returns the same shape. |

`tick` with nobody waiting returns `{"work":false}` without loading accounts. `signal.chat` is `pendingChat` and skips the 10-minute quiet period. `chat-reply` writes the coach message and pushes immediately.

Scheduled meal, snap and workout reminders run on the cron, not on `tick`.

## Client behaviour that other apps (Flutter later) must share

- Sign in with Firebase Auth, then read `users/{uid}` with the user’s ID token.
- Partner code is `users/{uid}.code`, not a hash the other client has to re-derive, except new accounts where the web app derives it once and stores it.
- Joining a family or group is a membership write the rules allow. Do not trust the client to hide admin actions; rules enforce them.
- Ranking uses **Points** (`app/src/lib/points.ts`). Each member's device computes its own ledger under that space's config (`pointsSummary`) and publishes `share.points = {v, sig, week, month, ws, ms, log}`. Items: day/week/month eating on target (70–105% of target; a day counts only with ≥2 verified foods and only once it's over; a week needs ≥4 logged days, a month ≥12), training outside / inside (one per day, outside wins), 3-day streak (any or outside-only), week streak (never 2 days in a row off), daily body snap. Week/month awards are dated the day after the period ends. `sharePoints(share, period, today)` reads it (0 for a stale week/month; old shares fall back to `streaks.week.score`). Food and snap pictures behind the points are in `share.foodPics` / `share.snapPics` (640/720 px copies uploaded to the space's media, last 7 days). Couple media lives under `shared/couples/{id}/media`.
- Chat messages may carry `exp` (ISO; hide once past, no placeholder), `deletedAt` (show “Deleted (time)”, never the old content), `reply` (quoted snapshot) and `kind: 'event'` (system line, no push). Reactions are separate docs. Mute is `profile.mutedThreads`; skip in-app notifications for muted threads too.
- Location status only exists when `profile.locationOn` is true.
- Pushes for chat, kiss and nudge are requested from `/api/notify` after the message is written. The cron covers reminders.
- Account deletion is `/api/account/delete`, not a local flag.
- Progress XP is computed, not stored, personal and never used for competition. `GET /api/progress` and `coach.mjs game` both call `gameFromEntries` in `app/src/lib/game.ts`. Rates scale with the user's own goals (`xpRates`): a week of training is worth 150 XP, so a session is 150 / gymDaysPerWeek (3×/week → 50, 6×/week → 25); sessions beyond the goal earn half, pending ones 20%. Weight is 200 / goal-kg per kg toward the target (clamped 10–100). Snap day 20, on-target food day 25, PR 30 (up to 12), weekly quests (train quest uses the user's own goal) every completed week. No rank bonus. `xpParts` breaks it down; `title` is the level title. Level 1 starts at 0 XP; the next level costs 100, then 80 + level × 40. Rest preferences live at `train:rest` as `{ [exerciseId]: seconds }` and never drop below 15 when adjusted.
- Rest per exercise is the key `train:rest` (`users/{uid}/state/train:rest`, value `{ [exerciseId]: seconds }`, floor 15 s). −15s/+15s change the saved value for the exercise whose set was just ticked; Reset deletes that entry so the library default applies again.
- Level-up and achievement celebrations are device-side only. The baseline is `localStorage["fc.game.<uid>"]`, written quietly after the first sync, so a new phone or a fresh sign-in never "levels up" from 1. Ranks used for the `group-win` achievement come from the device's view of partner, family and group scores; `/api/progress` has no ranks, so that one badge can differ server-side.
- Group join: the joining user is added to `groups/{code}.memberUids` before their role is read or written (roles are members-only in the rules).


## Sync & Storage Architecture

See `docs/SYNC_ARCHITECTURE.md` for the local-first IndexedDB replica, durable batched outbox, 3-way field/item-level conflict merge (client + server `putKey` transactions), 60-second clock-skew-safe delta sync, bounded history windows, chat paging, and visibility-aware listeners.
