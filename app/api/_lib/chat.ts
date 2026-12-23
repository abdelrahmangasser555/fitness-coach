// Chat helpers shared by /api/chat (delete my message) and the cron (disappearing messages).
import { db } from './admin.ts'
import { deleteKeys } from './media.ts'

export const MEDIA_KEY = /^shared\/threads\/([A-Za-z0-9_-]+)\/media\/[A-Za-z0-9._-]+$/

/** Strip a message down to its "Deleted" placeholder. Shared with the cron purge of disappearing messages. */
export function placeholder(m: Record<string, any>, at: string) {
  const out: Record<string, unknown> = { id: m.id, from: m.from, name: m.name ?? '', kind: m.kind ?? 'text', at: m.at, uid: m.uid, deletedAt: at }
  if (m.exp) out.exp = m.exp
  return out
}
export function mediaKeys(threadId: string, m: Record<string, any>) {
  return ((m.media?.chunks || []) as string[]).filter((k) => { const x = MEDIA_KEY.exec(String(k)); return !!x && x[1] === threadId })
}

/**
 * Disappearing messages: remove every message whose `exp` has passed, with its media, in the threads that
 * have the setting on (and any thread that still has expiring messages after it was turned off).
 * Memories live in threads/<id>/memories and are never touched. Runs from the cron.
 */
export async function purgeExpired(now = new Date().toISOString(), limit = 400, opts: { fullSweep?: boolean } = {}) {
  let removed = 0; let media = 0; let scanned = 0
  const threads = await db.collection('threads').get()
  for (const t of threads.docs) {
    if (removed >= limit) break
    const td = t.data() || {}
    const hasDisappear = !!(td.disappear && Number(td.disappear.sec) > 0)
    // Skip threads with disappearing messages off that were already confirmed to have no remaining expiring messages.
    if (!hasDisappear && td.expClean === true && !opts.fullSweep) continue
    scanned++
    const qs = await db.collection(`threads/${t.id}/messages`).where('exp', '<=', now).limit(limit - removed).get().catch(() => null)
    for (const d of qs?.docs || []) {
      const keys = mediaKeys(t.id, d.data())
      if (keys.length) media += await deleteKeys(keys).catch(() => 0)
      await d.ref.delete(); removed++
    }
    if (hasDisappear) {
      if (td.expClean === true) await t.ref.set({ expClean: false }, { merge: true }).catch(() => null)
    } else if (removed < limit) {
      // Check if any future-expiring messages remain; if none, mark expClean so future cron runs skip this thread.
      const left = await db.collection(`threads/${t.id}/messages`).where('exp', '>', '').limit(1).get().catch(() => null)
      if (left && left.empty && td.expClean !== true) await t.ref.set({ expClean: true }, { merge: true }).catch(() => null)
    }
  }
  return { removed, media, scanned }
}
