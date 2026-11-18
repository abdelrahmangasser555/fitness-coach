import { Mascot } from '@/components/mascot'
import { NameDisplay } from '@/components/coach-name'
import { coachLabel } from '@/lib/utils'
import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, Copy, Minus, Plus } from 'lucide-react'
import { Button, Input, Label, Segmented } from '@/components/ui'
import { Fx, type FxName } from '@/components/fx'
import { Char, type CharName } from '@/components/char'
import { AvatarPicker } from '@/components/avatar'
import { store } from '@/lib/store'
import { prettyShareCode } from '@/lib/crypto'
import { DEFAULT_PROFILE, DOW, K, autoTargets, gymDays, gymWindow, type DayKind, type GymTime, type Profile } from '@/lib/model'
import { enablePush, pushSupport } from '@/lib/push'
import { cn } from '@/lib/utils'
import { money, toast } from '@/lib/app'
import { JoinForm, PartnerForm, groupIconSrc } from '@/components/groups'

type Props = { sid: string | null; onSid: (s: string) => Promise<void>; onDone: () => void }

const STEPS: { key: string; fx: FxName; char?: CharName; title: string; sub: string }[] = [
  { key: 'you', char: 'wave', fx: 'app', title: 'Let’s get to know you', sub: 'Your coach adapts everything to this.' },
  { key: 'body', char: 'scale', fx: 'bodyscan', title: 'Your body today', sub: 'Used for calorie and protein targets. Update any time.' },
  { key: 'goal', char: 'lift', fx: 'progress', title: 'What are we building?', sub: 'Pick what matters most.' },
  { key: 'week', char: 'office', fx: 'today', title: 'Your usual week', sub: 'Tap a day to cycle Office → Home → Off.' },
  { key: 'gym', char: 'lift', fx: 'workout', title: 'Gym rhythm', sub: 'Your gym is 5 min from home, so home days are gym days.' },
  { key: 'budget', char: 'food', fx: 'budget', title: 'Monthly food budget', sub: 'Split it the way you actually spend.' },
  { key: 'coach', fx: 'app', title: 'Meet your coach', sub: 'Give your coach a name. Chat with them any time from Home.' },
  { key: 'remind', fx: 'photo', title: 'Gentle reminders', sub: 'Daily snap, meals and training. After a week they move to when you’re usually free at home.' },
  { key: 'together', fx: 'link', title: 'Train together', sub: 'Last step: join a group, add your partner’s code, or join your family. You can skip and do it from Home.' },
  { key: 'done', char: 'celebrate', fx: 'app', title: 'You’re all set', sub: 'You’re signed in. Your partner code is how someone links with you.' },
]
const FOCUS = ['Lower belly fat', 'Firmer muscle', 'Strength', 'Energy', 'Better sleep', 'Flexibility']

function Stepper({ value, onChange, min, max, step = 1, unit, big }: { value?: number; onChange: (n: number) => void; min: number; max: number; step?: number; unit: string; big?: boolean }) {
  const v = value ?? Math.round((min + max) / 2)
  const set = (n: number) => onChange(Math.max(min, Math.min(max, Math.round(n * 10) / 10)))
  return (
    <div className="rounded-3xl bg-secondary p-4">
      <div className="flex items-center justify-between">
        <button onClick={() => set(v - step)} className="grid h-11 w-11 place-items-center rounded-full bg-card ring-1 ring-border active:scale-95"><Minus size={18} /></button>
        <div className={cn('num font-semibold', big ? 'text-[44px]' : 'text-[34px]', value == null && 'text-muted-foreground')}>{value == null ? '—' : v}<span className="ml-1 text-[15px] font-medium text-muted-foreground">{unit}</span></div>
        <button onClick={() => set(v + step)} className="grid h-11 w-11 place-items-center rounded-full bg-card ring-1 ring-border active:scale-95"><Plus size={18} /></button>
      </div>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} className="mt-3 w-full accent-[var(--move)]" />
    </div>
  )
}

export default function Onboarding({ onDone }: Props) {
  const existing = store.get<Profile>(K.profile)
  const [p, setP] = useState<Profile>(() => ({ ...DEFAULT_PROFILE(), ...(existing || {}) }))
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [pushMsg, setPushMsg] = useState<string | null>(null)
  const [tg, setTg] = useState<'g' | 'p' | 'f'>('g')
  const set = (patch: Partial<Profile>) => setP((x) => ({ ...x, ...patch }))
  const targets = useMemo(() => autoTargets(p), [p])

  // links made during setup (group / partner / family) are written straight to the stored profile: keep them
  const save = async (patch: Partial<Profile> = {}) => { const cur = store.get<Profile>(K.profile); const np = { ...p, ...patch, couple: cur?.couple ?? p.couple, family: cur?.family ?? p.family, groups: cur?.groups ?? p.groups }; setP(np); await store.put(K.profile, np) }
  const next = async () => { setDir(1); await save(); setStep((s) => Math.min(STEPS.length - 1, s + 1)) }
  const back = () => { setDir(-1); setStep((s) => Math.max(0, s - 1)) }

  const S = STEPS[step]
  const officeDays = Object.entries(p.weekPattern).filter(([, v]) => v === 'office').map(([k]) => +k)
  const gd = gymDays(p)
  const b = p.budget
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))]">
      <div className="flex items-center gap-3 py-2">
        <button onClick={back} disabled={step === 0} className="grid h-9 w-9 place-items-center rounded-full bg-secondary disabled:opacity-0"><ArrowLeft size={18} /></button>
        <div className="flex flex-1 gap-1.5">
          {STEPS.map((_, i) => <div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary"><motion.div className="h-full rounded-full bg-gradient-to-r from-[var(--move)] to-[var(--move-2)]" animate={{ width: i <= step ? '100%' : '0%' }} /></div>)}
        </div>
        <div className="num w-9 text-right text-[12px] text-muted-foreground">{step + 1}/{STEPS.length}</div>
      </div>
      <AnimatePresence mode="wait" custom={dir}>
        <motion.div key={S.key} custom={dir} initial={{ x: dir * 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -dir * 40, opacity: 0 }} transition={{ duration: 0.22 }} className="flex flex-1 flex-col">
          <div className="mt-4 flex items-end justify-between gap-3">
            <div className="min-w-0 pb-2">
              <Fx name={S.fx} size={44} />
              <h1 className="mt-3 text-[27px] font-bold leading-tight tracking-tight">{S.title}</h1>
              <p className="mt-1 text-[14px] text-muted-foreground">{S.sub}</p>
            </div>
            {S.char && <Char name={S.char} sex={p.sex} size={S.key === 'done' ? 150 : 112} />}
          </div>
          <div className="mt-4 flex-1">
            {S.key === 'you' && (<>
              <Label>Your name</Label>
              <Input value={p.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Gasser" />
              <Label>Sex</Label>
              <Segmented value={p.sex} onChange={(v) => set({ sex: v })} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
              <Label hint="optional">Profile picture</Label>
              <AvatarPicker value={p.avatar} sex={p.sex} onChange={(id) => set({ avatar: id })} />
              <Label hint="optional">Athletic background</Label>
              <Input value={p.athletic ?? ''} onChange={(e) => set({ athletic: e.target.value })} placeholder="e.g. Gymnastics until 17" />
            </>)}
            {S.key === 'together' && (<div data-onb-together>
              <Segmented value={tg} onChange={setTg} options={[{ value: 'g', label: 'Group' }, { value: 'p', label: 'Partner' }, { value: 'f', label: 'Family' }]} />
              <div className="mt-4">
                {tg === 'g' && <><div className="mb-3 flex -space-x-3">{(['girls', 'boys', 'geeks', 'nerds'] as const).map((n) => <img key={n} src={groupIconSrc(n, 48)} className="h-12 w-12 rounded-full ring-2 ring-background" alt="" />)}</div><JoinForm type="g" onJoined={() => toast('You’re in! Tap Continue')} /><p className="mt-2 text-[12px] text-muted-foreground">No invite? Create your own group from Home after setup (+ → Add group).</p></>}
                {tg === 'p' && <PartnerForm />}
                {tg === 'f' && <><Char name="family" size={110} /><JoinForm type="f" onJoined={() => toast('You’re in! Tap Continue')} /></>}
              </div>
            </div>)}
            {S.key === 'body' && (<div className="space-y-3">
              <Label>Age</Label><Stepper value={p.age} onChange={(v) => set({ age: v })} min={14} max={80} unit="yrs" />
              <Label>Height</Label><Stepper value={p.heightCm} onChange={(v) => set({ heightCm: v })} min={140} max={210} unit="cm" />
              <Label>Current weight</Label><Stepper value={p.weightKg} onChange={(v) => set({ weightKg: v })} min={40} max={160} step={0.1} unit="kg" big />
              <Label hint="optional">Target weight</Label><Stepper value={p.targetWeightKg ?? (p.weightKg ? Math.round(p.weightKg * 0.92) : undefined)} onChange={(v) => set({ targetWeightKg: v })} min={40} max={160} step={0.5} unit="kg" />
              {p.targetWeightKg != null && p.weightKg != null && <p className="px-1 text-[12.5px] text-muted-foreground" data-target-weight>{p.targetWeightKg < p.weightKg ? `${Math.round((p.weightKg - p.targetWeightKg) * 10) / 10} kg to lose. Around ${Math.ceil((p.weightKg - p.targetWeightKg) / 0.5)} weeks at a steady 0.5 kg a week, insha Allah.` : p.targetWeightKg > p.weightKg ? `${Math.round((p.targetWeightKg - p.weightKg) * 10) / 10} kg to gain, lean and steady.` : 'Keep your weight, build muscle.'}</p>}
            </div>)}
            {S.key === 'coach' && (<div className="flex flex-col items-center text-center" data-onb-coach>
              <Mascot mood="happy" size={170} bob />
              <Label>Your coach’s name</Label>
              <div data-coach-name className="w-full"><NameDisplay value={p.coachName ?? ''} onChange={(v) => set({ coachName: v })} placeholder="Coach" /></div>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">{['Kemo', 'Salma', 'Captain', 'Zizo', 'Nour'].map((n) => <button key={n} onClick={() => set({ coachName: n })} className={cn('rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1', p.coachName === n ? 'bg-[var(--move)] text-white ring-transparent' : 'bg-secondary ring-border')}>{n}</button>)}</div>
              <p className="mt-3 max-w-[300px] text-[12.5px] text-muted-foreground">Talk to {coachLabel(p.coachName)} in English, Arabic or Franco. Replies show up here as soon as your coach sends them.</p>
            </div>)}
            {S.key === 'goal' && (<>
              <div className="mt-2 flex flex-wrap gap-2">
                {FOCUS.map((f) => { const on = p.focus.includes(f); return (
                  <button key={f} onClick={() => set({ focus: on ? p.focus.filter((x) => x !== f) : [...p.focus, f] })} className={cn('rounded-full px-4 py-2.5 text-[14px] font-medium ring-1 transition', on ? 'bg-[var(--move)] text-white ring-transparent' : 'bg-secondary ring-border')}>{on && <Check size={14} className="-ml-1 mr-1 inline" />}{f}</button>) })}
              </div>
              <Label>In your words</Label>
              <textarea value={p.goal} onChange={(e) => set({ goal: e.target.value })} className="min-h-24 w-full rounded-2xl bg-secondary px-4 py-3 text-[15px] outline-none" />
            </>)}
            {S.key === 'week' && (<>
              <div className="mt-2 grid grid-cols-7 gap-1.5">
                {DOW.map((d, i) => { const v = p.weekPattern[i] ?? 'home'; const nextV: Record<DayKind, DayKind> = { office: 'home', home: 'off', off: 'office' }; return (
                  <button key={d} onClick={() => set({ weekPattern: { ...p.weekPattern, [i]: nextV[v] } })} className={cn('flex flex-col items-center gap-1 rounded-2xl py-3 text-[12px] font-semibold ring-1 transition', v === 'office' ? 'bg-[var(--train)]/15 text-[var(--train)] ring-[var(--train)]/30' : v === 'home' ? 'bg-[var(--fuel)]/15 text-[color-mix(in_oklab,var(--fuel)_70%,var(--foreground))] ring-[var(--fuel)]/30' : 'bg-secondary text-muted-foreground ring-border')}>
                    <span>{d}</span><span className="text-[10px] font-medium uppercase opacity-80">{v}</span>
                  </button>) })}
              </div>
              <div className="mt-3 flex gap-3 px-1 text-[12px] text-muted-foreground"><span><b className="text-[var(--train)]">Office</b> {officeDays.length} days</span><span>· Home days become gym days</span></div>
              <Label hint="helps plan around calls">Work hours</Label>
              <Input value={p.workHours ?? 'Client day 07:00–15:00 Cairo, short-notice morning calls'} onChange={(e) => set({ workHours: e.target.value })} />
            </>)}
            {S.key === 'gym' && (<>
              <Label>Gym days per week</Label>
              <div className="grid grid-cols-3 gap-2">
                {[2, 3, 4].map((n) => <button key={n} onClick={() => set({ gymDaysPerWeek: n })} className={cn('rounded-3xl py-4 ring-1 transition', p.gymDaysPerWeek === n ? 'bg-[var(--move)] text-white ring-transparent' : 'bg-secondary ring-border')}><div className="num text-[30px] font-bold">{n}</div><div className="text-[11px] opacity-80">{n === 2 ? 'busy weeks' : n === 3 ? 'sweet spot' : 'max'}</div></button>)}
              </div>
              <Label>Preferred gym time</Label>
              <div className="grid grid-cols-2 gap-2">
                {([['early', 'Early morning', '06:00, before calls'], ['after3', 'After 3 pm', 'right after client day'], ['evening', 'Evening', '19:00 – 20:00'], ['custom', 'Custom', 'pick a time']] as [GymTime, string, string][]).map(([v, t, s]) => (
                  <button key={v} onClick={() => set({ gymTime: v })} className={cn('rounded-2xl p-3 text-left ring-1 transition', p.gymTime === v ? 'bg-primary text-primary-foreground ring-transparent' : 'bg-secondary ring-border')}><div className="text-[14px] font-semibold">{t}</div><div className="text-[11.5px] opacity-70">{s}</div></button>
                ))}
              </div>
              {p.gymTime === 'custom' && <Input type="time" className="mt-2" value={p.gymTimeCustom ?? '17:00'} onChange={(e) => set({ gymTimeCustom: e.target.value })} />}
              <div className="mt-4 rounded-2xl bg-card p-3 ring-1 ring-border text-[13px]">
                <div className="font-semibold">Suggested gym days</div>
                <div className="mt-1 text-muted-foreground">{gd.map((d) => DOW[d]).join(' · ')} at {gymWindow(p)}. On office days you get a 20-min desk or home session instead.</div>
                {p.gymTime === 'early' && <div className="mt-1 text-[12px] text-[var(--gold)]">Heads-up: client calls can start early, so keep it to 50 minutes.</div>}
              </div>
            </>)}
            {S.key === 'budget' && (<>
              <Label>Total per month</Label>
              <Stepper value={b.total} onChange={(v) => { const r = v / (b.total || 1); set({ budget: { ...b, total: v, out: Math.round(b.out * r), groceries: Math.round(b.groceries * r), other: v - Math.round(b.out * r) - Math.round(b.groceries * r) } }) }} min={1000} max={30000} step={250} unit="EGP" big />
              {([['out', 'Eating out', 'var(--move)'], ['groceries', 'Groceries', 'var(--fuel)']] as const).map(([k, t, c]) => (
                <div key={k} className="mt-4">
                  <div className="flex justify-between px-1 text-[13.5px]"><span className="font-medium">{t}</span><span className="num font-semibold" style={{ color: c }}>{money(b[k])}</span></div>
                  <input type="range" min={0} max={b.total} step={50} value={b[k]} onChange={(e) => { const v = +e.target.value; const other = k === 'out' ? b.groceries : b.out; const fit = Math.min(v, b.total - other); set({ budget: { ...b, [k]: fit, other: b.total - fit - other } }) }} className="mt-2 w-full" style={{ accentColor: c }} />
                </div>
              ))}
              <div className="mt-4 flex justify-between rounded-2xl bg-secondary px-4 py-3 text-[13.5px]"><span>Other (snacks, supplements, coffee)</span><span className="num font-semibold">{money(b.other)}</span></div>
              <div className="mt-3 flex h-3 overflow-hidden rounded-full">
                <div style={{ width: `${(b.out / b.total) * 100}%`, background: 'var(--move)' }} /><div style={{ width: `${(b.groceries / b.total) * 100}%`, background: 'var(--fuel)' }} /><div className="flex-1" style={{ background: 'var(--train)' }} />
              </div>
              <p className="mt-2 px-1 text-[12px] text-muted-foreground">≈ {money(b.total / 30)} a day. Home and mum’s cooking count as free.</p>
            </>)}
            {S.key === 'remind' && (<>
              <div className="space-y-2">
                {([['photo', 'Body photo', 'photo'], ['workout', 'Workout', 'workout']] as const).map(([k, t, fx]) => (
                  <div key={k} className="flex items-center gap-3 rounded-2xl bg-secondary p-3"><Fx name={fx} size={40} /><div className="flex-1 font-medium">{t}</div><input type="time" value={p.reminders[k]} onChange={(e) => set({ reminders: { ...p.reminders, [k]: e.target.value } })} className="rounded-xl bg-card px-3 py-2 ring-1 ring-border" /></div>
                ))}
                {p.reminders.meals.map((m, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-2xl bg-secondary p-3"><Fx name="food" size={40} /><div className="flex-1 font-medium">Meal log {i + 1}</div><input type="time" value={m} onChange={(e) => { const meals = [...p.reminders.meals]; meals[i] = e.target.value; set({ reminders: { ...p.reminders, meals } }) }} className="rounded-xl bg-card px-3 py-2 ring-1 ring-border" /></div>
                ))}
              </div>
              <Button variant="train" className="mt-4 w-full" onClick={async () => { const r = await enablePush(); setPushMsg(r === 'ok' ? 'Notifications are on for this device ✓' : r) }}>Turn on notifications</Button>
              {pushMsg && <p className="mt-2 px-1 text-[13px] text-muted-foreground">{pushMsg}</p>}
              {pushSupport().ios && !pushSupport().standalone && <p className="mt-2 px-1 text-[12px] text-muted-foreground">iPhone: install the app to your Home Screen first, then turn notifications on in More → Notifications.</p>}
            </>)}
            {S.key === 'done' && (<>
              <div className="mt-2 rounded-3xl bg-card p-5 ring-1 ring-border" data-partner-code={prettyShareCode(store.accountCode || '')}>
                <div className="text-[12px] font-medium uppercase tracking-wider text-muted-foreground">Your partner code</div>
                <div className="num mt-1 text-[22px] font-bold tracking-wider">{store.accountCode ? prettyShareCode(store.accountCode) : '…'}</div>
                <Button size="sm" variant="secondary" className="mt-3" onClick={() => { navigator.clipboard?.writeText(store.accountCode ? prettyShareCode(store.accountCode) : ''); toast('Partner code copied') }}><Copy size={14} /> Copy</Button>
                <p className="mt-3 text-[12.5px] text-muted-foreground">Share this with your partner only. Sign in with the same account on another phone and everything is already there.</p>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[['Calories', targets.kcal, 'kcal', 'var(--move)'], ['Protein', targets.protein, 'g', 'var(--fuel)'], ['Gym', p.gymDaysPerWeek, '/wk', 'var(--train)']].map(([l, v, u, c]) => (
                  <div key={l as string} className="rounded-2xl bg-card p-3 ring-1 ring-border"><div className="text-[11.5px] text-muted-foreground">{l}</div><div className="num text-[22px] font-bold" style={{ color: c as string }}>{v}<span className="text-[12px] text-muted-foreground">{u}</span></div></div>
                ))}
              </div>
              {targets.estimated && <p className="mt-2 px-1 text-[12px] text-muted-foreground">Add age, height and weight for precise targets.</p>}
            </>)}
          </div>
          <div className="pt-4">
            {S.key !== 'done'
              ? <Button size="lg" className="w-full" onClick={next}>Continue <ArrowRight size={18} /></Button>
              : <Button size="lg" variant="move" className="w-full" onClick={async () => { await save({ onboarded: true }); onDone() }}>Start training</Button>}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
