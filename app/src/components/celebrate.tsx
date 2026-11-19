// Level-up and newly unlocked badges. Shown once per device, with the same haptic and sound settings as the rest of the app.
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { feedback } from '@/lib/feedback'
import { toast } from '@/lib/app'
import { useGame } from '@/lib/use-game'
import { store } from '@/lib/store'
import { enqueuePopup, releasePopup } from '@/lib/popup'
import { Fx } from './fx'
import { XpIcon } from './currency'
import { useBoards, placeIn } from '@/lib/boards'

export function Celebrate() {
  // Points ranks on every board I compete on (only used for the "lead a board" badge and the rank toast)
  const boards = useBoards()
  const ranks = boards.filter((b) => b.competing && b.rows.length > 1).map((b) => placeIn(b.rows, b.rows.find((r) => r.me)?.code ?? ''))
  const g = useGame(ranks)
  const [levelUp, setLevelUp] = useState<number | null>(null)
  const [badge, setBadge] = useState<{ title: string; detail: string; more: number } | null>(null)
  const synced = store.status.lastSync != null
  useEffect(() => {
    // Wait for the first sync, and keep a baseline per account: a new phone or a fresh sign-in sets it quietly
    // instead of "levelling up" from 1 to wherever the synced data already is.
    if (!synced || !store.syncId) return
    const slot = `fc.game.${store.syncId}`
    let prev: { level?: number; badges?: string[]; rank?: number } = {}
    try { prev = JSON.parse(localStorage.getItem(slot) || '{}') } catch { /* ignore */ }
    const badges = g.achievements.filter((a) => a.unlocked).map((a) => a.id)
    const fresh = badges.filter((id) => prev.badges && !prev.badges.includes(id))
    const nextLevel = prev.level && g.level.level > prev.level ? g.level.level : null
    const nextBadge = fresh[0] ? g.achievements.find((x) => x.id === fresh[0]) : undefined
    const rank = ranks[0]
    if (prev.rank && rank && rank !== prev.rank) toast(rank < prev.rank ? `You moved up to ${rank === 1 ? '1st' : `#${rank}`}` : `This week you’re #${rank}`)
    localStorage.setItem(slot, JSON.stringify({ level: g.level.level, badges, rank: rank || prev.rank }))
    // Milestones claim the screen at 900 ms. Queue level-up and badges just after, so they never sit on top of one.
    const t = window.setTimeout(() => {
      if (nextLevel) enqueuePopup(() => { setLevelUp(nextLevel); feedback('success') })
      if (nextBadge) enqueuePopup(() => { setBadge({ title: nextBadge.title, detail: nextBadge.detail, more: fresh.length - 1 }); feedback('success') })
    }, 1000)
    return () => clearTimeout(t)
  }, [synced, g.xp, g.level.level, ranks.join(',')])
  // the moment passes on its own
  const closePop = () => { setLevelUp(null); setBadge(null); releasePopup() }
  useEffect(() => {
    if (levelUp == null && !badge) return
    const t = setTimeout(closePop, 3500)
    return () => clearTimeout(t)
  }, [levelUp, badge])
  return (
    <AnimatePresence>
      {levelUp != null && (
        <motion.button key="level" data-level-up={levelUp} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closePop} className="fixed inset-0 z-[70] grid place-items-center bg-black/70 px-6 text-white">
          <motion.div initial={{ scale: 0.6, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 18 }} className="w-full max-w-xs rounded-[28px] bg-card px-6 py-8 text-center text-foreground ring-1 ring-border">
            <div className="mx-auto w-fit"><XpIcon size={56} glow /></div>
            <div className="mt-2 text-[13px] font-semibold uppercase tracking-wide text-[var(--violet)]">Level up</div>
            <div className="num mt-1 text-[64px] font-black leading-none">{levelUp}</div>
            <p className="mt-2 text-[14px] text-muted-foreground">That one counts. Keep the week going.</p>
          </motion.div>
        </motion.button>
      )}
      {badge && levelUp == null && (
        <motion.button key="badge" data-badge-unlock initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closePop} className="fixed inset-0 z-[70] grid place-items-center bg-black/70 px-6 text-white">
          <motion.div initial={{ scale: 0.5, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }} className="w-full max-w-xs rounded-[28px] bg-card px-6 py-8 text-center text-foreground ring-1 ring-border">
            <motion.div initial={{ y: 10, scale: 0.6 }} animate={{ y: 0, scale: [0.6, 1.25, 1] }} transition={{ duration: 0.7 }} className="mx-auto w-fit"><Fx name="medal" size={84} /></motion.div>
            <div className="mt-2 text-[13px] font-semibold uppercase tracking-wide text-[var(--gold)]">Achievement unlocked</div>
            <div className="mt-1 text-[22px] font-black leading-tight">{badge.title}</div>
            <p className="mt-1.5 text-[13.5px] text-muted-foreground">{badge.detail}{badge.more > 0 ? ` · and ${badge.more} more` : ''}</p>
          </motion.div>
        </motion.button>
      )}
    </AnimatePresence>
  )
}
