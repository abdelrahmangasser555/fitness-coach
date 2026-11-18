import { admin, db } from './admin.ts'

/** Data-only FCM message. The service worker reads `data.title/body/url` and shows the notification. */
export async function pushTo(uid: string, payload: { title: string; body: string; url?: string; icon?: string; tag?: string }) {
  if (uid.startsWith('legacy:')) return []
  const qs = await db.collection(`users/${uid}/devices`).get()
  // The app stores devices like every other subcollection doc: `{ value: { token, ua, at, tz }, updatedAt }`.
  // here.now-era rows hold an old Web Push `sub` instead and are skipped.
  const tokens = qs.docs.map((d) => (d.data().value?.token ?? d.data().token) as string | undefined).filter((t): t is string => !!t)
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
