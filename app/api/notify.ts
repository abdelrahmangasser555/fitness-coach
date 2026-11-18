import { bearer, db, readBody } from './_lib/admin.ts'
import { authAdmin } from './_lib/admin.ts'
import { pushTo } from './_lib/push.ts'

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return }
  try {
    const token = bearer(req)
    const user = await authAdmin.verifyIdToken(token)
    const body = await readBody(req)
    const threadId = String(body.threadId || '')
    const thread = await db.doc(`threads/${threadId}`).get()
    if (!thread.exists || !(thread.data()?.memberUids || []).includes(user.uid)) { res.status(403).json({ error: 'not a member of that thread' }); return }
    const others = (thread.data()?.memberUids as string[]).filter((id) => id !== user.uid && !id.startsWith('legacy:'))
    const title = String(body.title || 'Fitness Coach')
    const text = String(body.body || '')
    const url = String(body.url || '#/today')
    const results: any[] = []
    for (const id of others) results.push(...await pushTo(id, { title, body: text, url, tag: String(body.type || 'message') }))
    res.json({ pushed: results.filter((r) => r.ok).length, recipients: others.length })
  } catch (e) {
    res.status(401).json({ error: (e as Error).message || 'unauthorized' })
  }
}
