// Ranks on each space's current points period, from the same boards the app shows.
// Points are set per space, so "mine" is read from the user's own share in each space (what everyone else sees).
import { db } from './admin.ts'
import { ranksFor } from '../../src/lib/game.ts'
import { normalizePoints, sharePoints, type PointsConfig } from '../../src/lib/points.ts'

const canon = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')
const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

export async function ranksForAccount(profile: { couple?: { code?: string; status?: string }; family?: { code?: string }; groups?: { code: string }[] } | undefined, code: string) {
  if (!code) return []
  const today = cairoToday()
  const score = (s: any, cfg: PointsConfig) => (s && !s.deleted ? sharePoints(s, today, cfg) ?? 0 : null)
  const boards: { others: number[]; mine: number }[] = []
  const me = canon(code)
  if (profile?.couple?.code && profile.couple.status === 'active') {
    const id = [me, canon(profile.couple.code)].sort().join('_')
    const [qs, parent] = await Promise.all([
      db.collection(`couples/${id}/shares`).get().catch(() => null),
      db.doc(`couples/${id}`).get().catch(() => null),
    ])
    const cfg = normalizePoints(parent?.data()?.points)
    const docs = (qs?.docs || []).map((d) => d.data()).filter((s) => !s.deleted)
    const mine = docs.find((s) => canon(s.code || '') === me)
    const other = docs.find((s) => canon(s.code || '') !== me)
    const n = other ? score(other, cfg) : null
    if (n != null) boards.push({ others: [n], mine: mine ? score(mine, cfg) ?? 0 : 0 })
  }
  if (profile?.family?.code) {
    const id = canon(profile.family.code)
    const [qs, parent] = await Promise.all([
      db.collection(`families/${id}/shares`).get().catch(() => null),
      db.doc(`families/${id}`).get().catch(() => null),
    ])
    const cfg = normalizePoints(parent?.data()?.points)
    const docs = (qs?.docs || []).map((d) => d.data()).filter((s) => !s.deleted)
    const mine = docs.find((s) => canon(s.code || '') === me)
    const others = docs.filter((s) => canon(s.code || '') !== me).map((s) => score(s, cfg)).filter((n): n is number => n != null)
    if (others.length) boards.push({ others, mine: mine ? score(mine, cfg) ?? 0 : 0 })
  }
  for (const g of profile?.groups || []) {
    const id = canon(g.code)
    const [shares, roles, parent] = await Promise.all([
      db.collection(`groups/${id}/shares`).get().catch(() => null),
      db.collection(`groups/${id}/roles`).get().catch(() => null),
      db.doc(`groups/${id}`).get().catch(() => null),
    ])
    const cfg = normalizePoints(parent?.data()?.points)
    const role = (c: string) => roles?.docs.find((d) => d.id === canon(c))?.data() as { plays?: boolean; kicked?: boolean } | undefined
    if (role(code)?.plays === false || role(code)?.kicked) continue
    const docs = (shares?.docs || []).map((d) => d.data()).filter((s) => !s.deleted)
    const playing = (s: any) => { if (!s.code) return false; const r = role(s.code); return r?.plays !== false && !r?.kicked }
    const mine = docs.find((s) => canon(s.code || '') === me)
    const others = docs.filter((s) => canon(s.code || '') !== me && playing(s)).map((s) => score(s, cfg)).filter((n): n is number => n != null)
    if (others.length) boards.push({ others, mine: mine ? score(mine, cfg) ?? 0 : 0 })
  }
  return ranksFor(0, boards)
}
