// Emulator-only helper so Playwright can exercise “Continue with Google” without a popup.
import { authAdmin } from '../_lib/admin.ts'
import { readBody } from '../_lib/admin.ts'

export default async function handler(req: any, res: any) {
  if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) { res.status(404).json({ error: 'not found' }); return }
  const body = await readBody(req)
  const email = String(body.email || `google.${Date.now()}@example.com`)
  const name = String(body.name || 'Google User')
  let user
  try { user = await authAdmin.getUserByEmail(email) } catch { user = await authAdmin.createUser({ email, displayName: name, emailVerified: true }) }
  const token = await authAdmin.createCustomToken(user.uid)
  res.json({ token, uid: user.uid, email })
}
