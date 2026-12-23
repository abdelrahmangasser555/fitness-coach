# Fitness Coach — Sync & Storage Architecture

## 1. Current State Audit (Before Rework)

### 1.1 Every Client Read, Write, and Listener

| File | Mechanism | Collection / Doc | Current Behavior | Problem |
|---|---|---|---|---|
| `app/src/lib/store.ts` | `getDoc` | `users/{uid}` | Runs on every `open(uid)` | Blocks cold offline launch; redundant with listener |
| `app/src/lib/store.ts` | `onSnapshot` (×1) | `users/{uid}` | Permanent live listener | Never paused when hidden; torn down & restarted via `disableNetwork/enableNetwork` on visibility return (>30s) |
| `app/src/lib/store.ts` | `onSnapshot` (×13) | `users/{uid}/{days,plans,snaps,locations,sessions,media,expenses,nlogs,messages,reactions,devices,nacks,state}` | **13 unbounded whole-collection listeners** | Reads entire account history on cold start/cache clear; stays open when hidden; re-streams on network bounce |
| `app/src/lib/store.ts` | `setDoc` / `deleteDoc` | `users/{uid}/{col}/{id}` + `users/{uid}` | `flush()` sends 1 key at a time; non-quiet keys do a **second** `setDoc` to update `signal` | Unbatched; 2 writes per mutation; `outbox` is in-memory only (lost on offline restart); `await flush()` stalls offline so subsequent writes never even enter Firestore's SDK queue; whole-document `setDoc` overwrites concurrent coach edits |
| `app/src/lib/spaces.ts` | `onSnapshot` (×1..7 per space) | `cards`, `inboxes/requests`, `couples/{id}/shares`, `families/{id}/{shares,memories}`, `groups/{id}/{shares,roles}`, `threads/{id}/{messages,reactions,reads,memories,drive,presence}` | Unbounded whole-collection listeners; **never unsubscribed** (not even on sign-out) | Reads every DM message, reaction, and memory ever sent; presence listener runs even when chat is closed; leaks across account switches |
| `app/src/lib/peers.ts` | `setInterval` (4s) + `setDoc` (~3s typing, 20s viewing) | `threads/{id}/presence/{canon}` | Polls `scan()` every 4s; writes presence every 3s while typing and every 20s while viewing | Excessive presence writes during chat; unnecessary 4s poll timer |
| `app/src/lib/together.ts` | `setInterval` (30s) + `putSpace` | `cards`, `couples/shares`, `families/shares`, `groups/shares` | Rebuilds & publishes shares every 30s (120s min gap); `lastPub` is in-memory only | Re-evaluates every 30s even when nothing changed; republishes on every app reload |
| `app/src/lib/workouts.ts` | `getDoc` / `setDoc` | `workouts/{id}` | One-shot on template share/import | Already minimal (1 read/write on demand) |

### 1.2 Server Reads & Writes (for Context)

*(Note: Urgent server quota fixes in `cron/remind`, `tick`, `loadBag`, `shares`, and chat purge are handled separately on `main`; this rework builds on top of them.)*
- `app/api/_lib/state.ts`: `putKey` writes the target subcollection doc AND adds a full duplicate document to `users/{uid}/history` on every coach write (2 writes per key, unbounded history growth).
- `app/api/_lib/engine.ts`: `verify` / `edit-meal` / `remove-photo` write the entire `day:YYYY-MM-DD` document via `putKey`, creating a lost-update race against the client's whole-document `setDoc`.

### 1.3 Root Cause of Overwritten Coach Verification (`meal ed76g8fb3g`)

Both the client (`updateDay` → `store.put('day:YYYY-MM-DD', day)` → `setDoc`) and the coach (`engine.ts` → `putKey(S, 'day:YYYY-MM-DD', d)`) write the **entire** `DayLog` document (`{ meals: [...], workouts: [...], gym: [...] }`) as one blob.
When the coach verifies Meal A while the user's phone is offline, or before the snapshot reaches the phone, or while the user has a pending local write, logging Meal B on the same day writes the user's stale copy of Meal A (unverified) over the server document, silently erasing the coach's `verified`, `kcal`, `protein`, `carbs`, `fat`, `fibre`, `reviewNote`, and `verifiedAt` fields.

---

## 2. Estimated Reads & Writes — Before vs. After

Assumptions for an established user (90 days of history: ~90 days, ~90 plans, ~60 snaps, ~90 locations, ~45 sessions, ~150 media refs, ~120 coach messages, ~80 nlogs/nacks, 1 couple + 1 family + 1 group + 1 DM thread with 500 messages & 100 reactions):

| Scenario | Before (Estimated) | After (Estimated) | Reduction |
|---|---|---|---|
| **Cold App Open** (new device / cleared cache) | ~750–900 reads (all 13 personal subcollections + all space subcollections), 0–2 writes | **~85–130 reads** (bounded 35-day window + latest 40 coach msgs + latest 50 DM msgs; older loaded on demand), 0 writes | **~85% fewer reads** |
| **Warm App Open** (returning with local cache) | 1 `getDoc` + 14 personal + ~12 space listener re-attachs; ~50–300 reads on network bounce / stale watch; 1–4 share republishes | **1–5 reads** (delta query `updatedAt >= safeCursor` across active collections; 0 reads when nothing changed), **0 writes** | **>95% fewer reads** |
| **Active Day** (6 opens, 4 meals, 1 snap, 1 session, 5 coach msgs, 3 location updates) | ~200–600 reads, **~45–65 writes** (2 writes/mutation for doc+signal + periodic share publishes) | **~25–45 reads** (delta syncs + transaction read on 4 day/snap/session merges), **~16–22 writes** (batched writes + 1 coalesced signal per batch + dirty-only share publish) | **~85% fewer reads, ~65% fewer writes** |
| **Idle Day** (2 opens, no logs) | ~20–100 reads, 2–6 share writes | **2–6 reads**, **0 writes** | **>90% fewer reads, 100% fewer writes** |
| **DM Chat Session** (20 msgs over 10 min, typing active) | ~600+ reads on first open (all 500 msgs + 100 reactions), **~120–180 writes** (20 msgs + ~100 typing/viewing presence heartbeats every 3s/20s + reads) | **~55 reads** (latest 50 msgs + active presence only while open), **~35–50 writes** (20 msgs + throttled 6s typing / 45s viewing presence) | **~90% fewer reads, ~70% fewer writes** |

---

## 3. Target Architecture

### 3.1 Local-First Storage (`app/src/lib/sync-db.ts`)
- Per-account IndexedDB store (`fc-sync-v1:<uid>` via `idb-keyval`), completely isolated by `uid`.
- Persists three records per account:
  - `entries`: `Record<string, { v: unknown; t: string; base?: unknown; baseAt?: string }>`
  - `outbox`: ordered array of durable `OutboxItem` (`{ id, k, v, op: 'set'|'delete', base, baseAt, at, attempts, lastError? }`)
  - `failed`: items rejected permanently by server rules/validation (never silently dropped; user can inspect, retry, or discard)
  - `meta`: `{ cursors: Record<string, string>, windows: Record<string, string>, accountCode, signal, lastSync }`
- **Cold offline launch**: `store.open(uid)` hydrates `entries`, `outbox`, `failed`, and `meta` from IndexedDB synchronously-first (async IDB read, <20ms) and immediately marks the store `hydrated = true`. `App.tsx` renders cached data immediately without blocking on network or `<Splash />`.
- **Account switching / Sign-out**: `store.close()` detaches all listeners, resets in-memory state, and closes all shared spaces (`closeAllSpaces()`). Each `uid` uses its own IDB database, so data can never leak across accounts.

### 3.2 Durable Outbox, Coalescing, and Batched Flushing (`app/src/lib/store.ts`)
- Every `put(k, v)` updates the in-memory replica immediately, coalesces into the durable outbox (preserving the original `base` and `baseAt` from before the first un-flushed edit to `k`), and persists to IndexedDB before attempting network I/O.
- **Debounced batching**: interactive writes coalesce over a short 250ms window (flushed immediately on `sync()`, `online`, or `visibilitychange` hidden).
- **Batched writes**: non-conflicting keys (`loc:*`, `exp:*`, `cmsg:*`, `nlog:*`, `nack:*`, `push:*`, `state/*`) + a **single coalesced `signal` update** are committed together in one `writeBatch(db)` (up to 400 ops).
- **Conflict-safe writes**: conflict-prone keys (`day:*`, `body:*`, `session:*`, `profile`) flush via `runTransaction(db, ...)` that reads the latest server doc, runs 3-way field/item-level merge (`mergeValue`), and writes the merged result atomically — guaranteeing zero lost coach verifications or multi-device overwrites.
- **Half-failed batch isolation**: if a `writeBatch` fails with a permanent error (`permission-denied`, `invalid-argument`, `failed-precondition`), the flusher isolates items individually so valid writes still succeed and only the failing item moves to `failed[]` with its error message. Transient/network errors remain in `outbox[]` with exponential backoff.
- **Tombstone deletes**: deleting a subcollection key writes `{ value: null, deleted: true, updatedAt: now }`, which is 100% compatible with older clients and `api/_lib/state.ts`, AND propagates cleanly through delta sync (`where('updatedAt', '>=', safeCursor)`) so deleted items never resurrect on other devices.

### 3.3 Conflict Resolution Rules (`app/src/lib/sync-merge.ts`)
Deterministic 3-way merge `mergeValue(key, base, local, remote)`:
1. **`day:YYYY-MM-DD` (`DayLog`)**:
   - `meals[]`, `workouts[]`, `gym[]` merged **by item `id`**:
     - Added on either side → kept.
     - Deleted locally (present in `base`, absent in `local`) → removed unless modified by coach on `remote`.
     - Present on both sides → field-level merge where **coach-owned fields** (`verified`, `rejected`, `status` when `analysed`, `kcal`, `protein`, `carbs`, `fat`, `fibre`, `reviewNote`, `verifiedAt`, `photoRemoved`) from `remote` are **always preserved** when `remote` has newer/coach verification, while user edits to other fields or other meals in the same day are kept.
   - `location`: 3-way scalar merge (changed side wins; local wins on tie).
2. **`body:YYYY-MM-DD` (`BodyDay`)**:
   - `photos[]`: union of additions, respecting `photoRemoved`; coach fields (`verified`, `rejected`, `reviewNote`, `verifiedAt`, `photoRemoved`) preserved from `remote`; user `weightKg` / `note` preserved from `local`.
3. **`session:<id>` (`TrainingSession`)**:
   - Coach verification fields preserved from `remote`; user exercises/sets/endedAt preserved from `local`.
4. **`profile` (`Profile`)**:
   - Recursive 3-way object merge: coach-managed fields (`targets`, `drive`) and user-managed fields (`name`, `weightKg`, `reminders`, `mutedThreads`, `privacy`, etc.) never overwrite each other.

### 3.4 Delta Sync, Safe Cursor, Bounded Windows, and Visibility-Aware Listeners
- **Bounded initial windows** (first sync on a device, via one-shot `getDocs`):
  - `days`, `plans`, `snaps`, `locations`, `expenses`, `nlogs`, `nacks`: last **35 days** (`documentId() >= cutoffDate`).
  - `sessions`: latest **60** docs (`orderBy('updatedAt', 'desc'), limit(60)`).
  - `messages` (`cmsg:`) & `reactions` (`creact:`): latest **40** docs.
  - `state`, `devices`: full (tiny, <15 docs).
  - `media` (`blob:`): last 35 days by `updatedAt` + on-demand `getDoc` fallback if an older photo is viewed.
- **Warm delta sync**:
  - Each collection tracks its highest seen `updatedAt` cursor in IndexedDB.
  - Subsequent syncs query `where('updatedAt', '>=', safeCursor)` where `safeCursor = cursor - 60s` (clock-skew safety overlap).
- **On-demand older history**:
  - `store.loadDate(date)` (single day/plan/snap/loc on demand in Calendar)
  - `store.loadOlderHistory(beforeDate, days)` (batch range for Calendar / SnapReview / Progress)
  - `store.loadOlderCoachMessages(limit)` (paging in Talk)
- **Visibility-aware listeners**:
  - Only **1** permanent personal listener while visible: `users/{uid}` (for `profile`, `coachLastRun`, `signal`). When `coachLastRun` or `updatedAt` changes, triggers a lightweight delta pull.
  - `messages` & `reactions` listeners attach ONLY while the Talk screen is open.
  - When `document.visibilityState === 'hidden'` for >15s, live listeners detach; on return, they reattach and run a delta pull (replacing the destructive `disableNetwork/enableNetwork` bounce).

### 3.5 Shared Spaces & Chat Optimization (Stage 2)
- `closeAllSpaces()` tears down all space listeners on sign-out / account switch.
- DM thread `messages` listener bounded to latest **50** (`orderBy('at', 'desc'), limit(50)`) with `loadOlderThreadMessages(peer)`.
- DM `presence` listener attached ONLY while that chat screen is mounted; typing writes throttled to 6s, viewing heartbeat to 45s.
- `memories` & `drive` fetched on demand instead of permanently subscribed.
- Remove 4-second `setInterval(scan)` poll in `peers.ts`.
- `together.ts`: dirty-triggered share publishing (persisted content hash in `localStorage`) instead of 30s unconditional rebuild loop.

---

## 4. Rollout Stages & Rollback Plan

| Stage | Scope | Compatibility | Rollback |
|---|---|---|---|
| **Stage 1** | Local-first IDB replica, durable batched outbox, 3-way merge + transactional conflict-safe writes, delta sync & bounded windows, sync status UI | 100% compatible with existing Firestore schema, security rules, older clients, and coach CLI | `git revert` Stage 1 commit & redeploy; IDB cache is ignored by old code and Firestore docs keep exact `{ value, updatedAt }` shape |
| **Stage 2** | Shared spaces lifecycle & teardown, DM chat paging, chat-scoped presence, throttled typing, dirty-only share publishing | 100% compatible with existing `threads`, `couples`, `families`, `groups` docs and rules | `git revert` Stage 2 commit & redeploy |
| **Stage 3** | Server-side conflict-safe `putKey` transactions (rebased on quota fix) & compact/filtered `history` writes | Additive; preserves `coach.mjs` API and data shapes | `git revert` Stage 3 commit & redeploy |
