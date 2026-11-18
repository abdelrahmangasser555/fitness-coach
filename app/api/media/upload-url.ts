import { authAdmin, bearer, readBody } from '../_lib/admin.ts'
import { canAccess } from '../_lib/media-access.ts'
import { MAX_BYTES, presignPut, validKey } from '../_lib/media.ts'

const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/aac', 'application/octet-stream'])

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return }
  try {
    const user = await authAdmin.verifyIdToken(bearer(req))
    const body = await readBody(req)
    const key = String(body.key || '')
    const contentType = String(body.contentType || 'application/octet-stream')
    const contentLength = Number(body.contentLength || 0)
    if (!validKey(key)) { res.status(400).json({ error: 'That file path is not allowed' }); return }
    if (!TYPES.has(contentType)) { res.status(400).json({ error: 'That file type is not allowed' }); return }
    if (!contentLength || contentLength > MAX_BYTES) { res.status(400).json({ error: 'That file is too large' }); return }
    if (!(await canAccess(user.uid, key, true))) { res.status(403).json({ error: 'You cannot upload there' }); return }
    res.json(await presignPut(key, contentType, contentLength))
  } catch (e) {
    res.status(401).json({ error: (e as Error).message || 'unauthorized' })
  }
}
