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
    let muted = 0
    for (const id of others) {
      // a muted chat never pushes: the recipient keeps the thread id in profile.mutedThreads
      if (await isMuted(id, threadId)) { muted++; continue }
      results.push(...await pushTo(id, { title, body: text, url, tag: String(body.type || 'message') }))
    }
    res.json({ pushed: results.filter((r) => r.ok).length, recipients: others.length, muted })
  } catch (e) {
    res.status(401).json({ error: (e as Error).message || 'unauthorized' })
  }
}

async function isMuted(uid: string, threadId: string) {
  const p = (await db.doc(`users/${uid}`).get().catch(() => null))?.data()?.profile
  return Array.isArray(p?.mutedThreads) && p.mutedThreads.includes(threadId)
}
