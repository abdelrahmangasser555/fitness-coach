import { admin, db } from './admin.ts'

/** Data-only FCM message. The service worker reads `data.title/body/url` and shows the notification. */
export async function pushTo(uid: string, payload: { title: string; body: string; url?: string; icon?: string; tag?: string }) {
  if (uid.startsWith('legacy:')) return []
  const qs = await db.collection(`users/${uid}/devices`).get()
  const tokens = qs.docs.map((d) => d.data().token).filter((t): t is string => !!t)
  if (!tokens.length) return []
  try {
    const res = await admin.messaging().sendEachForMulticast({
      tokens,
      data: {
        title: payload.title,
        body: payload.body,
        url: payload.url || '#/today',
        icon: payload.icon || 'icons/n-today.png',
        tag: payload.tag || payload.url || 'fc',
      },
    })
    return res.responses.map((r, i) => ({ ok: r.success, token: tokens[i], error: r.error?.code }))
  } catch (e) {
    return [{ ok: false, error: (e as Error).message }]
  }
}
