// Shared spaces (card, inbox, couple, family, group, chat) on Firestore.
// The screens still see a key/value `entries` map. Listeners keep it live, so a kiss or a
// training ring shows up without waiting for a poll. Membership is enforced by security rules.
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Unsubscribe } from 'firebase/firestore'
import { auth, db, idToken } from './firebase'
import { signedUrl, sniff, uploadMedia } from './media-store'
import { canonCode } from './crypto'
import { store } from './store'

export type SpaceKind = 'card' | 'inbox' | 'couple' | 'family' | 'group' | 'thread'
export type Space = {
  id: string
  label: string
  secret: string
  kind: SpaceKind
  docId: string
  entries: Record<string, { v: unknown; t: string }>
  top: string
  ready: Promise<void>
  reload: () => Promise<void>
  /** Restart listeners that were refused (e.g. before the thread existed or before we joined). */
  resub: () => void
}

/** Firestore rejects `undefined` fields. Drop them, including nested ones, before every write. */
function docData(v: object): Record<string, unknown> {
  const walk = (val: unknown): unknown => {
    if (Array.isArray(val)) return val.filter((x) => x !== undefined).map(walk)
    if (val && typeof val === 'object') {
      const o: Record<string, unknown> = {}
      for (const [k, x] of Object.entries(val as object)) if (x !== undefined) o[k] = walk(x)
      return o
    }
    return val
  }
  return walk(v) as Record<string, unknown>
}

const spaces = new Map<string, Space>()
let onChange = () => {}
export function bindSpaceEmit(fn: () => void) { onChange = fn }
const emit = () => onChange()

export function classify(label: string, secret: string): { kind: SpaceKind; docId: string } {
  const c = canonCode(secret)
  if (label === 'card') return { kind: 'card', docId: c }
  if (label === 'inbox') return { kind: 'inbox', docId: c }
  if (label === 'group') return { kind: 'group', docId: c }
  if (label === 'dm') {
    const rest = c.startsWith('DM') ? c.slice(2) : c
    return { kind: 'thread', docId: `DM_${rest.slice(0, 12)}_${rest.slice(12)}` }
  }
  if (c.startsWith('FAM')) return { kind: 'family', docId: c }
  const rest = c.startsWith('COUPLE') ? c.slice(6) : c
  return { kind: 'couple', docId: `${rest.slice(0, 12)}_${rest.slice(12)}` }
}

function parentRef(sp: Space) {
  const col = { card: 'cards', inbox: 'inboxes', couple: 'couples', family: 'families', group: 'groups', thread: 'threads' }[sp.kind]
  return doc(db, col, sp.docId)
}
function strip(data: Record<string, unknown> | undefined) {
  if (!data || data.deleted) return null
  const { uid: _u, deleted: _d, canon: _c, fromUid: _f, updatedAt: _a, ...rest } = data
  return rest
}
const now = () => new Date().toISOString()
const me = () => auth.currentUser?.uid || ''

function setEntry(sp: Space, k: string, v: unknown, t = now()) {
  if (v == null && !(k in sp.entries)) { delete sp.entries[k]; return }
  sp.entries[k] = { v, t }
  if (t > sp.top) sp.top = t
}

async function cardUid(canon: string) {
  const s = await getDoc(doc(db, 'cards', canon))
  return s.exists() ? (s.data().uid as string) : null
}

export function spaceSync(label: string, secret: string) { return spaces.get(`${label}:${canonCode(secret)}`) }

const COL = { card: 'cards', inbox: 'inboxes', couple: 'couples', family: 'families', group: 'groups', thread: 'threads' } as const
function subcol(sp: Space, name: string) { return collection(db, COL[sp.kind], sp.docId, name) }

export async function space(label: string, secret: string): Promise<Space> {
  const id = `${label}:${canonCode(secret)}`
  const have = spaces.get(id)
  if (have) return have
  const { kind, docId } = classify(label, secret)
  let ready!: () => void
  const sp: Space = { id, label, secret, kind, docId, entries: {}, top: '', ready: new Promise<void>((r) => { ready = r }), reload: async () => { await sp.ready }, resub: () => {} }
  spaces.set(id, sp)
  let pending = kind === 'thread' ? 7 : kind === 'family' || kind === 'group' ? 3 : kind === 'couple' ? 2 : 1
  const arm = () => { if (pending > 0 && --pending === 0) ready() }
  // A listener that the rules refuse (the thread doc doesn't exist yet, or we haven't joined the
  // family/group yet) dies for good in the Firestore SDK. Keep retrying with backoff, and restart
  // right away after we create or join the space, so replies show up without a reload.
  const restarts: (() => void)[] = []
  const live = (subscribe: (onErr: () => void) => Unsubscribe) => {
    let armed = false; let dead = false; let delay = 1000; let timer: ReturnType<typeof setTimeout> | undefined
    const once = () => { if (!armed) { armed = true; arm() } }
    const start = () => {
      dead = false
      subscribe(() => { once(); dead = true; timer = setTimeout(start, delay); delay = Math.min(delay * 2, 30_000) })
    }
    restarts.push(() => { if (dead) { clearTimeout(timer); delay = 1000; start() } })
    start()
    return once
  }
  sp.resub = () => restarts.forEach((f) => f())
  let seenPresence = false
  const rebuild = (prefix: string, qs: { forEach: (fn: (d: { id: string; data: () => Record<string, unknown> }) => void) => void }, value: (d: Record<string, unknown>, id: string) => unknown, key: (d: Record<string, unknown>, id: string) => string) => {
    for (const k of Object.keys(sp.entries)) if (k.startsWith(prefix)) delete sp.entries[k]
    qs.forEach((d) => setEntry(sp, key(d.data(), d.id), value(d.data(), d.id), (d.data().at as string) || ''))
    emit(); arm()
  }
  if (kind === 'card') {
    live((onErr) => onSnapshot(parentRef(sp), (s) => { setEntry(sp, 'card', s.exists() ? strip(s.data()) : null, s.data()?.at || ''); emit(); arm() }, () => onErr()))
  } else if (kind === 'inbox') {
    live((onErr) => onSnapshot(subcol(sp, 'requests'), (qs) => rebuild('req:', qs, (d) => strip(d), (d, id) => `req:${(d.from as string) || id}`), () => onErr()))
  } else if (kind === 'couple') {
    // the parent doc carries the couple's points system; `exists` tells the app the pair is set up
    live((onErr) => onSnapshot(parentRef(sp), (s) => { setEntry(sp, 'exists', s.exists() || null); setEntry(sp, 'points', s.data()?.points ?? null); emit(); arm() }, () => onErr()))
    live((onErr) => onSnapshot(subcol(sp, 'shares'), (qs) => rebuild('share:', qs, (d) => strip(d), (d, id) => `share:${(d.code as string) || id}`), () => onErr()))
  } else if (kind === 'family' || kind === 'group') {
    live((onErr) => onSnapshot(parentRef(sp), (s) => {
      const d = s.data() || {}
      if (kind === 'family') {
        setEntry(sp, 'meta', s.exists() ? { name: d.name, createdAt: d.createdAt, size: d.size } : null, d.createdAt || '')
        if (s.exists()) setEntry(sp, 'image', d.image ?? null, d.createdAt || '')
      }
      else {
        setEntry(sp, 'meta', s.exists() ? { name: d.name, desc: d.desc || '', tier: d.tier, icon: d.icon, by: d.by, createdAt: d.createdAt, size: d.size } : null, d.createdAt || '')
        if (s.exists()) setEntry(sp, 'image', d.image ?? null, d.createdAt || '')
      }
      setEntry(sp, 'points', s.exists() ? d.points ?? null : null)
      emit(); arm()
    }, () => onErr()))
    live((onErr) => onSnapshot(subcol(sp, 'shares'), (qs) => rebuild('share:', qs, (d) => strip(d), (d, id) => `share:${(d.code as string) || id}`), () => onErr()))
    if (kind === 'group') live((onErr) => onSnapshot(subcol(sp, 'roles'), (qs) => rebuild('role:', qs, (d) => strip(d), (_d, id) => `role:${id}`), () => onErr()))
    else live((onErr) => onSnapshot(subcol(sp, 'memories'), (qs) => rebuild('mem:', qs, (d) => strip(d), (_d, id) => `mem:${id}`), () => onErr()))
  } else {
    // the thread doc carries the chat settings both people share (disappearing messages)
    live((onErr) => onSnapshot(parentRef(sp), (s) => { setEntry(sp, 'cfg', s.exists() ? { disappear: s.data()?.disappear ?? null } : null, s.data()?.disappear?.at || ''); emit(); arm() }, () => onErr()))
    live((onErr) => onSnapshot(subcol(sp, 'messages'), (qs) => rebuild('m:', qs, (d) => strip(d), (_d, id) => `m:${id}`), () => onErr()))
    // emoji reactions: one doc per (message, person), so reacting never edits someone else's message
    live((onErr) => onSnapshot(subcol(sp, 'reactions'), (qs) => rebuild('rx:', qs, (d) => strip(d), (d, id) => `rx:${(d.msg as string) || id.split('__')[0]}:${(d.code as string) || id.split('__')[1]}`), () => onErr()))
    live((onErr) => onSnapshot(subcol(sp, 'reads'), (qs) => {
      for (const k of Object.keys(sp.entries)) if (k.startsWith('read:')) delete sp.entries[k]
      qs.forEach((d) => setEntry(sp, `read:${d.id}`, d.data().at, d.data().at || ''))
      emit(); arm()
    }, () => onErr()))
    live((onErr) => onSnapshot(subcol(sp, 'memories'), (qs) => rebuild('mem:', qs, (d) => strip(d), (_d, id) => `mem:${id}`), () => onErr()))
    live((onErr) => onSnapshot(subcol(sp, 'drive'), (qs) => rebuild('drive:', qs, (d) => strip(d), (_d, id) => `drive:${id}`), () => onErr()))
    // presence: who has this chat open and who is typing. Only changed docs are touched, and `rx` is the local
    // time we heard about it, so "typing…" expires on this device's clock (no cross-device clock skew). The first
    // snapshot (old docs) gets rx 0: a stale "typing" left by a closed app never shows; live typing refreshes every ~3 s.
    live((onErr) => onSnapshot(subcol(sp, 'presence'), (qs) => {
      qs.docChanges().forEach((ch) => {
        const k = `pr:${ch.doc.id}`; const d = ch.doc.data()
        if (ch.type === 'removed') delete sp.entries[k]
        else sp.entries[k] = { v: { code: d.code, viewing: !!d.viewing, typing: !!d.typing, at: (d.at as { toMillis?: () => number } | null)?.toMillis?.() ?? 0, rx: seenPresence ? Date.now() : 0 }, t: '' }
      })
      seenPresence = true
      emit(); arm()
    }, () => onErr()))
  }
  return sp
}

export async function scan() { await Promise.all([...spaces.values()].map((s) => s.ready)) }
export async function rescanSpace(sp: Space) { await sp.ready; await sp.reload() }

export async function putSpace(sp: Space, k: string, v: unknown) {
  const uid = me(); if (!uid) throw new Error('Sign in first')
  if (sp.kind === 'card' && k === 'card') {
    await setDoc(parentRef(sp), docData({ ...(v as object), uid, at: (v as { at?: string })?.at || now() }))
  } else if (sp.kind === 'inbox' && k.startsWith('req:')) {
    const fromPretty = k.slice(4)
    const from = canonCode(fromPretty)
    const cardRef = doc(db, 'cards', from)
    if (!(await getDoc(cardRef)).exists()) {
      const p = store.get<{ name?: string; sex?: 'male' | 'female'; coachName?: string }>('profile')
      await setDoc(cardRef, { code: fromPretty, uid, name: p?.name || 'Me', sex: p?.sex || null, coachName: p?.coachName || null, at: now() })
    }
    const ref = doc(db, 'inboxes', sp.docId, 'requests', from)
    if (v == null) await deleteDoc(ref)
    else await setDoc(ref, docData({ ...(v as object), from: fromPretty, fromUid: uid }))
  } else if (sp.kind === 'couple' && k.startsWith('share:')) {
    await ensureCouple(sp)
    await writeShare(doc(db, 'couples', sp.docId, 'shares', canonCode(k.slice(6))), k.slice(6), v, uid)
  } else if ((sp.kind === 'couple' || sp.kind === 'family' || sp.kind === 'group') && k === 'points') {
    // couple: either partner · family: any member · group: admins only (firestore.rules)
    if (sp.kind === 'couple') await ensureCouple(sp)
    await updateDoc(parentRef(sp), { points: docData(v as object) })
  } else if ((sp.kind === 'family' || sp.kind === 'group') && k === 'meta') {
    await writeMeta(sp, v as Record<string, unknown>, uid)
  } else if ((sp.kind === 'group' || sp.kind === 'family') && k === 'image') {
    await updateDoc(parentRef(sp), { image: v ?? null })
  } else if ((sp.kind === 'family' || sp.kind === 'group') && k.startsWith('share:')) {
    await writeMemberShare(sp, k.slice(6), v, uid)
  } else if (sp.kind === 'group' && k.startsWith('role:')) {
    await writeRole(sp, k.slice(5), v as Record<string, unknown> | null, uid)
  } else if (sp.kind === 'thread' && k.startsWith('pr:')) {
    // my presence in this chat (ephemeral): viewing / typing, stamped with the server clock
    if (!sp.entries.cfg?.v) await ensureThread(sp)
    const v2 = v as { viewing?: boolean; typing?: boolean; code: string }
    await setDoc(doc(db, 'threads', sp.docId, 'presence', k.slice(3)), { uid, code: v2.code, viewing: !!v2.viewing, typing: !!v2.typing, at: serverTimestamp() })
    return
  } else if (sp.kind === 'thread' && (k.startsWith('m:') || k.startsWith('mem:') || k.startsWith('read:') || k.startsWith('rx:') || k === 'cfg')) {
    await ensureThread(sp)
    if (k.startsWith('read:')) await setDoc(doc(db, 'threads', sp.docId, 'reads', k.slice(5)), { at: v, uid })
    else if (k === 'cfg') await updateDoc(parentRef(sp), { disappear: (v as { disappear?: unknown } | null)?.disappear ?? null })
    else if (k.startsWith('rx:')) {
      const [msg, code] = k.slice(3).split(':')
      const ref = doc(db, 'threads', sp.docId, 'reactions', `${msg}__${code}`)
      if (v == null) await deleteDoc(ref); else await setDoc(ref, docData({ ...(v as object), msg, code, uid }))
    } else if (k.startsWith('m:')) {
      const ref = doc(db, 'threads', sp.docId, 'messages', k.slice(2))
      // null removes my own message for good (a disappearing message that ran out); rules allow only the sender
      if (v == null) { await deleteDoc(ref); delete sp.entries[k]; emit(); return }
      await setDoc(ref, docData({ ...(v as object), uid }))
      // "Deleted" placeholders and chat events never push
      if (!(v as { deletedAt?: string }).deletedAt && (v as { kind?: string }).kind !== 'event') void notify(sp, v)
    } else await writeMemory(doc(db, 'threads', sp.docId, 'memories', k.slice(4)), v, uid)
  } else if (sp.kind === 'family' && k.startsWith('mem:')) {
    await writeMemory(doc(db, 'families', sp.docId, 'memories', k.slice(4)), v, uid)
  } else if (k.startsWith('drive:')) {
    return
  } else {
    throw new Error(`Cannot save ${k}`)
  }
  setEntry(sp, k, v)
  emit()
}

async function writeShare(ref: ReturnType<typeof doc>, codePretty: string, v: unknown, uid: string) {
  const canon = canonCode(codePretty)
  if (v == null) await setDoc(ref, { deleted: true, uid, code: codePretty, canon, at: now() })
  else await setDoc(ref, docData({ ...(v as object), uid, code: codePretty, canon, deleted: false }) as Record<string, unknown>)
}

async function ensureCouple(sp: Space) {
  const ref = parentRef(sp)
  if ((await getDoc(ref)).exists()) return
  const [a, b] = sp.docId.split('_')
  const uids = [await cardUid(a), await cardUid(b)].filter(Boolean) as string[]
  if (uids.length !== 2 || !uids.includes(me())) throw new Error('Ask them to open the app once so their card is published, then try again.')
  const pts = store.get<{ couple?: { points?: object } }>('profile')?.couple?.points
  await setDoc(ref, docData({ codes: [a, b], memberUids: uids, createdAt: now(), ...(pts ? { points: pts } : {}) }))
  sp.resub()
}

async function ensureThread(sp: Space) {
  const ref = parentRef(sp)
  if ((await getDoc(ref)).exists()) return
  const parts = sp.docId.split('_').slice(1)
  const uids = [await cardUid(parts[0]), await cardUid(parts[1])].filter(Boolean) as string[]
  if (uids.length < 2 || !uids.includes(me())) throw new Error('Their card isn’t published yet. Ask them to open the app, then try again.')
  await setDoc(ref, { memberUids: uids, codes: parts, kind: 'dm', createdAt: now() })
  sp.resub()
}

async function writeMeta(sp: Space, v: Record<string, unknown>, uid: string) {
  const ref = parentRef(sp)
  const cur = await getDoc(ref)
  if (!cur.exists()) {
    const base = {
      name: v.name, desc: v.desc || '', tier: v.tier || 'C', icon: v.icon || 'squad', by: v.by || '',
      createdAt: v.createdAt || now(), ownerUid: uid, memberUids: [uid], adminUids: [uid], kickedUids: [], size: 1,
      ...(v.points ? { points: docData(v.points as object) } : {}),
    }
    await setDoc(ref, sp.kind === 'family' ? { name: v.name, createdAt: v.createdAt || now(), ownerUid: uid, memberUids: [uid], kickedUids: [], size: 1, ...(v.points ? { points: docData(v.points as object) } : {}) } : base)
    sp.resub()
    return
  }
  const patch: Record<string, unknown> = {}
  for (const f of ['name', 'desc', 'tier', 'icon', 'by'] as const) if (v[f] !== undefined) patch[f] = v[f]
  if (Object.keys(patch).length) await updateDoc(ref, patch)
}

async function writeMemberShare(sp: Space, codePretty: string, v: unknown, uid: string) {
  const col = sp.kind === 'family' ? 'families' : 'groups'
  const parent = doc(db, col, sp.docId)
  const snap = await getDoc(parent)
  if (!snap.exists()) throw new Error(sp.kind === 'family' ? 'No family found with that code.' : 'No group found with that code.')
  const members: string[] = snap.data().memberUids || []
  const shareRef = doc(db, col, sp.docId, 'shares', canonCode(codePretty))
  if (v == null) {
    await writeShare(shareRef, codePretty, null, uid)
    if (members.includes(uid)) await updateDoc(parent, { memberUids: arrayRemove(uid), size: Math.max(0, members.length - 1) })
    return
  }
  if (!members.includes(uid)) {
    if ((snap.data().kickedUids || []).includes(uid)) throw new Error('An admin removed you. Ask them to add you back.')
    await updateDoc(parent, { memberUids: arrayUnion(uid), size: members.length + 1 })
    sp.resub()
  }
  await writeShare(shareRef, codePretty, v, uid)
}

async function writeRole(sp: Space, canon: string, v: Record<string, unknown> | null, uid: string) {
  const parent = doc(db, 'groups', sp.docId)
  const snap = await getDoc(parent)
  if (!snap.exists()) throw new Error('No group found with that code.')
  const roleRef = doc(db, 'groups', sp.docId, 'roles', canon)
  if (v == null) return
  const members: string[] = snap.data().memberUids || []
  const outsider = !members.includes(uid) && snap.data().ownerUid !== uid
  // Roles are members-only (rules), so someone joining must be added to the group before reading or writing
  // their own role. An outsider can only ever write their own role, so it's safe to skip the read for them.
  if (outsider) {
    if ((snap.data().kickedUids || []).includes(uid)) throw new Error('An admin removed you. Ask them to add you back.')
    await updateDoc(parent, { memberUids: arrayUnion(uid), size: members.length + 1 })
    sp.resub()
  }
  const prev = outsider ? null : await getDoc(roleRef)
  const targetUid = (prev?.data()?.uid as string) || uid
  await setDoc(roleRef, docData({ ...v, uid: targetUid, canon, at: v.at || now() }))
  if (v.kicked && targetUid) await updateDoc(parent, { memberUids: arrayRemove(targetUid), kickedUids: arrayUnion(targetUid), size: Math.max(0, members.filter((x) => x !== targetUid).length) })
  else if (prev?.exists() && prev.data()?.admin !== !!v.admin && targetUid && targetUid !== snap.data().ownerUid) {
    await updateDoc(parent, v.admin ? { adminUids: arrayUnion(targetUid) } : { adminUids: arrayRemove(targetUid) })
  }
}

async function writeMemory(ref: ReturnType<typeof doc>, v: unknown, uid: string) {
  if (v == null) { await deleteDoc(ref); return }
  const id = ref.id
  await setDoc(ref, docData({ ...(v as object), id, uid }))
}

async function notify(sp: Space, v: unknown) {
  const m = v as { kind?: string; name?: string; text?: string; from?: string }
  try {
    const token = await idToken()
    await fetch('/api/notify', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        type: m.kind === 'kiss' ? 'kiss' : m.kind === 'nudge' ? 'nudge' : 'message',
        threadId: sp.docId,
        title: m.kind === 'kiss' ? `${m.name || 'Your partner'} sent you a kiss` : m.kind === 'nudge' ? `${m.name || 'Your partner'} nudged you` : (m.name || 'New message'),
        body: m.kind === 'kiss' ? 'Sent with love' : m.kind === 'nudge' ? 'Your move 💪 Get a win on the board today.' : (m.text || 'Sent a message'),
        // tapping the push opens this chat (the recipient's chat with the sender)
        url: m.from ? `#/dm?c=${encodeURIComponent(m.from)}` : '#/today',
      }),
    })
  } catch { /* the message is already in Firestore; push can wait */ }
}

const byteCache = new Map<string, string>()
export async function putSpaceBytes(sp: Space, bytes: Uint8Array, onProgress?: (p: number) => void): Promise<string[]> {
  if (sp.kind === 'thread') await ensureThread(sp)
  const id = crypto.randomUUID()
  const { type, ext } = sniff(bytes)
  const path = sp.kind === 'card' ? `shared/cards/${sp.docId}/avatar/${id}.${ext}`
    : sp.kind === 'thread' ? `shared/threads/${sp.docId}/media/${id}.${ext}`
    : sp.kind === 'family' ? `shared/families/${sp.docId}/media/${id}.${ext}`
    : sp.kind === 'couple' ? `shared/couples/${sp.docId}/media/${id}.${ext}`
    : `shared/groups/${sp.docId}/media/${id}.${ext}`
  await uploadMedia(path, bytes, type, onProgress)
  return [path]
}
export async function spaceBlobUrl(_sp: Space, chunks: string[], mime = 'image/jpeg'): Promise<string> {
  const ck = chunks.join('|'); const hit = byteCache.get(ck); if (hit) return hit
  if (chunks.length === 1) {
    const url = await signedUrl(chunks[0])
    byteCache.set(ck, url); return url
  }
  const parts = await Promise.all(chunks.map(async (id) => new Uint8Array(await (await fetch(await signedUrl(id))).arrayBuffer())))
  const bytes = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length }
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
  byteCache.set(ck, url); return url
}
