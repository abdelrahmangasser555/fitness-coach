import { cn, coachLabel } from '@/lib/utils'
import { XpIcon } from '@/components/currency'
import { motion } from 'framer-motion'
import { ChevronRight, Repeat } from 'lucide-react'
import { Card, Chip, SectionTitle } from '@/components/ui'
import { MiniRings } from '@/components/fuel'
import { Quests, XpMini } from '@/components/me-game'
import { BRAND } from '@/config/branding'
import { Fx, type FxName } from '@/components/fx'
import { useKey, useStoreVersion } from '@/lib/hooks'
import { go, getDay, getPlan, useDay, useProfile, useToday, money } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { openCtx } from '@/lib/ctx'
import { K, adaptiveTarget, baseTargets, fmtDate, gymWindow, locationOn, sessionFor, type BodyDay, type CoachNote, type DayPlan, type Pantry } from '@/lib/model'
import { autoPlan } from '@/lib/planner'
import { InstallCard } from '@/screens/More'
import { NotifyCard } from '@/components/notify'
import { CoachTimer } from '@/components/coach-timer'
import { StreakPanel, MilestoneCelebration } from '@/components/streaks'
import { LocationCard } from '@/components/location'
import { nowLoc, useStreaks } from '@/lib/live'
import { useTogether, shareCore, ALL_ON } from '@/lib/together'
import { MeAvatar } from '@/components/peer-avatar'
import { useGame } from '@/lib/use-game'
import { useTodayWorkout } from '@/components/training'
import { CoupleBoard, HeadToHead, RequestBanner, SharedDetails } from '@/components/together'
import { ContextWheel, TogetherStart, useActiveCtx, useContexts } from '@/components/wheel'
import { FamilyBoard, GroupBoard } from '@/components/groups'

export default function Today() {
  useStoreVersion()
  const p = useProfile()!
  const date = useToday()
  const day = useDay(date)
  const coachPlan = useKey<DayPlan>(K.plan(date))
  const pantry = useKey<Pantry>(K.pantry)
  const notes = useKey<CoachNote[]>(K.notes)
  const body = useKey<BodyDay>(K.body(date))
  const loc = nowLoc(date) ?? day?.location
  const streaks = useStreaks(p)
  const tv = useTogether()
  const tw = useTodayWorkout()
  const partner = tv.couple?.status === 'active' ? tv.couple.partner : undefined
  const meShare = shareCore(p, tv.code ?? '', ALL_ON)
  const ctxs = useContexts(); const ctx = useActiveCtx(ctxs)
  const showCouple = ctx === 'partner' && !!partner
  const adapt = adaptiveTarget(p, date, getDay, getPlan)
  const base = baseTargets(p)
  const tKcal = coachPlan?.targets?.kcal ?? adapt.today
  const tProt = coachPlan?.targets?.protein ?? base.protein
  const trainMin = (day?.workouts ?? []).reduce((a, w) => a + w.minutes, 0)
  const { isGymDay } = sessionFor(p, date, loc)
  const plan = coachPlan ?? autoPlan(p, date, tKcal, tProt, pantry, loc)
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const note = notes?.[notes.length - 1]

  return (
    <div>
      {ctxs.length > 0 && <ContextWheel items={ctxs} active={ctx} beside={<MiniRings size={34} />} />}
      <RequestBanner requests={tv.requests} />
      {ctx === 'family' && <FamilyBoard />}
      {ctx?.startsWith('g:') && <GroupBoard code={ctx.slice(2)} />}
      {showCouple ? (<>
        <div className="flex justify-end"><CoachTimer /><LevelChip /></div>
        <CoupleBoard me={meShare} partner={partner} myAvatar={p.avatar} />
        <HeadToHead me={meShare} partner={partner} />
      </>) : (<>
      {ctxs.length === 0 && <div className="pt-1" data-alone-header>
          <div className="flex items-center gap-3">
            <div className="flex shrink-0 items-center gap-1.5"><MeAvatar id={p.avatar} sex={p.sex} size={52} ring="var(--gold)" /><MiniRings size={40} /></div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
              <h1 className="line-clamp-2 text-[22px] font-bold leading-[1.15] tracking-tight" data-greeting>{greet}{p.name ? `, ${p.name.split(' ')[0]}` : ''}</h1>
            </div>
          </div>
          <div className="mt-2.5 flex"><CoachTimer /></div>
        </div>}
        {ctxs.length === 0 && <AloneToday tKcal={tKcal} tProt={tProt} trainT={tw.workout.minutes || 20} />}
        {ctxs.length > 0 && <div className="mt-2 flex items-center justify-between"><span className="text-[12.5px] font-medium uppercase tracking-wide text-muted-foreground">{greet}{p.name ? `, ${p.name.split(' ')[0]}` : ''}</span><CoachTimer /><LevelChip /></div>}
        {tv.couple?.status === 'pending' && ctx === 'partner' && <button onClick={() => openCtx({ kind: 'partnerOpts' })} className="mt-3 flex w-full items-center gap-2 rounded-2xl bg-secondary/70 px-3 py-2 text-left text-[12.5px] text-muted-foreground"><Fx name="link" size={22} />Waiting for {tv.couple.name ?? 'your partner'} to accept your link…</button>}
        <StreakPanel s={streaks} />
      </>)}
      <MilestoneCelebration s={streaks} />

      <div className="mt-3 grid grid-cols-2 gap-2.5" data-primary-actions>
        <motion.button whileTap={{ scale: 0.96 }} onClick={() => openSheet({ kind: 'train' })} data-action="start-training"
          className="relative flex min-h-[148px] flex-col items-start justify-between overflow-hidden rounded-[26px] bg-gradient-to-br from-[var(--train)] to-[var(--train-2)] p-3.5 text-left text-black shadow-[0_10px_30px_-10px_var(--train)]">
          <motion.div animate={{ rotate: [0, -5, 5, 0] }} transition={{ repeat: Infinity, duration: 3, repeatDelay: 1.5 }}><Fx name="train" size={64} /></motion.div>
          <div><div className="text-[18px] font-extrabold leading-tight">Start training</div><div className="text-[11.5px] font-medium opacity-75">{trainMin ? `${trainMin} min today ✓` : 'Inside or at the gym'}</div></div>
          <ChevronRight className="absolute right-3 top-3 opacity-60" size={18} />
        </motion.button>
        <motion.button whileTap={{ scale: 0.96 }} onClick={() => openSheet({ kind: 'photo' })} data-action="take-snap"
          className="relative flex min-h-[148px] flex-col items-start justify-between overflow-hidden rounded-[26px] bg-gradient-to-br from-[var(--move)] to-[var(--move-2)] p-3.5 text-left text-white shadow-[0_10px_30px_-10px_var(--move)]">
          <motion.div animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 2.6 }}><Fx name="photo" size={64} /></motion.div>
          <div><div className="text-[18px] font-extrabold leading-tight">{body?.photos?.length ? 'Snap ✓' : 'Take a snap'}</div><div className="text-[11.5px] font-medium opacity-85">{body?.photos?.length ? 'Add another angle' : streaks.snap.atRisk ? `Save your ${streaks.snap.days}-day streak` : 'Daily progress photo'}</div></div>
          <ChevronRight className="absolute right-3 top-3 opacity-60" size={18} />
        </motion.button>
      </div>

      <div className="mt-2.5 grid grid-cols-4 gap-2" data-quick-actions>
        <QuickTile fx="food" label="Log food" k="food" onClick={() => openSheet({ kind: 'food' })} />
        <QuickTile fx="calendar" label="Records" k="records" onClick={() => go('calendar')} />
        <ProgressTile />
        <QuickTile fx="flame" label="Streaks" k="streaks" onClick={() => go('streaks')} />
      </div>

      {locationOn(p) && <LocationCard p={p} date={date} isGymDay={isGymDay} />}
      {showCouple && <StreakPanel s={streaks} />}
      {showCouple && partner && <div className="mt-3"><SharedDetails s={partner} /></div>}

      <NotifyCard />

      {note && (
        <Card className="mt-3" onClick={() => go('talk')}>
          <div className="flex items-start gap-3">
            <Fx name="app" size={40} />
            <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{coachLabel(p.coachName)}</span><span className="text-[11px] text-muted-foreground">{fmtDate(note.date)}</span></div><div className="mt-0.5 font-semibold">{note.title}</div><div className="mt-0.5 line-clamp-3 text-[13.5px] text-muted-foreground">{note.body}</div></div>
          </div>
        </Card>
      )}

      <SectionTitle sub={tw.gymDay && tw.gymAllowed ? `Gym day · ${gymWindow(p)}` : tw.why} action={<button onClick={() => openSheet({ kind: 'train', today: true })} className="flex items-center gap-1 text-[13px] font-medium text-[var(--train)]" data-swap-open><Repeat size={14} /> Swap</button>}>Today’s workout</SectionTitle>
      <Card onClick={() => openSheet({ kind: 'train', today: true })} className="relative overflow-hidden" data-today-card={tw.workout.id}>
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-25 blur-2xl" style={{ background: 'var(--train)' }} />
        <div className="relative flex items-center gap-3">
          <Fx name={tw.workout.icon as FxName} size={84} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap gap-1.5"><Chip tone="train">{tw.workout.place === 'gym' ? 'Gym' : loc === 'office' ? 'Office' : 'Home'}</Chip><Chip>{tw.workout.minutes} min</Chip><Chip>~{tw.workout.kcal} kcal</Chip></div>
            <div className="mt-1.5 text-[20px] font-extrabold leading-tight" data-today-card-title>{tw.workout.title}</div>
            <div className="text-[13px] text-muted-foreground">{tw.where === 'out' ? 'Best when you get home · tap to start' : tw.workout.sub}</div>
          </div>
          <ChevronRight className="text-muted-foreground" />
        </div>
        {(day?.workouts?.length ?? 0) > 0 && <div className="relative mt-3 text-[12.5px] text-[var(--train)]">✓ Logged: {day!.workouts.map((w) => `${w.title} (${w.minutes} min)`).join(', ')}</div>}
      </Card>

      <SectionTitle sub={plan.by === 'coach' ? 'Planned by your coach' : 'Auto plan, your coach refines it daily'} action={<Chip tone={plan.by === 'coach' ? 'fuel' : 'muted'}>{tKcal} kcal</Chip>}>Today’s meals</SectionTitle>
      <Card className="divide-y divide-border p-0">
        {plan.meals.map((m, i) => (
          <div key={i} className="flex items-start gap-3 px-4 py-3.5">
            <div className="mt-0.5 w-14 shrink-0"><div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{m.slot}</div><div className="num text-[12px] text-muted-foreground">{m.time}</div></div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold leading-snug">{m.title}</div>
              {m.items && <div className="mt-0.5 text-[12.5px] text-muted-foreground">{m.items.join(' · ')}</div>}
              <div className="mt-1.5 flex flex-wrap gap-1.5">{m.where && <Chip>{m.where}</Chip>}{m.kcal != null && <Chip tone="move">{m.kcal} kcal</Chip>}{m.protein != null && <Chip tone="fuel">{m.protein} g P</Chip>}{!!m.cost && <Chip tone="gold">{money(m.cost)}</Chip>}</div>
            </div>
          </div>
        ))}
        {plan.note && <div className="px-4 py-3 text-[12.5px] text-muted-foreground">{plan.note}</div>}
      </Card>

      {ctxs.length === 0 && <div className="mt-4" data-partner-code={tv.code || ''}><TogetherStart /></div>}
      <InstallCard />
    </div>
  )
}
/** Small level badge in the header: the game is one tap away from Today. */
function LevelChip() {
  const g = useGame()
  return (
    <button type="button" aria-label={`Level ${g.level.level}, open Progress`} data-level-chip={g.level.level} onClick={() => go('progress')} className="relative ml-auto grid h-7 w-7 shrink-0 place-items-center">
      <svg viewBox="0 0 28 28" className="absolute inset-0 -rotate-90"><circle cx="14" cy="14" r="11.5" fill="var(--secondary)" stroke="var(--border)" strokeWidth="3" /><circle cx="14" cy="14" r="11.5" fill="none" stroke="var(--violet)" strokeWidth="3" strokeDasharray={72.3} strokeDashoffset={72.3 * (1 - g.level.pct)} strokeLinecap="round" /></svg>
      <span className="num relative text-[11px] font-black">{g.level.level}</span>
      <XpIcon size={11} className="absolute -bottom-1 -right-1" />
    </button>
  )
}

/** One of the four quick tiles under Start training / Snap. */
function QuickTile({ fx, label, k, onClick }: { fx: FxName; label: string; k: string; onClick: () => void }) {
  return (
    <motion.button whileTap={{ scale: 0.94 }} onClick={onClick} data-quick={k} className="flex flex-col items-center gap-1.5 rounded-[20px] bg-card py-3 ring-1 ring-border">
      <Fx name={fx} size={44} /><span className="text-[11.5px] font-semibold">{label}</span>
    </motion.button>
  )
}
/** Progress tile: my level with the XP to the next level as a ring around it. */
function ProgressTile() {
  const g = useGame(); const r = 19, c = 2 * Math.PI * r
  return (
    <motion.button whileTap={{ scale: 0.94 }} onClick={() => go('progress')} data-quick="progress" data-level-tile={g.level.level} aria-label={`Progress, level ${g.level.level}`} className="flex flex-col items-center gap-1.5 rounded-[20px] bg-card py-3 ring-1 ring-border">
      <span className="relative grid h-11 w-11 place-items-center">
        <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90"><circle cx="22" cy="22" r={r} fill="none" stroke="var(--secondary)" strokeWidth="4.5" /><motion.circle cx="22" cy="22" r={r} fill="none" stroke={BRAND.xp.color} strokeWidth="4.5" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - g.level.pct) }} transition={{ duration: 0.9 }} /></svg>
        <span className="num text-[16px] font-black">{g.level.level}</span>
        <XpIcon size={14} className="absolute -bottom-0.5 -right-1" />
      </span>
      <span className="text-[11.5px] font-semibold">Progress</span>
    </motion.button>
  )
}
/** No partner, family or group: Today shows my own game instead of a board: XP and level, today's targets, quests. */
function AloneToday({ tKcal, tProt, trainT }: { tKcal: number; tProt: number; trainT: number }) {
  const g = useGame(); const w = g.weight
  const rows: [FxName, string, string, string][] = [
    ['food', 'Fuel', `${tKcal.toLocaleString()} kcal`, 'var(--move)'],
    ['progress', 'Protein', `${tProt} g`, 'var(--fuel)'],
    ['workout', 'Train', `${trainT} min`, 'var(--train)'],
    ...(w?.target ? [['medal', 'Weight', `${w.target} kg`, 'var(--violet)'] as [FxName, string, string, string]] : []),
  ]
  return (
    <div data-alone-today>
      <XpMini game={g} />
      <SectionTitle sub="Set from your goal and plan" action={<button onClick={() => go('settings')} className="text-[13px] font-medium text-[var(--violet)]">Edit</button>}>Today’s targets</SectionTitle>
      <div className={cn('grid gap-2', rows.length === 4 ? 'grid-cols-4' : 'grid-cols-3')} data-targets>
        {rows.map(([fx, l, v, c]) => (
          <div key={l} className="flex flex-col items-center rounded-[20px] bg-card px-1 py-2.5 text-center ring-1 ring-border" data-target={l.toLowerCase()}>
            <Fx name={fx} size={30} /><div className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: c }}>{l}</div><div className="num text-[13.5px] font-bold leading-tight">{v}</div>
          </div>
        ))}
      </div>
      <Quests game={g} compact />
    </div>
  )
}
