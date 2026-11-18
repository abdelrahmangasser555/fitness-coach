// Named workouts (templates) and sharing them by link.
// Templates live in the user's own store under `ex:templates`.
// A shared workout is one Firestore document with an unguessable id. The link carries that id and nothing else:
// no name, no account, no photos. Anyone signed in who has the link can import it.
import { collection, doc, getDoc, setDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import { store } from './store'
import { uid } from './model'
import { EXERCISES, TK, type CustomExercise, type Place, type TemplateItem, type WorkoutTemplate } from './training'
export interface SharedWorkout { v: 1; name: string; place: Place; items: TemplateItem[]; sharedAt: string }

export const templates = () => store.get<WorkoutTemplate[]>(TK.templates) ?? []
export async function saveTemplate(t: WorkoutTemplate) {
  await store.update<WorkoutTemplate[]>(TK.templates, (xs) => { const l = xs ?? []; return l.some((x) => x.id === t.id) ? l.map((x) => (x.id === t.id ? t : x)) : [...l, t] })
}
export async function deleteTemplate(id: string) { await store.update<WorkoutTemplate[]>(TK.templates, (xs) => (xs ?? []).filter((x) => x.id !== id)) }
export function newTemplate(name: string, place: Place, items: TemplateItem[] = []): WorkoutTemplate {
  const now = new Date().toISOString(); return { id: 't-' + uid(), name: name.trim() || 'My workout', place, items, createdAt: now, updatedAt: now }
}

export const shareUrl = (token: string) => `${location.origin}${location.pathname}#/w/${token}`
/** Publish (or re-use) the share record for a template; returns the link. */
export async function shareTemplate(t: WorkoutTemplate): Promise<string> {
  const sig = JSON.stringify([t.name, t.place, t.items])
  if (t.share && localStorage.getItem(`fc.share.${t.id}`) === sig) return shareUrl(t.share)
  const payload: SharedWorkout = { v: 1, name: t.name, place: t.place, items: t.items, sharedAt: new Date().toISOString() }
  const ref = doc(collection(db, 'workouts'))
  await setDoc(ref, { ...payload, ownerUid: auth.currentUser?.uid || null })
  const token = `wk_${ref.id}`
  localStorage.setItem(`fc.share.${t.id}`, sig)
  await saveTemplate({ ...t, share: token })
  return shareUrl(token)
}
/** Web Share sheet on phones, copy-to-clipboard elsewhere. Returns what happened. */
export async function shareLink(url: string, name: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const data = { title: name, text: `Try my workout “${name}” on Fitness Coach`, url }
  if (navigator.share) { try { await navigator.share(data); return 'shared' } catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled' } }
  try { await navigator.clipboard.writeText(url); return 'copied' } catch { /* fall through */ }
  try { const ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok ? 'copied' : 'failed' } catch { return 'failed' }
}

export const validToken = (t: string) => /^wk_[A-Za-z0-9]{8,}$/.test(t)
export async function fetchShared(token: string): Promise<SharedWorkout> {
  if (!validToken(token)) throw new Error('That workout link looks incomplete')
  const snap = await getDoc(doc(db, 'workouts', token.slice(3)))
  if (!snap.exists()) throw new Error('This shared workout no longer exists')
  const v = snap.data() as SharedWorkout
  if (!Array.isArray(v?.items)) throw new Error('That link isn’t a workout')
  return v
}
/** Import into the signed-in account: adds the template (once per link) and any exercises the user doesn't have. */
export async function importShared(token: string): Promise<{ template: WorkoutTemplate; existed: boolean }> {
  const from = token.startsWith('wk_') ? token : token.split('~')[0]
  const have = templates().find((t) => t.imported?.from === from || t.share === token)
  if (have) return { template: have, existed: true }
  const w = await fetchShared(token)
  const items = w.items.slice(0, 40).map((i) => ({ ...i, name: String(i.name).slice(0, 60), sets: Math.min(12, Math.max(1, +i.sets || 3)) }))
  const foreign = items.filter((i) => !EXERCISES[i.id])
  if (foreign.length) await store.update<CustomExercise[]>(TK.custom, (xs) => { const l = xs ?? []; const add = foreign.filter((i) => !l.some((c) => c.id === i.id)).map((i): CustomExercise => ({ id: i.id, name: i.name, kind: i.kind, cat: i.cat, video: i.video, sets: i.sets, reps: i.reps, sec: i.sec, min: i.min, rest: i.rest ?? 60, cue: i.cue, createdAt: new Date().toISOString() })); return [...l, ...add] })
  const t = { ...newTemplate(w.name, w.place === 'gym' ? 'gym' : 'inside', items), imported: { from, at: new Date().toISOString() } }
  await saveTemplate(t)
  return { template: t, existed: false }
}
export const PENDING = 'fc.pendingWorkout'
