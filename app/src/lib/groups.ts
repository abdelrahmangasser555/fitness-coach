// Groups: open-ended teams that compete on verified streaks. Same model as a family circle, no server:
//   group:<GRP-code>  encrypted space (key derived from the code, so the invite link IS the key)
//     meta          { name, desc, tier C|B|A|S, icon (preset id), by (creator's partner code), createdAt }
//     image         a small square JPEG data URL (uploaded group picture) or null
//     role:<code>   { admin, plays, kicked?, by, at }   plays = competes on the leaderboard
//     share:<code>  each member's Share, built from their "group" privacy toggles (streaks + gym by default)
// Admin rights are honoured by every client (creator + anyone an admin promoted). There is no server to enforce them.
import { useSyncExternalStore } from 'react'
import { store } from './store'
import { K, type Profile } from './model'
import { canonCode, findCode, newGroupCode, prettyGroupCode, validShareCode, validSyncId } from './crypto'
import { normalizePoints, sharePoints, type PointsConfig } from './points'
import { today } from './model'
import { buildShare, getMyCode, hooks, leaveHooks, publish, putSpace, rescanSpace, scan, space, spaceSync, subscribe, tick, val, myCodeSync, type Share, type Space } from './together'

export type Tier = 'C' | 'B' | 'A' | 'S'
export const TIERS: Tier[] = ['C', 'B', 'A', 'S']
export const TIER_LABEL: Record<Tier, string> = { C: 'Bronze', B: 'Silver', A: 'Gold', S: 'S tier' }
export const GROUP_ICONS = ['girls', 'boys', 'geeks', 'nerds', 'squad', 'gamers', 'runners', 'lifters'] as const
export type GroupIcon = (typeof GROUP_ICONS)[number]
export interface GroupMeta { name: string; desc?: string; tier: Tier; icon: GroupIcon; by: string; createdAt: string }
export interface Role { admin?: boolean; plays?: boolean; kicked?: boolean; by?: string; at: string }
export interface Member { code: string; share?: Share; name: string; admin: boolean; plays: boolean; creator: boolean }
export interface GroupView { code: string; name: string; desc: string; tier: Tier; icon: GroupIcon; image?: string; by: string; members: Member[]; ranked: Member[]; me?: Member; isAdmin: boolean; loaded: boolean; size?: number; points: PointsConfig; spaceId: string }

const prof = () => store.get<Profile>(K.profile)
export const groupInviteLink = (code: string) => `${location.origin}${location.pathname}#/g/${prettyGroupCode(code)}`
const roleOf = (sp: Space | undefined, code: string) => val<Role>(sp, `role:${canonCode(code)}`)
/** Leaderboard order: this period's Points, then gym streak, then name. */
export function rank<T extends { share?: Share; name: string }>(list: T[], cfg?: PointsConfig): T[] {
  const t = today(); const pts = (x: T) => sharePoints(x.share, t, cfg) ?? -1
  return [...list].sort((a, b) => pts(b) - pts(a) || (b.share?.streaks?.gym.days ?? -1) - (a.share?.streaks?.gym.days ?? -1) || a.name.localeCompare(b.name))
}

export function viewOf(code: string, sp: Space | undefined, me: string | null): GroupView {
  const meta = val<GroupMeta & { size?: number }>(sp, 'meta'); const ref = prof()?.groups?.find((g) => canonCode(g.code) === canonCode(code))
  const codes = new Set<string>()
  for (const [k, e] of Object.entries(sp?.entries ?? {})) if (k.startsWith('share:') && e.v) codes.add((e.v as Share).code)
  const members: Member[] = []
  for (const c of codes) {
    const r = roleOf(sp, c); if (r?.kicked) continue
    const share = val<Share>(sp, `share:${c}`); const creator = !!meta && canonCode(meta.by) === canonCode(c)
    members.push({ code: c, share, name: share?.name ?? 'Member', admin: creator || !!r?.admin, plays: r?.plays !== false, creator })
  }
  members.sort((a, b) => (a.code === me ? -1 : b.code === me ? 1 : a.name.localeCompare(b.name)))
  const mine = me ? members.find((m) => m.code === me) : undefined
  const myRole = me ? roleOf(sp, me) : undefined
  const isAdmin = !!me && !!meta && (canonCode(meta.by) === canonCode(me) || !!myRole?.admin)
  const points = normalizePoints(val(sp, 'points'))
  return { code, name: meta?.name ?? ref?.name ?? 'Group', desc: meta?.desc ?? '', tier: meta?.tier ?? 'C', icon: meta?.icon ?? 'squad', image: val<string | null>(sp, 'image') ?? undefined, by: meta?.by ?? '', members, ranked: rank(members.filter((m) => m.plays), points), me: mine, isAdmin, loaded: !!meta, size: meta?.size, points, spaceId: canonCode(code) }
}

// ---------------- hook ----------------
let cache: { v: string; list: GroupView[] } | null = null
let ver = 0; subscribe(() => { ver++ })
function compute(): GroupView[] {
  const me = myCodeSync(); const refs = prof()?.groups ?? []
  return refs.map((g) => viewOf(g.code, spaceSync('group', g.code), me))
}
const snap = () => { const v = `${ver}:${store.getVersion()}:${myCodeSync()}`; if (!cache || cache.v !== v) cache = { v, list: compute() }; return cache.list }
export function useGroups(): GroupView[] { useSyncExternalStore(store.subscribe, store.getVersion); return useSyncExternalStore(subscribe, snap) }
export function useGroup(code: string | null | undefined): GroupView | undefined { const list = useGroups(); return code ? list.find((g) => canonCode(g.code) === canonCode(code)) : undefined }

// ---------------- sync (runs inside together.tick) ----------------
hooks.pre.push(async () => { for (const g of prof()?.groups ?? []) await space('group', g.code) })
hooks.post.push(async (force = false) => {
  const p = prof(); const me = await getMyCode(); if (!p?.groups?.length || !me) return
  for (const g of p.groups) {
    const sp = await space('group', g.code)
    if (roleOf(sp, me)?.kicked) { await dropRef(g.code); continue }
    const mine = await buildShare('group', sp)
    if (mine) await publish(sp, `share:${me}`, mine, 120_000, force)
    const meta = val<GroupMeta>(sp, 'meta'); if (meta && meta.name !== g.name) await patchRef(g.code, { name: meta.name })
  }
})
leaveHooks.push(async () => { for (const g of prof()?.groups ?? []) await leaveGroup(g.code) })
async function dropRef(code: string) { const p = prof(); if (!p) return; await store.put(K.profile, { ...p, groups: (p.groups ?? []).filter((g) => canonCode(g.code) !== canonCode(code)) }) }
async function patchRef(code: string, patch: Partial<NonNullable<Profile['groups']>[number]>) { const p = prof(); if (!p) return; await store.put(K.profile, { ...p, groups: (p.groups ?? []).map((g) => (canonCode(g.code) === canonCode(code) ? { ...g, ...patch } : g)) }) }

// ---------------- images ----------------
/** Square-crop + shrink a picked file to a small JPEG data URL that fits in one encrypted record. */
export async function groupImage(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image(); img.src = url; await img.decode()
    const side = Math.min(img.width, img.height); const c = document.createElement('canvas')
    for (const [px, q] of [[200, 0.78], [160, 0.7], [128, 0.62], [96, 0.6]] as const) {
      c.width = c.height = px; const ctx = c.getContext('2d')!; ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, px, px)
      const d = c.toDataURL('image/jpeg', q); if (d.length < 10_000) return d
    }
    throw new Error('Image too detailed, try another')
  } finally { URL.revokeObjectURL(url) }
}

// ---------------- actions ----------------
export function notGroupHint(input: string): string {
  if (findCode(input, 'FAM')) return 'That’s a family invite. Use “Join family” instead.'
  if (validShareCode(input) || /FC[A-Z0-9]{10}/.test(canonCode(input))) return 'That’s a partner code (FC-…). Group invites are links or GRP-… codes.'
  if (validSyncId(input)) return 'That’s a private Sync ID. Never share it. Ask for the group link or its GRP-… code.'
  return 'Paste the group invite link or its code (GRP-XXXX-XXXX-XXXX).'
}
export async function createGroup(o: { name: string; desc?: string; tier: Tier; icon: GroupIcon; image?: string | null; role: 'admin' | 'competitor'; points?: PointsConfig }): Promise<string> {
  const p = prof(); const me = await getMyCode(); if (!p || !me) throw new Error('Your profile is still loading')
  const code = newGroupCode(); const sp = await space('group', code); const now = new Date().toISOString()
  const name = o.name.trim() || `${(p.name || 'My').split(' ')[0]}’s group`
  await putSpace(sp, 'meta', { name, desc: (o.desc ?? '').trim().slice(0, 280), tier: o.tier, icon: o.icon, by: me, createdAt: now, points: { ...normalizePoints(o.points), at: now, by: me } } satisfies GroupMeta & { points: PointsConfig })
  if (o.image) await putSpace(sp, 'image', o.image)
  await putSpace(sp, `role:${canonCode(me)}`, { admin: true, plays: o.role === 'competitor', by: me, at: now } satisfies Role)
  const cur = prof() ?? p
  await store.put(K.profile, { ...cur, groups: [...(cur.groups ?? []), { code, name, joined: now, owner: true }] })
  const mine = await buildShare('group', sp); if (mine) await putSpace(sp, `share:${me}`, mine)
  void tick(true).catch(() => {})
  return code
}
/** Read a group by code without joining it (invite preview). */
export async function peekGroup(input: string): Promise<GroupView | null> {
  const code = findCode(input, 'GRP'); if (!code) return null
  const sp = await space('group', code); await scan(); if (!val(sp, 'meta')) await rescanSpace(sp)
  if (!val(sp, 'meta')) return null
  return viewOf(code, sp, await getMyCode())
}
export async function joinGroup(input: string): Promise<{ ok: boolean; msg: string; code?: string }> {
  try {
    const p = prof(); const me = await getMyCode(); if (!p || !me) return { ok: false, msg: 'Your profile is still loading. Try again in a second.' }
    const code = findCode(input, 'GRP'); if (!code) return { ok: false, msg: notGroupHint(input) }
    if (p.groups?.some((g) => canonCode(g.code) === canonCode(code))) return { ok: true, msg: 'You’re already in this group', code }
    const g = await peekGroup(code); if (!g) return { ok: false, msg: 'No group found with that code. Ask for a fresh invite link.' }
    const sp = await space('group', code)
    if (roleOf(sp, me)?.kicked) return { ok: false, msg: `An admin removed you from ${g.name}. Ask them to add you back.` }
    const now = new Date().toISOString()
    if (!roleOf(sp, me)) await putSpace(sp, `role:${canonCode(me)}`, { admin: false, plays: true, by: me, at: now } satisfies Role)
    const cur = prof() ?? p
    await store.put(K.profile, { ...cur, groups: [...(cur.groups ?? []), { code, name: g.name, joined: now }] })
    const mine = await buildShare('group', sp); if (mine) await putSpace(sp, `share:${me}`, mine)
    void tick(true).catch(() => {})
    return { ok: true, msg: `You joined ${g.name} 🎉`, code }
  } catch (e) { return { ok: false, msg: `Couldn’t join right now: ${(e as Error).message}` } }
}
export async function leaveGroup(code: string) {
  const me = await getMyCode(); if (me) { const sp = await space('group', code); await putSpace(sp, `share:${me}`, null) }
  await dropRef(code)
}
async function adminSpace(code: string) { const sp = await space('group', code); const me = await getMyCode(); const v = viewOf(code, sp, me); if (!v.isAdmin) throw new Error('Only group admins can do that'); return { sp, me: me!, v } }
export async function updateGroup(code: string, patch: Partial<Pick<GroupMeta, 'name' | 'desc' | 'tier' | 'icon'>>, image?: string | null) {
  const { sp } = await adminSpace(code); const meta = val<GroupMeta>(sp, 'meta')!
  const next = { ...meta, ...patch, name: (patch.name ?? meta.name).trim() || meta.name, desc: (patch.desc ?? meta.desc ?? '').trim().slice(0, 280) }
  if (JSON.stringify(next) !== JSON.stringify(meta)) await putSpace(sp, 'meta', next)
  if (image !== undefined) await putSpace(sp, 'image', image)
  if (next.name !== meta.name) await patchRef(code, { name: next.name })
}
/** Only group admins change the points system (the rules refuse anyone else). */
export async function setGroupPoints(code: string, cfg: PointsConfig) {
  const { sp, me } = await adminSpace(code)
  await putSpace(sp, 'points', { ...normalizePoints(cfg), at: new Date().toISOString(), by: me })
  void tick(true).catch(() => {})
}
export async function setRole(code: string, member: string, patch: Partial<Pick<Role, 'admin' | 'plays'>>) {
  const { sp, me, v } = await adminSpace(code); const m = v.members.find((x) => x.code === member)
  if (patch.admin === false && m?.creator) throw new Error('The creator stays an admin')
  const cur = roleOf(sp, member) ?? { admin: false, plays: true, at: '' }
  await putSpace(sp, `role:${canonCode(member)}`, { ...cur, ...patch, kicked: false, by: me, at: new Date().toISOString() } satisfies Role)
}
export async function removeMember(code: string, member: string) {
  const { sp, me, v } = await adminSpace(code); if (member === me) throw new Error('Use “Leave group” to leave')
  if (v.members.find((x) => x.code === member)?.creator) throw new Error('The creator can’t be removed')
  await putSpace(sp, `role:${canonCode(member)}`, { admin: false, plays: false, kicked: true, by: me, at: new Date().toISOString() } satisfies Role)
  await putSpace(sp, `share:${member}`, null)
}
