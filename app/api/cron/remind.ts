import { bearer, db } from '../_lib/admin.ts'
import { loadBag } from '../_lib/state.ts'
import { runReminders } from '../_lib/engine.ts'
import { purgeExpired } from '../_lib/chat.ts'

export default async function handler(req: any, res: any) {
  const secret = process.env.CRON_SECRET || (process.env.FIRESTORE_EMULATOR_HOST ? 'dev-cron' : '')
  const header = bearer(req)
  const q = new URL(req.url || '', 'http://localhost').searchParams.get('secret')
  if (!secret || (header !== secret && q !== secret)) { res.status(401).json({ error: 'unauthorized' }); return }
  const users = await db.collection('users').get()
  const sent: any[] = []
  for (const d of users.docs) {
    if (!d.data().profile?.reminders?.enabled) continue
    try {
      const bag = await loadBag(d.id)
      const r = await runReminders(bag, { force: req.query?.force === '1' })
      if (r.sent?.length) sent.push({ u: d.id.slice(0, 8), sent: r.sent.map((x: { k: string }) => x.k) })
    } catch (e) { sent.push({ u: d.id.slice(0, 8), error: (e as Error).message }) }
  }
  const expired = await purgeExpired().catch((e) => ({ error: (e as Error).message }))
  res.json({ ok: true, users: users.size, sent, expired })
}
