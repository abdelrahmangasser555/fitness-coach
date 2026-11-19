import { bearer, db } from '../_lib/admin.ts'
import { loadBag } from '../_lib/state.ts'
import { runReminders } from '../_lib/engine.ts'
import { purgeExpired } from '../_lib/chat.ts'
import { hasStaleShare, refreshShares } from '../_lib/shares.ts'

export default async function handler(req: any, res: any) {
  const secret = process.env.CRON_SECRET || (process.env.FIRESTORE_EMULATOR_HOST ? 'dev-cron' : '')
  const header = bearer(req)
  const q = new URL(req.url || '', 'http://localhost').searchParams.get('secret')
  if (!secret || (header !== secret && q !== secret)) { res.status(401).json({ error: 'unauthorized' }); return }
  const users = await db.collection('users').get()
  const sent: any[] = []
  const shares: any[] = []
  for (const d of users.docs) {
    const p = d.data().profile
    const together = !!(p?.couple?.code || p?.family?.code || p?.groups?.length)
    if (!p?.reminders?.enabled && !(together && await hasStaleShare(p, d.data().code).catch(() => false))) continue
    try {
      const bag = await loadBag(d.id)
      if (p?.reminders?.enabled) {
        const r = await runReminders(bag, { force: req.query?.force === '1' })
        if (r.sent?.length) sent.push({ u: d.id.slice(0, 8), sent: r.sent.map((x: { k: string }) => x.k) })
      }
      // roll shares over to the new day even if that user hasn't opened the app today
      if (together) { const r = await refreshShares(bag, { onlyStale: true }); if (r.refreshed.length) shares.push({ u: d.id.slice(0, 8), refreshed: r.refreshed }) }
    } catch (e) { sent.push({ u: d.id.slice(0, 8), error: (e as Error).message }) }
  }
  const expired = await purgeExpired().catch((e) => ({ error: (e as Error).message }))
  res.json({ ok: true, users: users.size, sent, shares, expired })
}
