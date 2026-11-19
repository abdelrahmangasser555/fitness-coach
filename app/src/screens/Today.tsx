import { coachLabel } from '@/lib/utils'
import { XpIcon } from '@/components/currency'
import { motion } from 'framer-motion'
import { ChevronRight, Repeat, Sparkles, Info } from 'lucide-react'
import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Card, Chip, SectionTitle, Segmented, Bar, Button } from '@/components/ui'
import { Rings } from '@/components/rings'
import { Fx, type FxName } from '@/components/fx'
import { Char } from '@/components/char'
import { useKey, useStoreVersion } from '@/lib/hooks'
import { go, getDay, getPlan, updateDay, useDay, useProfile, useToday, money } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { openCtx } from '@/lib/ctx'
import { K, adaptiveTarget, baseTargets, fmtDate, gymWindow, sessionFor, sumMacros, type BodyDay, type CoachNote, type DayPlan, type Loc, type Pantry } from '@/lib/model'
import { autoPlan } from '@/lib/planner'
import { InstallCard } from '@/screens/More'
import { NotifyCard } from '@/components/notify'
import { Avatar } from '@/components/avatar'
import { VBadge } from '@/components/badges'
import { CoachTimer } from '@/components/coach-timer'
import { StreakPanel, MilestoneCelebration } from '@/components/streaks'
import { LocationCard } from '@/components/location'
import { nowLoc, useStreaks } from '@/lib/live'
import { useTogether, shareCore, ALL_ON } from '@/lib/together'
import { MeAvatar } from '@/components/peer-avatar'
import { useGame } from '@/lib/use-game'
import { Mascot } from '@/components/mascot'
import { useTodayWorkout } from '@/components/training'
import { useCoachUnread, coachMood } from '@/lib/coachchat'
import { useCoachEta } from '@/screens/Talk'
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
  const [showAlt, setShowAlt] = useState(false)
  const loc = nowLoc(date) ?? day?.location
  const streaks = useStreaks(p)
  const tv = useTogether()
  const tw = useTodayWorkout()
  const coachUnread = useCoachUnread(); const eta = useCoachEta()
  const partner = tv.couple?.status === 'active' ? tv.couple.partner : undefined
  const meShare = shareCore(p, tv.code ?? '', ALL_ON)
  const ctxs = useContexts(); const ctx = useActiveCtx(ctxs)
  const showCouple = ctx === 'partner' && !!partner
  const eaten = sumMacros(day?.meals ?? [])
  const adapt = adaptiveTarget(p, date, getDay, getPlan)
  const base = baseTargets(p)
  const tKcal = coachPlan?.targets?.kcal ?? adapt.today
  const tProt = coachPlan?.targets?.protein ?? base.protein
  const trainMin = (day?.workouts ?? []).reduce((a, w) => a + w.minutes, 0)
  const { main, alt, isGymDay } = sessionFor(p, date, loc)
  const session = showAlt ? alt : main
  const plan = coachPlan ?? autoPlan(p, date, tKcal, tProt, pantry, loc)
  const pending = (day?.meals ?? []).filter((m) => m.status === 'pending').length
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const daysIn = Math.max(0, adapt.days.findIndex((d) => d.date === date))
  const expectedSoFar = adapt.days.slice(0, daysIn).reduce((a, d) => a + d.target, 0)
  const note = notes?.[notes.length - 1]
  const allDone = eaten.kcal > 0 && eaten.kcal <= tKcal * 1.05 && eaten.protein >= tProt * 0.9 && trainMin >= 20

  return (
    <div>
      {ctxs.length > 0 && <ContextWheel items={ctxs} active={ctx} />}
      <RequestBanner requests={tv.requests} />
      {ctx === 'family' && <FamilyBoard />}
      {ctx?.startsWith('g:') && <GroupBoard code={ctx.slice(2)} />}
      {showCouple ? (<>
        <div className="flex justify-end"><CoachTimer /><LevelChip /></div>
        <CoupleBoard me={meShare} partner={partner} myAvatar={p.avatar} />
        <HeadToHead me={meShare} partner={partner} />
      </>) : (<>
      {ctxs.length === 0 && <div className="flex items-center gap-3 pt-1">
          <MeAvatar id={p.avatar} sex={p.sex} size={52} ring="var(--gold)"  />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><span className="truncate text-[12.5px] font-medium uppercase tracking-wide text-muted-foreground">{fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}</span><CoachTimer /><LevelChip /></div>
            <h1 className="truncate text-[27px] font-bold leading-tight tracking-tight">{greet}{p.name ? `, ${p.name.split(' ')[0]}` : ''}</h1>
          </div>
        </div>}
        {ctxs.length === 0 && <div data-partner-code={tv.code || ''}><TogetherStart /></div>}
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

      <motion.button whileTap={{ scale: 0.97 }} onClick={() => go('talk')} data-action="talk-coach" className="relative mt-2.5 flex w-full items-center gap-3 overflow-hidden rounded-[24px] bg-gradient-to-r from-[#2bb59a]/25 via-card to-card p-2.5 pr-3 text-left ring-1 ring-[#2bb59a]/40">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#5fe0c0] to-[#2bb59a]"><Mascot mood={coachUnread ? coachMood() : 'happy'} size={52} className="mt-1.5" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[16px] font-extrabold leading-tight">Talk to {coachLabel(p.coachName)}</span><span className="block truncate text-[12px] text-muted-foreground">{coachUnread ? `${coachUnread} new message${coachUnread > 1 ? 's' : ''} for you` : `Available within ${eta} min · English, عربي or Franco`}</span></span>
        {coachUnread > 0 ? <span className="num rounded-full bg-[var(--move)] px-2 py-0.5 text-[12px] font-extrabold text-white">{coachUnread}</span> : <ChevronRight size={18} className="text-muted-foreground" />}
      </motion.button>

      <LocationCard p={p} date={date} isGymDay={isGymDay} />
      {showCouple && <StreakPanel s={streaks} />}
      {showCouple && partner && <div className="mt-3"><SharedDetails s={partner} /></div>}

      <NotifyCard />

      <Card className="mt-3">
        <div className="flex items-center gap-5">
          <Rings size={150} stroke={16} rings={[
            { value: eaten.kcal, max: tKcal, from: 'var(--move)', to: 'var(--move-2)' },
            { value: eaten.protein, max: tProt, from: 'var(--fuel)', to: 'var(--fuel-2)' },
            { value: trainMin, max: tw.workout.minutes || 20, from: 'var(--train)', to: 'var(--train-2)' },
          ]} />
          <div className="min-w-0 flex-1 space-y-3">
            <RingStat label="Fuel" color="var(--move)" v={eaten.kcal} t={tKcal} unit="kcal" />
            <RingStat label="Protein" color="var(--fuel)" v={eaten.protein} t={tProt} unit="g" />
            <RingStat label="Train" color="var(--train)" v={trainMin} t={tw.workout.minutes || 20} unit="min" />
          </div>
        </div>
        {pending > 0 && <div className="mt-3 flex items-center gap-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px]"><VBadge state="pending" compact /><span className="text-muted-foreground">{pending} meal{pending > 1 ? 's' : ''} waiting for your coach to verify</span></div>}
        {adapt.adj !== 0 && !coachPlan?.targets?.kcal && <div className="mt-3 flex items-start gap-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px] text-muted-foreground"><Info size={14} className="mt-0.5 shrink-0" />{adapt.adj < 0 ? `${Math.abs(adapt.adj)} kcal lighter today to balance earlier in the week. No stress, it evens out.` : `+${adapt.adj} kcal today, you’ve been under. Fuel the training.`}</div>}
        {base.estimated && <button onClick={() => go('settings')} className="mt-3 flex w-full items-center gap-2 rounded-xl bg-[var(--gold)]/12 px-3 py-2 text-left text-[12.5px] text-[var(--gold)]"><Sparkles size={14} /> Add age, height & weight for exact targets <ChevronRight size={14} className="ml-auto" /></button>}
      </Card>

      {allDone && (
        <Card className="mt-3 flex items-center gap-3 bg-gradient-to-br from-[var(--move)]/15 to-[var(--train)]/10">
          <Char name="celebrate" size={84} />
          <div><div className="text-[16px] font-bold">All rings closed!</div><div className="text-[13px] text-muted-foreground">Fuel on target, protein hit, training done. That’s how the belly goes.</div></div>
        </Card>
      )}

      <div className="mt-3 grid grid-cols-4 gap-2">
        {([['food', 'Log food', () => openSheet({ kind: 'food' })], ['calendar', 'Records', () => go('train')], ['bodyscan', 'Scan', () => openSheet({ kind: 'scan' })], ['flame', 'Streaks', () => go('streaks')]] as [FxName, string, () => void][]).map(([fx, l, f]) => (
          <motion.button whileTap={{ scale: 0.94 }} key={fx} onClick={f} className="flex flex-col items-center gap-1.5 rounded-[20px] bg-card py-3 ring-1 ring-border">
            <Fx name={fx} size={44} /><span className="text-[11.5px] font-semibold">{l}</span>
          </motion.button>
        ))}
      </div>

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

      <SectionTitle sub="Overshoot one day, the next 1-2 days ease off gently">This week’s fuel budget</SectionTitle>
      <Card>
        <div className="flex items-baseline justify-between"><div className="num text-[24px] font-bold">{adapt.weekEaten.toLocaleString()}<span className="ml-1 text-[13px] font-medium text-muted-foreground">/ {adapt.weekTarget.toLocaleString()} kcal</span></div><span className="text-[12px] text-muted-foreground">Sat → Fri</span></div>
        <Bar className="mt-3 h-3" value={adapt.weekEaten} max={adapt.weekTarget} marker={expectedSoFar + tKcal} />
        <div className="mt-4 grid grid-cols-7 gap-1.5">
          {adapt.days.map((d) => { const pct = Math.min(1.25, d.eaten / d.target); const isT = d.date === date; return (
            <div key={d.date} className="flex flex-col items-center gap-1">
              <div className="relative h-16 w-full overflow-hidden rounded-lg bg-secondary">
                <motion.div initial={{ height: 0 }} animate={{ height: `${(pct / 1.25) * 100}%` }} className="absolute bottom-0 w-full rounded-lg" style={{ background: d.eaten > d.target * 1.05 ? 'var(--gold)' : 'var(--move)' }} />
                <div className="absolute w-full border-t border-dashed border-foreground/40" style={{ bottom: `${(1 / 1.25) * 100}%` }} />
              </div>
              <span className={`text-[10.5px] font-semibold ${isT ? 'text-foreground' : 'text-muted-foreground'}`}>{fmtDate(d.date, { weekday: 'narrow' })}</span>
              <span className="num text-[9.5px] text-muted-foreground">{d.target}</span>
            </div>) })}
        </div>
      </Card>
      <InstallCard />
    </div>
  )
}
function RingStat({ label, color, v, t, unit }: { label: string; color: string; v: number; t: number; unit: string }) {
  return (
    <div>
      <div className="text-[12px] font-semibold" style={{ color }}>{label}</div>
      <div className="num text-[20px] font-bold leading-tight">{Math.round(v).toLocaleString()}<span className="text-[13px] font-medium text-muted-foreground">/{Math.round(t).toLocaleString()} {unit}</span></div>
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
