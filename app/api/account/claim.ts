import { authAdmin, bearer, readBody } from '../_lib/admin.ts'
import { claimLegacy } from '../_lib/delete.ts'

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return }
  try {
    const user = await authAdmin.verifyIdToken(bearer(req))
    const body = await readBody(req)
    const syncId = String(body.syncId || '')
    if (!/^FIT-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/.test(syncId)) {
      res.status(400).json({ error: 'That Sync ID doesn’t look right.' }); return
    }
    const out = await claimLegacy(user.uid, syncId)
    if (out.error) { res.status(404).json(out); return }
    res.json(out)
  } catch (e) {
    res.status(400).json({ error: (e as Error).message || 'Could not claim that Sync ID' })
  }
}
