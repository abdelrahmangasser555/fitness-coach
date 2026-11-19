// Rankings, the points system and "what I share" for one space (partner, family or group), as one row of tiles.
import { useState } from 'react'
import { motion } from 'framer-motion'
import { BarChart3, Settings2 } from 'lucide-react'
import { PointsDrawer } from './points-system'
import { savePoints, WHO } from './points-link'
import { RankingDrawer, SharingDrawer } from './sharing'
import { PointsIcon } from './currency'
import { cn } from '@/lib/utils'
import { openSheet } from '@/lib/sheets'
import type { Board } from '@/lib/boards'

export { savePoints }
export function SpaceTools({ board, compact, className }: { board: Board; compact?: boolean; className?: string }) {
  const [open, setOpen] = useState<null | 'rank' | 'points' | 'share'>(null)
  const tile = (key: 'rank' | 'points' | 'share', icon: React.ReactNode, label: string, sub?: string) => (
    <motion.button whileTap={{ scale: 0.95 }} key={key} onClick={() => setOpen(key)} data-space-tool={key}
      className={cn('flex min-w-0 items-center justify-center gap-1.5 rounded-2xl bg-secondary/70 font-semibold', compact ? 'h-9 px-2 text-[12px]' : 'h-14 flex-col gap-0.5 text-[12.5px]')}>
      {icon}<span className="truncate">{label}</span>{!compact && sub && <span className="-mt-0.5 text-[10.5px] font-medium text-muted-foreground">{sub}</span>}
    </motion.button>
  )
  return (
    <>
      <div className={cn('grid grid-cols-3 gap-1.5', className)} data-space-tools={board.kind}>
        {tile('rank', <BarChart3 size={compact ? 14 : 18} className="text-[var(--violet)]" />, 'Rankings')}
        {tile('points', <PointsIcon size={compact ? 15 : 19} />, compact ? 'Points' : 'Points system', board.canEdit ? 'edit' : 'view')}
        {tile('share', <Settings2 size={compact ? 14 : 18} className="text-muted-foreground" />, compact ? 'Sharing' : 'What I share')}
      </div>
      <RankingDrawer open={open === 'rank'} onClose={() => setOpen(null)} boardId={board.id} onOpen={(r, kind, code) => { setOpen(null); openSheet({ kind: 'person', code: r.code, ctx: { kind, code } }) }} />
      <PointsDrawer open={open === 'points'} onClose={() => setOpen(null)} initial={board.cfg} title={board.kind === 'couple' ? `You & ${board.title}` : board.title} canEdit={board.canEdit} lockNote={WHO[board.kind]} onSave={(c) => savePoints(board, c)} />
      <SharingDrawer open={open === 'share'} onClose={() => setOpen(null)} kind={board.kind} spaceId={board.spaceId} title={board.kind === 'couple' ? board.title : board.title} />
    </>
  )
}
