import { authAdmin, bearer, readBody } from '../_lib/admin.ts'
import { canAccess } from '../_lib/media-access.ts'
import { signGet } from '../_lib/media.ts'

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return }
  try {
    const user = await authAdmin.verifyIdToken(bearer(req))
    const body = await readBody(req)
    const keys = Array.isArray(body.keys) ? body.keys.map(String).slice(0, 40) : []
    const allowed: string[] = []
    for (const key of keys) if (await canAccess(user.uid, key, false)) allowed.push(key)
    const urls = await signGet(allowed)
    res.json({ urls })
  } catch (e) {
    res.status(401).json({ error: (e as Error).message || 'unauthorized' })
  }
}
