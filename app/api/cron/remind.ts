import { bearer, db } from '../_lib/admin.ts'
import { loadBag } from '../_lib/state.ts'
import { runCronReminders } from '../_lib/engine.ts'
import { purgeExpired } from '../_lib/chat.ts'
import { hasStaleShare, refreshShares } from '../_lib/shares.ts'

const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

export default async function handler(req: any, res: any) {
  const secret = process.env.CRON_SECRET || (process.env.FIRESTORE_EMULATOR_HOST ? 'dev-cron' : '')
  const header = bearer(req)
  const q = new URL(req.url || '', 'http://localhost').searchParams.get('secret')
  if (!secret || (header !== secret && q !== secret)) { res.status(401).json({ error: 'unauthorized' }); return }
  const force = req.query?.force === '1'
  const todayStr = cairoToday()
  const users = await db.collection('users').get()
  const sent: any[] = []
  const shares: any[] = []
  for (const d of users.docs) {
    const data = d.data()
    const p = data.profile
    const together = !!(p?.couple?.code || p?.family?.code || p?.groups?.length)
    try {
      if (p?.reminders?.enabled) {
        const r = await runCronReminders(d.id, data, { force })
        if (r.sent?.length) sent.push({ u: d.id.slice(0, 8), sent: r.sent.map((x: { k: string }) => x.k) })
      }
      // Roll shares over to the new day at most once per Cairo day per user, instead of checking every 15 minutes.
      if (together && (force || data.shareRefreshedDate !== todayStr)) {
        const stale = await hasStaleShare(p, data.code).catch(() => false)
        if (stale) {
          const bag = await loadBag(d.id, { root: data, cols: ['days', 'snaps', 'plans', 'sessions'] })
          const r = await refreshShares(bag, { onlyStale: true })
          if (r.refreshed.length) shares.push({ u: d.id.slice(0, 8), refreshed: r.refreshed })
        }
        await d.ref.set({ shareRefreshedDate: todayStr }, { merge: true }).catch(() => null)
      }
    } catch (e) { sent.push({ u: d.id.slice(0, 8), error: (e as Error).message }) }
  }
  const now = new Date()
  const expired = (force || now.getUTCMinutes() < 15)
    ? await purgeExpired(now.toISOString(), 400, { fullSweep: now.getUTCHours() === 3 }).catch((e) => ({ error: (e as Error).message }))
    : { skipped: 'hourly' }
  res.json({ ok: true, users: users.size, sent, shares, expired })
}
