import { bearer, coachToken, readBody } from '../_lib/admin.ts'
import { dispatch } from '../_lib/engine.ts'
import { loadBag, resolveId } from '../_lib/state.ts'

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') { res.status(204).end(); return }
  if (!coachToken() || bearer(req) !== coachToken()) { res.status(401).json({ error: 'unauthorized' }); return }
  try {
    const body = await readBody(req)
    const cmd = String(req.query?.cmd || body.cmd || '')
    if (!cmd) { res.status(400).json({ error: 'missing command' }); return }
    const user = body.user as string | undefined
    const sid = body.sid as string | undefined
    const solo = ['tick', 'users-scan', 'pending-deletions', 'deletion-done'].includes(cmd) || (cmd === 'exercises' && !user && !sid)
    const bag = solo ? null : await loadBag(await resolveId({ user, sid }))
    const out = await dispatch(cmd, bag, (body.args as string[]) || [], (body.flags as Record<string, string | boolean>) || {}, { mark: body.mark as string[] | undefined })
    res.status(200).json(out ?? { ok: true })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message || 'coach command failed' })
  }
}
