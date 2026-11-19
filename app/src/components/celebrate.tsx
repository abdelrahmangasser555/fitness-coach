// Level-up and newly unlocked badges. Shown once per device, with the same haptic and sound settings as the rest of the app.
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { feedback } from '@/lib/feedback'
import { toast } from '@/lib/app'
import { useTogether } from '@/lib/together'
import { useGame } from '@/lib/use-game'
import { store } from '@/lib/store'
import { enqueuePopup, releasePopup } from '@/lib/popup'
import { ranksFor } from '@/lib/game'
import { spaceSync } from '@/lib/together'
import { canonCode } from '@/lib/crypto'
import { K, type Profile } from '@/lib/model'
import { Fx } from './fx'

export function Celebrate() {
  const tv = useTogether()
  const preview = useGame()
  const ranks = useMemo(() => {
    const boards: { others: number[] }[] = []
    const me = tv.code
    const mine = (c?: string) => !!c && !!me && canonCode(c) === canonCode(me)
    if (tv.couple?.status === 'active' && tv.couple.partner?.streaks?.week) boards.push({ others: [tv.couple.partner.streaks.week.score || 0] })
    const fam = (tv.family?.members || []).filter((m) => !mine(m.code))
    if (fam.length) boards.push({ others: fam.map((m) => m.streaks?.week.score || 0) })
    for (const g of store.get<Profile>(K.profile)?.groups ?? []) {
      const sp = spaceSync('group', g.code)
      const meRole = sp?.entries[`role:${me ? canonCode(me) : ''}`]?.v as { plays?: boolean; kicked?: boolean } | undefined
      if (meRole?.plays === false || meRole?.kicked) continue
      const others = Object.entries(sp?.entries ?? {}).filter(([k, e]) => k.startsWith('share:') && e.v).map(([, e]) => e.v as { code?: string; streaks?: { week: { score: number } } }).filter((s) => s.code && !mine(s.code))
      const playing = others.filter((s) => { const r = sp?.entries[`role:${canonCode(s.code!)}`]?.v as { plays?: boolean; kicked?: boolean } | undefined; return r?.plays !== false && !r?.kicked })
      if (playing.length) boards.push({ others: playing.map((s) => s.streaks?.week.score || 0) })
    }
    return ranksFor(preview.week.score, boards)
  }, [preview.week.score, tv.code, tv.couple?.partner?.streaks?.week.score, tv.family?.members?.length, store.getVersion()])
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
            <div className="text-[13px] font-semibold uppercase tracking-wide text-[var(--gold)]">Level up</div>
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
