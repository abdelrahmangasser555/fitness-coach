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
    let muted = 0; let active = 0
    for (const id of others) {
      // a muted chat never pushes: the recipient keeps the thread id in profile.mutedThreads
      if (await isMuted(id, threadId)) { muted++; continue }
      // they have this chat open right now (presence heartbeat): the message is on their screen already
      if (await isViewing(id, threadId)) { active++; continue }
      // one notification per chat (a new message replaces the last one from the same chat, like WhatsApp)
      results.push(...await pushTo(id, { title, body: text, url, tag: `${String(body.type || 'message')}:${threadId}` }))
    }
    res.json({ pushed: results.filter((r) => r.ok).length, recipients: others.length, muted, active })
  } catch (e) {
    res.status(401).json({ error: (e as Error).message || 'unauthorized' })
  }
}

async function isMuted(uid: string, threadId: string) {
  const p = (await db.doc(`users/${uid}`).get().catch(() => null))?.data()?.profile
  return Array.isArray(p?.mutedThreads) && p.mutedThreads.includes(threadId)
}

/** Presence doc (threads/{id}/presence/{code}) says this member has the chat open, stamped < 50 s ago by the server. */
const VIEWING_MS = 50_000
async function isViewing(uid: string, threadId: string) {
  const qs = await db.collection(`threads/${threadId}/presence`).where('uid', '==', uid).limit(2).get().catch(() => null)
  return !!qs?.docs.some((d) => { const v = d.data(); const at = v.at?.toMillis?.() ?? 0; return v.viewing === true && Date.now() - at < VIEWING_MS })
}
