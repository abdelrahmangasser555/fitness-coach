// Chat actions that need the server: deleting my own message together with its media in S3.
//   POST /api/chat  { op: 'delete', threadId, msgId }   (Bearer Firebase ID token)
// Only the sender can delete. The message doc becomes a placeholder (text and media removed, deletedAt set)
// so the other person sees "Deleted (time)". Memories are separate docs and are never touched here.
import { authAdmin, bearer, db, readBody } from './_lib/admin.ts'
import { deleteKeys } from './_lib/media.ts'
import { mediaKeys, placeholder } from './_lib/chat.ts'

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return }
  let user
  try { user = await authAdmin.verifyIdToken(bearer(req)) } catch { res.status(401).json({ error: 'unauthorized' }); return }
  try {
    const body = await readBody(req)
    const threadId = String(body.threadId || ''); const msgId = String(body.msgId || '')
    if (body.op !== 'delete' || !/^DM_[A-Za-z0-9]+_[A-Za-z0-9]+$/.test(threadId) || !/^[A-Za-z0-9-]{1,40}$/.test(msgId)) { res.status(400).json({ error: 'bad request' }); return }
    const thread = await db.doc(`threads/${threadId}`).get()
    if (!thread.exists || !(thread.data()?.memberUids || []).includes(user.uid)) { res.status(403).json({ error: 'not a member of that thread' }); return }
    const ref = db.doc(`threads/${threadId}/messages/${msgId}`)
    const snap = await ref.get()
    if (!snap.exists) { res.status(404).json({ error: 'no such message' }); return }
    const m = snap.data() as Record<string, any>
    if (m.uid !== user.uid) { res.status(403).json({ error: 'you can only delete your own messages' }); return }
    if (m.deletedAt) { res.json({ ok: true, already: true }); return }
    const keys = mediaKeys(threadId, m)
    const removed = keys.length ? await deleteKeys(keys).catch(() => 0) : 0
    const at = new Date().toISOString()
    await ref.set(placeholder(m, at))
    res.json({ ok: true, deletedAt: at, media: removed })
  } catch (e) {
    res.status(500).json({ error: (e as Error).message || 'failed' })
  }
}
