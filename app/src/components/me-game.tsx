// "Me" game blocks shared by Progress and the alone-user Today: XP + Level, weekly quests, weight target.
// XP is personal (never ranked); see src/config/branding.ts for the XP look.
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Flame } from 'lucide-react'
import { Card, SectionTitle } from '@/components/ui'
import { Fx, type FxName } from '@/components/fx'
import { Drawer } from '@/components/points-system'
import { Xp, XpIcon } from '@/components/currency'
import { BRAND } from '@/config/branding'
import { go } from '@/lib/app'
import { cn } from '@/lib/utils'
import type { useGame } from '@/lib/use-game'
import type { Quest, XpPart } from '@/lib/game'

type Game = ReturnType<typeof useGame>

const PARTS: { k: XpPart; label: string; fx: string; color: string }[] = [
  { k: 'training', label: 'Training', fx: 'workout', color: '#8b5cff' },
  { k: 'food', label: 'Food', fx: 'food', color: '#33d17a' },
  { k: 'snaps', label: 'Snaps', fx: 'photo', color: '#3db8ff' },
  { k: 'weight', label: 'Weight', fx: 'progress', color: '#ff7a45' },
  { k: 'quests', label: 'Quests', fx: 'medal', color: '#f5b81e' },
  { k: 'records', label: 'Records', fx: 'crown', color: '#ff4f84' },
]
/** Top of Progress: XP (what you earned) next to Level (what it made you). XP is yours alone, never compared. */
export function XpLevel({ game }: { game: ReturnType<typeof useGame> }) {
  const lv = game.level; const r = 30, c = 2 * Math.PI * r; const rt = game.rates
  const total = Math.max(1, Object.values(game.xpParts).reduce((a, b) => a + b, 0))
  return (
    <div className="mt-3" data-xp-top>
      <div className="grid grid-cols-2 gap-2">
        <Card className="relative overflow-hidden p-3.5" data-xp-card data-xp={lv.xp}>
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-40 blur-2xl" style={{ background: BRAND.xp.color }} />
          <div className="relative flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wider text-muted-foreground"><XpIcon size={18} />XP</div>
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="num relative mt-1.5 text-[30px] font-black leading-none" style={{ color: BRAND.xp.color }}>{lv.xp.toLocaleString('en-US')}</motion.div>
          <div className="relative mt-1 text-[12px] font-semibold"><span className="text-[var(--fuel)]">+{game.xpWeek}</span> <span className="text-muted-foreground">this week</span></div>
          <div className="relative mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-secondary" data-xp-split>
            {PARTS.map((p) => game.xpParts[p.k] > 0 && <motion.div key={p.k} initial={{ width: 0 }} animate={{ width: `${(game.xpParts[p.k] / total) * 100}%` }} transition={{ duration: 0.7 }} style={{ background: p.color }} />)}
          </div>
        </Card>
        <Card className="relative overflow-hidden p-3.5" data-level={lv.level}>
          <div className="flex items-center justify-between">
            <div className="text-[11.5px] font-bold uppercase tracking-wider text-muted-foreground">Level</div>
            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold text-white" style={{ background: BRAND.xp.gradient }} data-level-title>{game.title}</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2.5">
            <div className="relative grid h-[68px] w-[68px] shrink-0 place-items-center">
              <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90"><defs><linearGradient id="lvg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c6b2ff" /><stop offset="1" stopColor={BRAND.xp.color} /></linearGradient></defs><circle cx="36" cy="36" r={r} fill="none" stroke="var(--secondary)" strokeWidth="7" /><motion.circle cx="36" cy="36" r={r} fill="none" stroke="url(#lvg)" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - lv.pct) }} transition={{ duration: 0.9 }} /></svg>
              <span className="num text-[24px] font-black">{lv.level}</span>
              <XpIcon size={20} className="absolute -bottom-0.5 -right-0.5" />
            </div>
            <div className="min-w-0 text-[11.5px] leading-snug text-muted-foreground"><b className="num text-[13px] text-foreground">{(lv.span - lv.into).toLocaleString('en-US')}</b> XP to level {lv.level + 1}</div>
          </div>
        </Card>
      </div>
      <Card className="mt-2 p-3" data-xp-breakdown>
        <div className="grid grid-cols-3 gap-x-2 gap-y-2">
          {PARTS.map((p) => (
            <div key={p.k} className="flex min-w-0 items-center gap-1.5" data-xp-part={p.k}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${p.color} 16%, transparent)` }}><Fx name={p.fx as Parameters<typeof Fx>[0]['name']} size={22} /></span>
              <div className="min-w-0"><div className="num text-[13px] font-bold leading-none">{game.xpParts[p.k].toLocaleString('en-US')}</div><div className="truncate text-[10.5px] text-muted-foreground">{p.label}</div></div>
            </div>
          ))}
        </div>
        <div className="mt-2.5 flex items-start gap-1.5 rounded-2xl bg-secondary/60 px-2.5 py-2 text-[11.5px] leading-snug text-muted-foreground" data-xp-rates>
          <XpIcon size={15} className="mt-px" />
          <span>Tuned to your goals: <b className="text-foreground">{rt.session} XP</b> per verified session (goal {rt.goalDays}×/week), <b className="text-foreground">{rt.kg} XP</b> per kg toward your target, {rt.food} per day on target, {rt.snap} per snap. <Flame size={11} className="inline text-[var(--move)]" /> {game.streakDays ? `${game.streakDays}-day streak` : 'No streak yet'} · best {game.streakBest || 0}</span>
        </div>
      </Card>
    </div>
  )
}

/** Icon and colour per weekly quest. New quest ids fall back to the medal. */
export const QUEST_LOOK: Record<string, { fx: FxName; color: string; to: string }> = {
  train: { fx: 'workout', color: 'var(--train)', to: 'var(--train-2)' },
  snap: { fx: 'photo', color: 'var(--move)', to: 'var(--move-2)' },
  meals: { fx: 'food', color: 'var(--fuel)', to: 'var(--fuel-2)' },
  target: { fx: 'medal', color: 'var(--gold)', to: '#ffd966' },
}
const lookOf = (id: string) => QUEST_LOOK[id] ?? { fx: 'medal' as FxName, color: 'var(--violet)', to: 'var(--violet)' }

/** A quest as a ring: the icon inside, progress around it, the count under it. */
export function QuestRing({ q, size = 66, onClick }: { q: Quest; size?: number; onClick?: () => void }) {
  const lk = lookOf(q.id); const sw = Math.max(5, Math.round(size / 11)); const r = size / 2 - sw / 2 - 1; const c = 2 * Math.PI * r
  const f = Math.min(1, q.progress / Math.max(1, q.goal)); const done = q.progress >= q.goal
  const gid = `qg-${q.id}-${size}`
  return (
    <motion.button type="button" whileTap={{ scale: 0.94 }} onClick={onClick} data-quest={q.id} data-quest-done={done ? '1' : '0'} aria-label={`${q.title}: ${q.progress} of ${q.goal}`} className="flex min-w-0 flex-col items-center gap-1">
      <span className="relative grid place-items-center" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90">
          <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={lk.color} /><stop offset="1" stopColor={lk.to} /></linearGradient></defs>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={lk.color} strokeOpacity={0.16} strokeWidth={sw} />
          <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${gid})`} strokeWidth={sw} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - f) }} transition={{ type: 'spring', stiffness: 60, damping: 16 }} />
        </svg>
        <Fx name={lk.fx} size={Math.round(size * 0.5)} />
        {done && <span className="absolute -right-0.5 -top-0.5 grid h-5 w-5 place-items-center rounded-full bg-[var(--fuel)] text-black ring-2 ring-background"><Check size={12} strokeWidth={3.4} /></span>}
      </span>
      <span className="num text-[13px] font-extrabold leading-none" data-quest-count>{q.progress}<span className="text-[11px] font-semibold text-muted-foreground">/{q.goal}</span></span>
      <span className="w-full truncate text-center text-[10.5px] font-medium leading-tight text-muted-foreground">{q.title}</span>
    </motion.button>
  )
}

/** Weekly quests: four rings; tap one to read what it asks and what it pays. */
export function Quests({ game, title = 'Weekly quests', compact }: { game: Game; title?: string; compact?: boolean }) {
  const [open, setOpen] = useState<Quest | null>(null)
  const lk = open ? lookOf(open.id) : null
  return (
    <>
      <SectionTitle sub={`${game.questDone} of ${game.quests.length} this week · tap one for details`}>{title}</SectionTitle>
      <Card className={cn('grid grid-cols-4 gap-1.5 px-2', compact ? 'py-3' : 'py-3.5')} data-quests>
        {game.quests.map((q) => <QuestRing key={q.id} q={q} size={compact ? 60 : 66} onClick={() => setOpen(q)} />)}
      </Card>
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.title}>
        {open && lk && (
          <div className="pb-3" data-quest-info={open.id}>
            <div className="flex items-center gap-4">
              <QuestRing q={open} size={96} />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] leading-snug text-muted-foreground">{open.desc ?? open.title}</div>
                <div className="mt-2 flex items-center gap-2 text-[12.5px]"><span className="font-semibold">Reward</span><Xp value={open.xp} size={15} numClass={open.progress >= open.goal ? 'text-[var(--fuel)]' : ''} /></div>
              </div>
            </div>
            <div className="mt-4 rounded-2xl bg-secondary/70 px-3 py-2.5 text-[12.5px] text-muted-foreground">{open.progress >= open.goal ? 'Done for this week. The XP is already in your total.' : `${open.goal - open.progress} to go before Friday night. Quests reset every Saturday.`}</div>
          </div>
        )}
      </Drawer>
    </>
  )
}

/** Compact XP + level card (alone Today): one tap opens Progress. */
export function XpMini({ game }: { game: Game }) {
  const lv = game.level; const r = 24, c = 2 * Math.PI * r
  return (
    <Card className="relative mt-3 flex items-center gap-3 overflow-hidden p-3" onClick={() => go('progress')} data-xp-mini={lv.xp}>
      <div className="pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full opacity-35 blur-2xl" style={{ background: BRAND.xp.color }} />
      <div className="relative grid h-[58px] w-[58px] shrink-0 place-items-center">
        <svg viewBox="0 0 58 58" className="absolute inset-0 -rotate-90"><circle cx="29" cy="29" r={r} fill="none" stroke="var(--secondary)" strokeWidth="6" /><motion.circle cx="29" cy="29" r={r} fill="none" stroke={BRAND.xp.color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - lv.pct) }} transition={{ duration: 0.9 }} /></svg>
        <span className="num text-[20px] font-black">{lv.level}</span>
        <XpIcon size={17} className="absolute -bottom-0.5 -right-0.5" />
      </div>
      <div className="relative min-w-0 flex-1">
        <div className="flex items-center gap-2"><span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Level {lv.level}</span><span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: BRAND.xp.gradient }}>{game.title}</span></div>
        <div className="num text-[22px] font-black leading-tight" style={{ color: BRAND.xp.color }}>{lv.xp.toLocaleString('en-US')} <span className="text-[12px] font-bold">XP</span></div>
        <div className="text-[11.5px] text-muted-foreground"><span className="font-semibold text-[var(--fuel)]">+{game.xpWeek}</span> this week · {(lv.span - lv.into).toLocaleString('en-US')} to level {lv.level + 1}{game.streakDays ? <> · <Flame size={11} className="inline text-[var(--move)]" /> {game.streakDays}</> : null}</div>
      </div>
    </Card>
  )
}

export function WeightGoal({ game }: { game: ReturnType<typeof useGame> }) {
  const w = game.weight
  if (!w?.now || !w.target || !w.start) return null
  const total = Math.abs(w.start - w.target) || 1
  const done = Math.max(0, Math.min(total, w.start > w.target ? w.start - w.now : w.now - w.start))
  const left = Math.round(Math.abs(w.now - w.target) * 10) / 10
  const pct = done / total
  return (
    <Card className="mt-2 p-3" data-weight-goal>
      <div className="flex items-end justify-between"><div><div className="text-[11.5px] text-muted-foreground">Toward your target</div><div className="num text-[22px] font-bold leading-tight">{w.now}<span className="text-[12px] font-medium text-muted-foreground"> kg</span></div></div><div className="text-right text-[12px] text-muted-foreground"><div className="num font-semibold text-foreground">{w.target} kg</div>target</div></div>
      <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-secondary"><motion.div initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full bg-[var(--fuel)]" /></div>
      <div className="mt-1.5 flex justify-between text-[12px] text-muted-foreground"><span>Started {w.start} kg</span><span className="font-semibold text-foreground">{left <= 0 ? 'Target reached' : `${Math.round(done * 10) / 10} kg down · ${left} to go`}</span></div>
    </Card>
  )
}
