// Per-space sharing ("what I share here") and the ranking drawer.
import { useState } from 'react'
import { motion } from 'framer-motion'
import { RotateCcw, Settings2 } from 'lucide-react'
import { Drawer } from './points-system'
import { Toggle, ShareAvatar } from './together'
import { PeerAvatar } from './peer-avatar'
import { PointsIcon, Pts } from './currency'
import { Segmented } from './ui'
import { Fx, type FxName } from './fx'
import { cn } from '@/lib/utils'
import { go, useProfile } from '@/lib/app'
import { PointsLink } from './points-link'
import { privacyOf, setSpacePrivacy, spaceOverride, type Mode } from '@/lib/together'
import { useBoards, type BoardKind, type BoardRow } from '@/lib/boards'
import type { Privacy } from '@/lib/model'
import type { Period } from '@/lib/points'

export const ALL_PRIVACY_ROWS: [keyof Privacy, FxName, string, string][] = [
  ['streaks', 'flame', 'Streaks', 'Gym, snap and food streaks'],
  ['gym', 'workout', 'Training', 'Which days you trained, live sessions'],
  ['food', 'food', 'Food', 'Today’s calories and meal names'],
  ['foodPhotos', 'gymcam', 'Food photos', 'The pictures behind your food points'],
  ['snaps', 'photo', 'Body snaps', 'Your daily snap pictures'],
  ['location', 'home', 'Live location status', 'Home / office / out, never GPS'],
  ['weight', 'progress', 'Weight', 'Current weight and change since start'],
]
/** The rows to show: the location row only while the location status is switched on in Settings. */
export const privacyRows = (p?: { locationOn?: boolean } | null) => ALL_PRIVACY_ROWS.filter(([k]) => k !== 'location' || !!p?.locationOn)
/** @deprecated use privacyRows(profile) */
export const PRIVACY_ROWS = ALL_PRIVACY_ROWS
const modeOf = (k: BoardKind): Mode => (k === 'couple' ? 'couple' : k)

/** What I share in one space. Each toggle can follow my default for this kind of space, or be set just here. */
export function SharingDrawer({ open, onClose, kind, spaceId, title }: { open: boolean; onClose: () => void; kind: BoardKind; spaceId: string; title: string }) {
  const p = useProfile()
  const mode = modeOf(kind)
  const eff = privacyOf(p ?? undefined, mode, spaceId); const def = privacyOf(p ?? undefined, mode); const ov = spaceOverride(p ?? undefined, spaceId)
  const custom = Object.keys(ov).length > 0
  return (
    <Drawer open={open} onClose={onClose} title={<span className="flex items-center gap-2"><Settings2 size={18} />What I share</span>}>
      <div className="pb-3" data-sharing-drawer={spaceId}>
        <p className="px-1 text-[12.5px] text-muted-foreground">Just for <b className="text-foreground">{title}</b>. Your points always show so everyone can compete; switch off a photo toggle and they see the points, not the picture.</p>
        <div className="mt-3 divide-y divide-border rounded-[22px] bg-secondary/50 px-3 py-1">
          {privacyRows(p).map(([k, fx, l, h]) => (
            <div key={k} className="relative" data-share-row={k} data-on={eff[k] ? '1' : '0'}>
              <Toggle on={eff[k]} onChange={(v) => setSpacePrivacy(spaceId, k, v === def[k] ? null : v)} label={l} fx={fx} hint={`${h}${k in ov ? ' · set here' : ' · your default'}`} />
            </div>))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button disabled={!custom} onClick={() => setSpacePrivacy(spaceId, null, null)} className={cn('flex items-center justify-center gap-1.5 rounded-full bg-secondary py-2.5 text-[13px] font-semibold', !custom && 'opacity-40')} data-sharing-reset><RotateCcw size={14} /> Use my defaults</button>
          <button onClick={() => { onClose(); go('together') }} className="flex items-center justify-center gap-1.5 rounded-full bg-secondary py-2.5 text-[13px] font-semibold">Edit defaults</button>
        </div>
      </div>
    </Drawer>
  )
}

const MEDAL = ['#f5c542', '#c9d1db', '#d58a4f']
function Avatar({ r, size, myAvatar }: { r: BoardRow; size: number; myAvatar?: string }) {
  return r.me ? <ShareAvatar s={r.share} local={{ id: myAvatar, sex: r.share?.sex }} size={size} /> : r.share ? <PeerAvatar s={r.share} size={size} showTimer={false} /> : <ShareAvatar size={size} />
}
/** Everyone on one board as ranked bars with their pictures. Week or month. */
export function RankingDrawer({ open, onClose, boardId, onOpen }: { open: boolean; onClose: () => void; boardId: string | null; onOpen?: (r: BoardRow, kind: BoardKind, code: string) => void }) {
  const [period, setPeriod] = useState<Period>('week')
  const b = useBoards(period).find((x) => x.id === boardId)
  const p = useProfile()
  const max = Math.max(1, ...(b?.rows.map((r) => r.pts ?? 0) ?? [1]))
  return (
    <Drawer open={open && !!b} onClose={onClose} tall title={<span className="flex items-center gap-2"><Fx name="crown" size={24} />Rankings</span>}>
      {b && <div className="pb-4" data-ranking-drawer={b.kind}>
        <div className="flex items-center gap-2 px-1"><div className="min-w-0 flex-1"><div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{b.kind === 'couple' ? 'Partner' : b.kind}</div><div className="truncate text-[18px] font-extrabold">{b.title}</div></div><PointsIcon size={30} /></div>
        <Segmented className="mt-3" value={period} onChange={setPeriod} options={[{ value: 'week', label: 'This week' }, { value: 'month', label: 'This month' }]} />
        <div className="mt-4 space-y-2.5" data-rank-bars>
          {b.rows.map((r, i) => {
            const place = 1 + b.rows.filter((x) => (x.pts ?? -1) > (r.pts ?? -1)).length
            const c = MEDAL[place - 1] ?? (r.me ? 'var(--move)' : 'var(--violet)')
            const w = r.pts ? Math.max(0.06, r.pts / max) : 0
            return (
              <motion.button key={r.code} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} onClick={() => !r.me && onOpen?.(r, b.kind, b.code)}
                className={cn('flex w-full items-center gap-2.5 rounded-[20px] p-1.5 pr-2 text-left', r.me && 'bg-[var(--move)]/10 ring-1 ring-[var(--move)]/30')} data-rank-bar={i + 1} data-me={r.me || undefined}>
                <span className="num w-6 text-center text-[15px] font-black" style={{ color: MEDAL[place - 1] ?? 'var(--muted-foreground)' }}>{place}</span>
                <div className="relative shrink-0">
                  <div className="rounded-full p-[2.5px]" style={{ background: c }}><div className="rounded-full bg-popover p-[1.5px]"><Avatar r={r} size={44} myAvatar={p?.avatar} /></div></div>
                  {place === 1 && (r.pts ?? 0) > 0 && <span className="absolute -top-3 left-1/2 -translate-x-1/2"><Fx name="crown" size={22} /></span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2"><span className={cn('truncate text-[14px]', r.me ? 'font-extrabold' : 'font-semibold')}>{r.name}</span><Pts value={r.pts} size={14} numClass="text-[14px]" unit={false} /></div>
                  <div className="mt-1 h-3.5 overflow-hidden rounded-full bg-secondary">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${w * 100}%` }} transition={{ type: 'spring', stiffness: 90, damping: 18, delay: 0.1 + i * 0.06 }} className="relative h-full rounded-full" style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${c} 55%, transparent), ${c})`, boxShadow: place === 1 && r.pts ? `0 0 12px ${c}` : undefined }}>
                      <span className="absolute inset-y-0 right-0 w-6 rounded-full bg-white/25" />
                    </motion.div>
                  </div>
                </div>
              </motion.button>)
          })}
          {b.rows.length < 2 && <p className="py-6 text-center text-[13px] text-muted-foreground">Invite someone to start ranking.</p>}
        </div>
        <PointsLink board={b} className="mt-4" />
        <p className="mt-4 text-center text-[11.5px] text-muted-foreground">{period === 'week' ? 'Saturday to today' : 'Since the 1st'} · points from verified food, training and snaps · tap someone to see how they earned them</p>
      </div>}
    </Drawer>
  )
}
