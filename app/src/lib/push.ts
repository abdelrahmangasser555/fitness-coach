import { store } from './store'
import { K, type DayLog, type LocDay, type Profile, today, nowHM } from './model'
import { currentLoc, reminderPlan, type Patterns } from './logic'
import { streaksNow } from './live'

export const VAPID_PUBLIC = 'BIF_ZHPM-jBxRqt2ii7dYbGiPJ_tSPGk2-p5vrdAGu4zjegbBHaOaEiX3N3rClwfolqBTjuaClEzyzoafeffQFE'

function b64u(s: string) {
  const p = '='.repeat((4 - (s.length % 4)) % 4)
  const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}
export function pushSupport() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone
  return { supported: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, ios, standalone: !!standalone, permission: 'Notification' in window ? Notification.permission : 'denied' }
}
export async function enablePush(): Promise<string> {
  const s = pushSupport()
  if (s.ios && !s.standalone) return 'On iPhone, add the app to your Home Screen first (Share → Add to Home Screen), then enable notifications from there.'
  if (!s.supported) return 'This browser does not support push notifications.'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'Notifications were not allowed. You can enable them in your browser settings.'
  localStorage.removeItem('fc.push.off')
  await subscribeFresh(true)
  return 'ok'
}
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => { if (!a) return false; const x = new Uint8Array(a); return x.length === b.length && x.every((v, i) => v === b[i]) }
/** Subscribe with the current VAPID key. An old subscription made with a rotated key is dropped and replaced. */
async function subscribeFresh(force = false) {
  const reg = await navigator.serviceWorker.ready
  const key = b64u(VAPID_PUBLIC)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub.options?.applicationServerKey, key)) { await sub.unsubscribe().catch(() => {}); sub = null }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource })
  const json = sub.toJSON()
  const have = store.get<{ sub?: { endpoint?: string } }>(K.push(store.device))
  if (force || have?.sub?.endpoint !== json.endpoint) await store.put(K.push(store.device), { sub: json, ua: navigator.userAgent.slice(0, 160), at: new Date().toISOString(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone })
}
/** On startup: if notifications are already allowed, make sure this device has a live subscription for the current key. */
export async function ensurePush() {
  try {
    const s = pushSupport(); if (!s.supported || s.permission !== 'granted' || (s.ios && !s.standalone)) return
    if (localStorage.getItem('fc.push.off') === '1') return
    await subscribeFresh(false)
  } catch { /* offline or blocked: try next launch */ }
}
export async function disablePush() {
  localStorage.setItem('fc.push.off', '1')
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  await sub?.unsubscribe()
  await store.put(K.push(store.device), null)
}
export async function localNotify(title: string, body: string, url: string, icon = 'icons/n-today.png') {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false
  const reg = await navigator.serviceWorker.ready
  await reg.showNotification(title, { body, icon, badge: 'icons/badge-96.png', data: { url }, tag: url } as NotificationOptions)
  return true
}

/** While the app is open, fire any due reminders locally (push from the coach job covers the closed-app case). */
export async function checkLocalReminders(p: Profile | undefined) {
  if (!p?.reminders?.enabled) return
  const d = today(); const t = nowHM()
  const fired = JSON.parse(localStorage.getItem('fc.fired') || '{}') as Record<string, string>
  const due = (key: string, at: string) => at <= t && fired[key] !== d
  const day = store.get<DayLog>(K.day(d))
  const body = store.get<{ photos: string[] }>(K.body(d))
  const plan = reminderPlan(p.reminders, store.get<Patterns>(K.patterns), d)
  const st = streaksNow(p)
  const here = currentLoc(store.get<LocDay>(K.loc(d)))?.state
  const trained = !!(day?.workouts?.length || day?.gym?.length)
  // with a learned routine, the gym nudge only fires while you're home (your gym is 5 min away)
  const gymOk = plan.source === 'fixed' || here === 'home'
  const jobs: [string, string, boolean, string, string, string][] = [
    ['photo', plan.photo, !body?.photos?.length, 'Daily snap', st.snap.days ? `Keep your ${st.snap.days}-day snap streak going. 10 seconds.` : 'Snap today’s progress photo, it takes 10 seconds.', '#/progress?photo=1'],
    ['workout', plan.workout, !trained && gymOk, st.gym.atRisk ? 'Gym streak at risk 🔥' : 'Time to train', st.gym.atRisk ? `Train today or your ${st.gym.days}-day gym streak resets.` : plan.source === 'patterns' ? 'You’re usually free now. Tap Start training, insha Allah.' : 'Your session for today is ready. Even 20 minutes counts.', '#/today?train=1'],
    ['streak', plan.streakCheck, (st.snap.atRisk && !body?.photos?.length) || (st.gym.atRisk && !trained), 'Streak at risk', st.gym.atRisk && !trained ? `Your ${st.gym.days}-day gym streak ends tonight. A quick session still counts.` : `Your ${st.snap.days}-day snap streak ends at midnight. One photo saves it.`, st.gym.atRisk && !trained ? '#/today?train=1' : '#/progress?photo=1'],
    ...p.reminders.meals.map((m, i) => [`meal${i}`, m, true, 'Log your meals', 'What did you eat? Just snap it.', '#/food?add=1'] as [string, string, boolean, string, string, string]),
  ]
  for (const [k, at, need, title, msg, url] of jobs) {
    if (need && due(k, at)) {
      const icon = k === 'photo' ? 'icons/n-photo-checkin.png' : k === 'workout' || k === 'streak' ? 'icons/n-workout.png' : 'icons/n-food.png'
      if (await localNotify(title, msg, url, icon)) { fired[k] = d }
    }
  }
  localStorage.setItem('fc.fired', JSON.stringify(fired))
}
