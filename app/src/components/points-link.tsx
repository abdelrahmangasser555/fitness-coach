// The points system of one space, viewable by every member (round 8): a link + its drawer, used in the ranking
// drawer and the person drawer. Editing stays with whoever may edit (couple: both, family: anyone, group: admins).
import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { PointsDrawer } from './points-system'
import { PointsIcon } from './currency'
import { cn } from '@/lib/utils'
import { toast } from '@/lib/app'
import { coupleSpace, setSpacePoints, space } from '@/lib/together'
import { setGroupPoints } from '@/lib/groups'
import type { Board } from '@/lib/boards'
import type { PointsConfig } from '@/lib/points'

export async function savePoints(b: Pick<Board, 'kind' | 'code'>, cfg: PointsConfig) {
  if (b.kind === 'group') await setGroupPoints(b.code, cfg)
  else if (b.kind === 'family') await setSpacePoints(await space('circle', b.code), cfg)
  else { const sp = await coupleSpace(); if (!sp) throw new Error('Link your partner first'); await setSpacePoints(sp, cfg) }
  toast('Points system saved')
}
export const WHO: Record<Board['kind'], string> = { couple: 'Either of you can change these.', family: 'Anyone in the family can change these.', group: 'Only admins can change these.' }


/** "Points system" row: opens the drawer in view mode for members who can't change it. */
export function PointsLink({ board, className }: { board: Board; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-points-link={board.kind} className={cn('flex w-full items-center gap-2.5 rounded-[18px] bg-secondary/60 px-3 py-2.5 text-left', className)}>
        <PointsIcon size={22} />
        <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold">Points system</span><span className="block truncate text-[11.5px] text-muted-foreground">{board.canEdit ? 'What each win is worth · tap to change' : 'What each win is worth · view only'}</span></span>
        <ChevronRight size={16} className="text-muted-foreground" />
      </button>
      <PointsDrawer open={open} onClose={() => setOpen(false)} initial={board.cfg} title={board.kind === 'couple' ? `You & ${board.title}` : board.title} canEdit={board.canEdit} lockNote={WHO[board.kind]} onSave={(c) => savePoints(board, c)} />
    </>
  )
}
