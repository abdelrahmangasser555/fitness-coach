// Week ranks on Points from the same boards the app shows: partner, family, and groups the user competes in.
// Points are set per space, so "mine" is read from the user's own share in each space (what everyone else sees).
import { db } from './admin.ts'
import { ranksFor } from '../../src/lib/game.ts'
import { sharePoints } from '../../src/lib/points.ts'

const canon = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')
const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

export async function ranksForAccount(profile: { couple?: { code?: string; status?: string }; family?: { code?: string }; groups?: { code: string }[] } | undefined, code: string) {
  if (!code) return []
  const today = cairoToday()
  const score = (s: any) => (s && !s.deleted ? sharePoints(s, 'week', today) ?? 0 : null)
  const boards: { others: number[]; mine: number }[] = []
  const me = canon(code)
  const split = (docs: any[]) => ({ mine: score(docs.find((s) => canon(s.code || '') === me)) ?? 0, rest: docs.filter((s) => canon(s.code || '') !== me && !s.deleted) })
  if (profile?.couple?.code && profile.couple.status === 'active') {
    const id = [me, canon(profile.couple.code)].sort().join('_')
    const qs = await db.collection(`couples/${id}/shares`).get().catch(() => null)
    const { mine, rest } = split(qs?.docs.map((d) => d.data()) || [])
    const n = rest[0] ? score(rest[0]) : null
    if (n != null) boards.push({ others: [n], mine })
  }
  if (profile?.family?.code) {
    const qs = await db.collection(`families/${canon(profile.family.code)}/shares`).get().catch(() => null)
    const { mine, rest } = split(qs?.docs.map((d) => d.data()) || [])
    const others = rest.map((s) => score(s)).filter((n): n is number => n != null)
    if (others.length) boards.push({ others, mine })
  }
  for (const g of profile?.groups || []) {
    const id = canon(g.code)
    const [shares, roles] = await Promise.all([
      db.collection(`groups/${id}/shares`).get().catch(() => null),
      db.collection(`groups/${id}/roles`).get().catch(() => null),
    ])
    const role = (c: string) => roles?.docs.find((d) => d.id === canon(c))?.data() as { plays?: boolean; kicked?: boolean } | undefined
    if (role(code)?.plays === false || role(code)?.kicked) continue
    const { mine, rest } = split(shares?.docs.map((d) => d.data()) || [])
    const others = rest.filter((s) => { if (!s.code) return false; const r = role(s.code); return r?.plays !== false && !r?.kicked }).map((s) => score(s)).filter((n): n is number => n != null)
    if (others.length) boards.push({ others, mine })
  }
  return ranksFor(0, boards)
}
