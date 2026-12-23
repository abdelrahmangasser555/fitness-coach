// Deterministic 3-way field- and item-level merge for Fitness Coach sync.
// Pure TypeScript (no Firebase/DOM imports) so it can be shared and unit-tested directly.

export const CONFLICT_PREFIXES = ['day:', 'body:', 'session:'] as const

export function isConflictProneKey(k: string): boolean {
  if (k === 'profile') return true
  return CONFLICT_PREFIXES.some((p) => k.startsWith(p))
}

/** Subtract an overlap window (default 60s) from an ISO cursor to absorb client/server clock skew. */
export function safeCursor(iso: string | null | undefined, overlapMs = 60_000): string | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return null
  return new Date(Math.max(0, ms - overlapMs)).toISOString()
}

function deepEq(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!deepEq(a[i], b[i])) return false
    return true
  }
  const oa = a as Record<string, unknown>
  const ob = b as Record<string, unknown>
  const ka = Object.keys(oa).filter((k) => oa[k] !== undefined)
  const kb = Object.keys(ob).filter((k) => ob[k] !== undefined)
  if (ka.length !== kb.length) return false
  for (const k of ka) if (!deepEq(oa[k], ob[k])) return false
  return true
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/** Coach-owned review/verification fields on meals, gym check-ins, body snaps, and training sessions. */
const COACH_REVIEW_FIELDS = [
  'verified',
  'rejected',
  'status',
  'kcal',
  'protein',
  'carbs',
  'fat',
  'fibre',
  'reviewNote',
  'verifiedAt',
  'photoRemoved',
] as const

const COACH_PROFILE_FIELDS = new Set(['targets', 'drive'])

function hasCoachReview(item: Record<string, unknown> | undefined): boolean {
  if (!item) return false
  return !!(
    item.verified === true ||
    item.rejected === true ||
    item.status === 'analysed' ||
    item.verifiedAt ||
    item.reviewNote ||
    item.photoRemoved
  )
}

/**
 * Merge a single reviewable item (FoodEntry or GymCheckin) between base, local (user), and remote (server/coach).
 * Coach review fields from remote are preserved unless the user replaced the photo after review.
 */
function mergeReviewableItem(
  base: Record<string, unknown> | undefined,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...remote }
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(local), ...Object.keys(remote)])
  const userReplacedPhoto = base && local.photo !== base.photo && !!local.photo && local.photo !== remote.photo

  for (const k of keys) {
    const bv = base?.[k]
    const lv = local[k]
    const rv = remote[k]

    if (deepEq(lv, rv)) {
      if (lv === undefined) delete out[k]
      else out[k] = lv
      continue
    }

    // Coach-owned review fields: preserve remote coach review unless user uploaded a brand new photo
    if ((COACH_REVIEW_FIELDS as readonly string[]).includes(k)) {
      if (k === 'photoRemoved' && rv != null) {
        out.photoRemoved = rv
        delete out.photo
        continue
      }
      if (!userReplacedPhoto && hasCoachReview(remote)) {
        if (rv === undefined) delete out[k]
        else out[k] = rv
        continue
      }
    }

    // Standard 3-way field resolution
    const localChanged = !deepEq(lv, bv)
    const remoteChanged = !deepEq(rv, bv)
    if (localChanged && !remoteChanged) {
      if (lv === undefined) delete out[k]
      else out[k] = lv
    } else if (!localChanged && remoteChanged) {
      if (rv === undefined) delete out[k]
      else out[k] = rv
    } else {
      // Both changed: prefer remote for coach-owned review fields, local for user fields
      const pick = (COACH_REVIEW_FIELDS as readonly string[]).includes(k) && !userReplacedPhoto ? rv : lv
      if (pick === undefined) delete out[k]
      else out[k] = pick
    }
  }

  // If coach removed the photo on remote, ensure photo stays removed
  if (remote.photoRemoved && !userReplacedPhoto) {
    delete out.photo
  }

  return out
}

/**
 * 3-way merge of an array of items keyed by `id` (meals, workouts, gym check-ins).
 * Preserves items added on either side, respects local deletes unless coach modified the item on remote,
 * and merges items present on both sides at the field level.
 */
function mergeIdArray(
  baseArr: unknown[] | undefined,
  localArr: unknown[] | undefined,
  remoteArr: unknown[] | undefined,
  reviewable: boolean,
): unknown[] {
  const bList = (baseArr || []).filter(isPlainObject)
  const lList = (localArr || []).filter(isPlainObject)
  const rList = (remoteArr || []).filter(isPlainObject)

  const bMap = new Map<string, Record<string, unknown>>()
  const lMap = new Map<string, Record<string, unknown>>()
  const rMap = new Map<string, Record<string, unknown>>()
  const order: string[] = []
  const addId = (id: string) => { if (!order.includes(id)) order.push(id) }

  for (const x of bList) if (typeof x.id === 'string') bMap.set(x.id, x)
  for (const x of rList) if (typeof x.id === 'string') { rMap.set(x.id, x); addId(x.id) }
  for (const x of lList) if (typeof x.id === 'string') { lMap.set(x.id, x); addId(x.id) }

  const out: Record<string, unknown>[] = []
  for (const id of order) {
    const b = bMap.get(id)
    const l = lMap.get(id)
    const r = rMap.get(id)

    if (l && r) {
      out.push(reviewable ? mergeReviewableItem(b, l, r) : mergeObject3Way(b, l, r))
    } else if (l && !r) {
      // Present locally, absent remotely:
      // If it was in base, remote deleted it; if not in base, local added it.
      if (!b) out.push(l)
      else if (!deepEq(l, b)) out.push(l) // local edited it; preserve user edit over silent drop
    } else if (!l && r) {
      // Present remotely, absent locally:
      // If it was in base, local deleted it (keep deleted unless remote modified it with a review)
      if (!b) out.push(r)
      else if (reviewable && !deepEq(r, b) && hasCoachReview(r)) out.push(r)
    }
  }
  return out
}

/** Recursive 3-way merge for plain objects (used for profile, workouts, general objects). */
export function mergeObject3Way(
  base: Record<string, unknown> | undefined,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
  coachOwnedKeys?: Set<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(local), ...Object.keys(remote)])

  for (const k of keys) {
    const bv = base?.[k]
    const lv = local[k]
    const rv = remote[k]

    if (deepEq(lv, rv)) {
      if (lv !== undefined) out[k] = lv
      continue
    }

    const localChanged = !deepEq(lv, bv)
    const remoteChanged = !deepEq(rv, bv)

    if (localChanged && !remoteChanged) {
      if (lv !== undefined) out[k] = lv
    } else if (!localChanged && remoteChanged) {
      if (rv !== undefined) out[k] = rv
    } else {
      // Both changed
      if (isPlainObject(lv) && isPlainObject(rv)) {
        out[k] = mergeObject3Way(isPlainObject(bv) ? bv : undefined, lv, rv)
      } else if (coachOwnedKeys?.has(k) && rv !== undefined) {
        out[k] = rv
      } else {
        if (lv !== undefined) out[k] = lv
      }
    }
  }
  return out
}

export function mergeDayLog(
  base: Record<string, unknown> | undefined,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
): Record<string, unknown> {
  const out = mergeObject3Way(base, local, remote)
  out.meals = mergeIdArray(
    base?.meals as unknown[] | undefined,
    local.meals as unknown[] | undefined,
    remote.meals as unknown[] | undefined,
    true,
  )
  out.workouts = mergeIdArray(
    base?.workouts as unknown[] | undefined,
    local.workouts as unknown[] | undefined,
    remote.workouts as unknown[] | undefined,
    false,
  )
  if (base?.gym || local.gym || remote.gym) {
    out.gym = mergeIdArray(
      base?.gym as unknown[] | undefined,
      local.gym as unknown[] | undefined,
      remote.gym as unknown[] | undefined,
      true,
    )
  }
  return out
}

export function mergeBodyDay(
  base: Record<string, unknown> | undefined,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
): Record<string, unknown> {
  const out = mergeReviewableItem(base, local, remote)
  // Merge photos array: union of additions, respecting deletions from either side
  const bPh = new Set((base?.photos as string[] | undefined) || [])
  const lPh = (local.photos as string[] | undefined) || []
  const rPh = (remote.photos as string[] | undefined) || []
  const lSet = new Set(lPh)
  const rSet = new Set(rPh)
  const merged: string[] = []
  const add = (id: string) => { if (!merged.includes(id)) merged.push(id) }
  for (const id of rPh) {
    // Keep if in local OR not in base (remote added it)
    if (lSet.has(id) || !bPh.has(id)) add(id)
  }
  for (const id of lPh) {
    // Keep if in remote OR not in base (local added it)
    if (rSet.has(id) || !bPh.has(id)) add(id)
  }
  out.photos = merged
  return out
}

export function mergeSession(
  base: Record<string, unknown> | undefined,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
): Record<string, unknown> {
  const out = mergeReviewableItem(base, local, remote)
  // If remote removed proof photos via remove-photo, respect remote proof.photos
  const rProof = isPlainObject(remote.proof) ? remote.proof : undefined
  const lProof = isPlainObject(local.proof) ? local.proof : undefined
  const bProof = isPlainObject(base?.proof) ? base.proof : undefined
  if (rProof && lProof) {
    out.proof = mergeObject3Way(bProof, lProof, rProof)
    if (remote.photoRemoved && Array.isArray(rProof.photos)) {
      (out.proof as Record<string, unknown>).photos = rProof.photos
    }
  }
  return out
}

export function mergeProfile(
  base: Record<string, unknown> | undefined,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
): Record<string, unknown> {
  return mergeObject3Way(base, local, remote, COACH_PROFILE_FIELDS)
}

/**
 * Top-level 3-way merge entry point for any store key.
 * If remote is null/undefined, returns local (user's new write).
 * If local is null/undefined (delete), returns null.
 */
export function mergeValue(key: string, base: unknown, local: unknown, remote: unknown): unknown {
  if (local == null) return null
  if (remote == null) return local
  if (!isPlainObject(local) || !isPlainObject(remote)) return local
  const b = isPlainObject(base) ? base : undefined
  if (key === 'profile') return mergeProfile(b, local, remote)
  if (key.startsWith('day:')) return mergeDayLog(b, local, remote)
  if (key.startsWith('body:')) return mergeBodyDay(b, local, remote)
  if (key.startsWith('session:')) return mergeSession(b, local, remote)
  return mergeObject3Way(b, local, remote)
}
