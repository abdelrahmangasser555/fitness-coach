// Every board the user competes on (partner, family, groups), ranked on that space's Points. My own row uses my
// local, always-fresh total under that space's config; everyone else's comes from their share.
import { canonCode } from './crypto'
import { store } from './store'
import { today, K, type Profile } from './model'
import { sharePoints, type Period, type PointsConfig } from './points'
import { coupleSpaceSync, myPoints, spacePoints, spaceSync, useTogether, type Share } from './together'
import { useGroups } from './groups'

export type BoardKind = 'couple' | 'family' | 'group'
export interface BoardRow { code: string; name: string; share?: Share; me: boolean; pts: number | null; admin?: boolean }
export interface Board { id: string; spaceId: string; kind: BoardKind; code: string; title: string; image?: string; cfg: PointsConfig; rows: BoardRow[]; canEdit: boolean; competing: boolean }

export function rankRows(rows: BoardRow[]) {
  return [...rows].sort((a, b) => (b.pts ?? -1) - (a.pts ?? -1) || Number(b.me) - Number(a.me) || a.name.localeCompare(b.name))
}
/** Place on a board; ties share a place. */
export const placeIn = (rows: BoardRow[], code: string) => { const r = rows.find((x) => x.code === code); return r ? 1 + rows.filter((x) => (x.pts ?? -1) > (r.pts ?? -1)).length : 0 }

export function useBoards(period: Period = 'week'): Board[] {
  const tv = useTogether(); const groups = useGroups()
  const p = store.get<Profile>(K.profile); const t = today()
  const mine = (c?: string) => !!c && !!tv.code && canonCode(c) === canonCode(tv.code)
  const myPts = (cfg: PointsConfig) => { const s = myPoints(p, cfg); return s ? (period === 'week' ? s.week : s.month) : 0 }
  const row = (s: Share, cfg: PointsConfig): BoardRow => mine(s.code) ? { code: s.code, name: 'You', share: s, me: true, pts: myPts(cfg) } : { code: s.code, name: s.name, share: s, me: false, pts: sharePoints(s, period, t) }
  const out: Board[] = []
  const c = tv.couple
  if (c && c.status === 'active' && c.partner) {
    const sp = coupleSpaceSync(); const cfg = spacePoints(sp)
    const meShare = sp?.entries[`share:${tv.code}`]?.v as Share | undefined
    out.push({ id: 'couple', spaceId: sp?.docId ?? 'couple', kind: 'couple', code: c.code, title: c.name ?? 'Partner', cfg, canEdit: true, competing: true,
      rows: rankRows([meShare ? row(meShare, cfg) : { code: tv.code ?? 'me', name: 'You', me: true, pts: myPts(cfg) }, row(c.partner, cfg)]) })
  }
  if (tv.family) {
    const sp = spaceSync('circle', tv.family.code); const cfg = spacePoints(sp)
    const rows = tv.family.members.map((m) => row(m, cfg))
    if (!rows.some((r) => r.me)) rows.push({ code: tv.code ?? 'me', name: 'You', me: true, pts: myPts(cfg) })
    out.push({ id: 'family', spaceId: sp?.docId ?? canonCode(tv.family.code), kind: 'family', code: tv.family.code, title: tv.family.name, image: tv.family.image, cfg, canEdit: true, competing: true, rows: rankRows(rows) })
  }
  for (const g of groups) {
    const rows = g.ranked.map((m) => ({ ...row(m.share ?? { code: m.code, name: m.name } as Share, g.points), name: mine(m.code) ? 'You' : m.name, admin: m.admin }))
    out.push({ id: g.code, spaceId: g.spaceId, kind: 'group', code: g.code, title: g.name, image: g.image, cfg: g.points, canEdit: g.isAdmin, competing: !!g.me?.plays, rows: rankRows(rows) })
  }
  return out
}
