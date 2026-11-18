import { authAdmin, bearer } from '../_lib/admin.ts'
import { deleteAccount } from '../_lib/delete.ts'

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST' }); return }
  try {
    const user = await authAdmin.verifyIdToken(bearer(req))
    await deleteAccount(user.uid)
    res.json({ ok: true })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message || 'Could not delete the account' })
  }
}
