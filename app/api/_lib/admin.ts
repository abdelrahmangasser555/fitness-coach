// Firebase Admin for /api. Emulators when FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST are set.
import admin from 'firebase-admin'

const g = globalThis as unknown as { __fcAdmin?: boolean }
if (!g.__fcAdmin) {
  const emu = !!(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!emu && raw) {
    const sa = JSON.parse(raw) as { project_id: string; client_email: string; private_key: string }
    admin.initializeApp({ credential: admin.credential.cert({ projectId: sa.project_id, clientEmail: sa.client_email, privateKey: sa.private_key }), projectId: sa.project_id })
  } else {
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || (emu ? 'demo-fitness-coach' : 'shining-sol-392312')
    admin.initializeApp({ projectId })
  }
  g.__fcAdmin = true
}

export { admin }
export const db = admin.firestore()
export const authAdmin = admin.auth()

export function coachToken() {
  if (process.env.COACH_API_TOKEN) return process.env.COACH_API_TOKEN
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) return 'dev-coach-token'
  return ''
}

export async function readBody(req: { body?: unknown; [k: string]: unknown }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>
  if (typeof req.body === 'string' && req.body) return JSON.parse(req.body)
  const chunks: Buffer[] = []
  for await (const c of req as unknown as AsyncIterable<Buffer>) chunks.push(Buffer.from(c))
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

export function bearer(req: { headers?: Record<string, string | string[] | undefined> }) {
  const h = req.headers?.authorization || req.headers?.Authorization
  const v = Array.isArray(h) ? h[0] : h || ''
  return v.replace(/^Bearer\s+/i, '')
}
