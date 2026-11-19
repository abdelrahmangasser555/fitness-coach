// Week ranks from the same boards the app shows: partner, family, and groups the user competes in.
import { db } from './admin.ts'
import { ranksFor } from '../../src/lib/game.ts'

const canon = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')
const score = (s: { streaks?: { week?: { score?: number } }; deleted?: boolean }) => (s && !s.deleted ? s.streaks?.week?.score || 0 : null)

export async function ranksForAccount(profile: { couple?: { code?: string; status?: string }; family?: { code?: string }; groups?: { code: string }[] } | undefined, code: string, mine: number) {
  if (!code) return []
  const boards: { others: number[] }[] = []
  const me = canon(code)
  if (profile?.couple?.code && profile.couple.status === 'active') {
    const id = [me, canon(profile.couple.code)].sort().join('_')
    const qs = await db.collection(`couples/${id}/shares`).get().catch(() => null)
    const other = qs?.docs.map((d) => d.data()).find((s) => canon(s.code || '') !== me && !s.deleted)
    const n = other ? score(other) : null
    if (n != null) boards.push({ others: [n] })
  }
  if (profile?.family?.code) {
    const qs = await db.collection(`families/${canon(profile.family.code)}/shares`).get().catch(() => null)
    const others = (qs?.docs.map((d) => d.data()) || []).filter((s) => canon(s.code || '') !== me && !s.deleted).map((s) => score(s)).filter((n): n is number => n != null)
    if (others.length) boards.push({ others })
  }
  for (const g of profile?.groups || []) {
    const id = canon(g.code)
    const [shares, roles] = await Promise.all([
      db.collection(`groups/${id}/shares`).get().catch(() => null),
      db.collection(`groups/${id}/roles`).get().catch(() => null),
    ])
    const role = (c: string) => roles?.docs.find((d) => d.id === canon(c))?.data() as { plays?: boolean; kicked?: boolean } | undefined
    if (role(code)?.plays === false || role(code)?.kicked) continue
    const others = (shares?.docs.map((d) => d.data()) || []).filter((s) => {
      if (!s.code || canon(s.code) === me || s.deleted) return false
      const r = role(s.code)
      return r?.plays !== false && !r?.kicked
    }).map((s) => score(s)).filter((n): n is number => n != null)
    if (others.length) boards.push({ others })
  }
  return ranksFor(mine, boards)
}
