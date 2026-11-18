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
| `threads/DM_{code}_{code}` | the two members | messages are create-only; reads and memories are the author’s |
| `workouts/{id}` | any signed-in user who knows the id | the `ownerUid`. Link shape `#/w/wk_{id}` |
| `legacy/{canonSyncId}` | nobody (Admin SDK only) | migration script |
| `deletions/{uid}` | nobody | Admin SDK |

A share document is rejected by rules when it contains `food`, `location`, `snaps`, `weight`, `streaks` or `gym` while that user’s privacy toggle for the space is off. Defaults match the app: couples share streaks, gym, food and location; family and groups share streaks and gym.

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
| POST | `/api/notify` | signed-in member of a thread. Body `{ threadId, title, body, url, type }`. Sends FCM to the other member |
| POST | `/api/account/delete` | the signed-in user. Deletes Firestore, the user's S3 prefix, Auth, and memberships |
| POST | `/api/account/claim` | the signed-in user. Body `{ syncId }`. Copies `legacy/{canon}` onto this uid. Idempotent for the same uid. Does not delete here.now or the legacy doc |
| GET | `/api/cron/remind` | `Authorization: Bearer $CRON_SECRET` or `?secret=`. Vercel Cron every 15 minutes |
| POST | `/api/dev/google` | **emulator only**. Mints a custom token so tests can press “Continue with Google” |
| GET | `/api/progress` | the signed-in user. XP, level, weekly quests, achievements, personal records. `POST /api/coach/game` returns the same shape for the coach. |

`tick` with nobody waiting returns `{"work":false}` without loading accounts. `signal.chat` is `pendingChat` and skips the 10-minute quiet period. `chat-reply` writes the coach message and pushes immediately.

Scheduled meal, snap and workout reminders run on the cron, not on `tick`.

## Client behaviour that other apps (Flutter later) must share

- Sign in with Firebase Auth, then read `users/{uid}` with the user’s ID token.
- Partner code is `users/{uid}.code`, not a hash the other client has to re-derive, except new accounts where the web app derives it once and stores it.
- Joining a family or group is a membership write the rules allow. Do not trust the client to hide admin actions; rules enforce them.
- Ranking points are the `weekScore` inside each member’s share snapshot (computed on the device from verified streaks). The shape is in `app/src/lib/logic.ts` (`weekScore`).
- Pushes for chat, kiss and nudge are requested from `/api/notify` after the message is written. The cron covers reminders.
- Account deletion is `/api/account/delete`, not a local flag.
- Progress XP is computed, not stored. `GET /api/progress` and `coach.mjs game` both call `gameFromEntries` in `app/src/lib/game.ts`. A verified session is 50 XP, a session still awaiting review is 10, a verified snap day is 20, a verified on-target food day is 25, each whole kilogram toward the target weight is 40, each personal record (up to 12) is 30, and a week finished in 1st place is 40. Level 1 starts at 0 XP; the next level costs 100, then 80 + level × 40. Rest preferences live at `train:rest` as `{ [exerciseId]: seconds }` and never drop below 15 when adjusted.

## Local emulator

```bash
npx firebase emulators:start --only auth,firestore --project demo-fitness-coach
node --experimental-strip-types scripts/dev-api.mjs
cd app && npx vite --mode emulator --host 127.0.0.1 --port 5173
node scripts/rules.test.mjs   # or emulators:exec, see the script header
node scripts/verify_firebase.mjs
```

Always pass `--project demo-fitness-coach` for emulators. `.firebaserc` default is the live project so a bare `firebase deploy` would target production. Do not deploy from here.

## Deploy (after review)

1. AWS env on Vercel: `AWS_REGION=eu-central-1`, `S3_BUCKET=fitness-coach-media-euc1`, access key and secret. Leave `CLOUDFRONT_DOMAIN` empty until account verification finishes; reads use S3 presigned GET URLs. When the distribution exists, set `CLOUDFRONT_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID` and `CLOUDFRONT_PRIVATE_KEY` together. Bucket CORS is already in place.
2. `VITE_FIREBASE_VAPID_KEY` turns on web push. Without it, subscribe is a no-op; chat still arrives while the app is open.
3. Deploy Firestore rules and indexes from the repo root. There are no Storage rules.

```bash
npx firebase deploy --only firestore:rules,firestore:indexes --project shining-sol-392312
```

4. Vercel builds `app/` (Vite → `dist`) and picks up `app/api`. Confirm the project root stays `app`. A repo-root `vercel.json` is not used.
5. Cron is declared in `app/vercel.json` (`*/15 * * * *` → `/api/cron/remind`). `CRON_SECRET` must match.
6. Coach machine: `COACH_API_URL=https://fitness-coach-steel-omega.vercel.app` and `COACH_API_TOKEN` in the environment or `~/.fitness-coach/config.json` as `apiUrl` and `coachToken`. Then `node scripts/coach.mjs tick`.

## Migration

Code: `app/api/_lib/herenow/` (`crypto.mjs` decrypts here.now records, `migrate.mjs` builds and applies the plan). CLI: `scripts/migrate-herenow-to-firebase.mjs`. Accounts come from `~/.fitness-coach/config.json` `sid` plus `users.json` (minus `ignore`), or `--sid FIT-…` (repeatable). The output never prints Sync IDs. The script only reads here.now.

```bash
npm run migrate:dry                                                    # read-only counts, writes nothing anywhere
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node --experimental-strip-types scripts/migrate-herenow-to-firebase.mjs   # emulator; media goes to /tmp/fc-migration-media
node --experimental-strip-types scripts/migrate-herenow-to-firebase.mjs --write-production   # real Firestore + S3, only after review
npm run test:migrate                                                   # emulator test with an encrypted here.now-shaped fixture
```

Without `--dry-run` the script refuses to run unless the emulator is set or `--write-production` is passed.

What it copies:

- Per person: `legacy/{canonSyncId}` (profile, code) and every key under `legacy/{canonSyncId}/{col}/{id}`, using the same mapping as `users/{uid}`. Photos and thumbnails go to `users/legacy-<CODE>/media/…` in S3. Avatars go to `shared/cards/<CODE>/avatar/…`.
- Cards and inbox requests.
- Couples, families (shares, memories with photos to `shared/families/<F>/media/…`, family photo) and groups (meta, image, shares, roles). Kicked members are left out of `memberUids`, and admins are kept.
- DM threads `threads/DM_{A}_{B}` (partner, family and group peers, and inbox senders): messages (text, kiss, nudge, media), reads, memories and drive entries. Chat images, videos and voice notes go to `shared/threads/<tid>/media/…` with a content type sniffed from the bytes (jpeg/png/webp, mp4/webm/quicktime, webm/ogg/m4a/mp3 audio).
- People without a Sync ID get the stand-in uid `legacy:<CANONCODE>`.

Idempotence:

- Media is skipped when the S3 object already exists.
- Messages, memories and other created docs are write-once, tracked in a ledger at `meta/migration/written/{sha}`. A re-run does not bring back something that was deleted after the migration.
- Docs that already belong to a real uid are not overwritten. Member lists are merged as unions.
- Claimed `legacy/` roots are skipped.

Claim: after the first sign-in, “I have an old Sync ID” calls `/api/account/claim`. It copies `legacy/{sid}` into `users/{uid}` and sets `legacyCode` and `legacySid`, which clients cannot write. It then swaps `legacy:<CODE>` (and the older `legacy:<sid>`) for the real uid in cards, couples, families, groups and threads (members, owner, admins, kicked) and in shares, roles, messages, memories, reads and inbox requests. `media-access` lets that uid read `users/legacy-<CODE>/…`. If the script never ran for that Sync ID, the claim migrates it on demand from the public here.now data (turn this off with `HERENOW_ON_DEMAND=0`). The same uid can claim again. A different uid cannot take an ID that is already claimed.

## Known gaps

- CloudFront is waiting on AWS account verification, so `CLOUDFRONT_DOMAIN` stays unset and `/api/media/sign` returns 6-hour S3 presigned GET URLs. Setting the domain switches that response to CloudFront signed URLs. Local tests use the in-memory adapter and do not call AWS.
- Web push needs `VITE_FIREBASE_VAPID_KEY`. The cron and `/api/notify` already send FCM data messages; devices subscribe once the key is set.
- `history` records coach writes, not every client edit.
- `compact` and `gc-blobs` are no-ops. Firestore does not have the old record cap.
- The coach still files images to Google Drive. Folder ids live on `users/{uid}.drive`.
- Voice notes and videos are stored for people. The coach API does not transcribe them.
- The here.now data has records from owners with no known Sync ID, mostly test accounts. They are migrated only when someone claims that Sync ID (on demand).
- An on-demand claim reads all of here.now's public data, and the endpoint has no rate limit. Large media copies may run into the Vercel function time limit, so for real people, run the script before they claim.
- A family whose owner was never migrated keeps `ownerUid` null until the owner claims.
- Old Web Push subscriptions are copied but not used. FCM tokens are read from `devices/{id}.value.token`; before this fix, push was never sent.
