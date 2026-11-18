import { useState } from 'react'
// Edit profile in place (Settings → Profile → Edit). Saves only what changed; no re-onboarding.
// Body stats feed the auto targets immediately; the coach's 15-minute tick sees `profile` changed and re-plans.
import { Check } from 'lucide-react'
import { Mascot } from './mascot'
import { CoachNameSheet } from './coach-name'
import { Button, Input, Label, Segmented, Sheet } from '@/components/ui'
import { toast, updateProfile } from '@/lib/app'
import type { DayKind, GymTime, Profile } from '@/lib/model'
import { cn } from '@/lib/utils'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const BODY: (keyof Profile)[] = ['sex', 'age', 'heightCm', 'weightKg', 'gymDaysPerWeek']

export function ProfileEditSheet({ open, onClose, p, onFullSetup }: { open: boolean; onClose: () => void; p: Profile; onFullSetup?: () => void }) {
  const [f, setF] = useState<Profile>(p); const [was, setWas] = useState(false); const [nameOpen, setNameOpen] = useState(false)
  if (open && !was) { setWas(true); setF(p) }
  if (!open && was) setWas(false)
  const up = (x: Partial<Profile>) => setF((v) => ({ ...v, ...x }))
  const num = (k: 'age' | 'heightCm' | 'weightKg') => (e: React.ChangeEvent<HTMLInputElement>) => up({ [k]: e.target.value === '' ? undefined : +e.target.value } as Partial<Profile>)
  const save = async () => {
    const keys = (Object.keys(f) as (keyof Profile)[]).filter((k) => JSON.stringify(f[k]) !== JSON.stringify(p[k]))
    if (!keys.length) { onClose(); return }
    const body = keys.some((k) => BODY.includes(k)); const setBy = p.targets?.setBy
    await updateProfile((x) => {
      const n: Profile = { ...x }; for (const k of keys) (n as unknown as Record<string, unknown>)[k] = f[k]
      // auto targets recompute from the new numbers; targets you or the coach set are kept (the coach re-plans on its next run)
      if (body && (!setBy || setBy === 'auto')) delete n.targets
      return n
    })
    toast(body && setBy === 'me' ? 'Saved. Your own targets are kept; clear them in Daily targets to recalculate.' : body && setBy === 'coach' ? 'Saved. Your coach will update your targets on the next run.' : 'Profile updated')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} tall title="Edit profile">
      <div data-profile-edit>
        <Label>Name</Label><Input value={f.name} onChange={(e) => up({ name: e.target.value })} data-pf="name" />
        <Label>Sex</Label><Segmented value={f.sex} onChange={(v) => up({ sex: v })} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
        <div className="grid grid-cols-3 gap-2">
          <div><Label>Age</Label><Input inputMode="numeric" value={f.age ?? ''} onChange={num('age')} data-pf="age" /></div>
          <div><Label>Height (cm)</Label><Input inputMode="numeric" value={f.heightCm ?? ''} onChange={num('heightCm')} data-pf="height" /></div>
          <div><Label>Weight (kg)</Label><Input inputMode="decimal" value={f.weightKg ?? ''} onChange={num('weightKg')} data-pf="weight" /></div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><Label>Target weight (kg)</Label><Input inputMode="decimal" value={f.targetWeightKg ?? ''} onChange={(e) => up({ targetWeightKg: e.target.value === '' ? undefined : +e.target.value })} data-pf="target" /></div>
          <div><Label>Coach name</Label><button type="button" onClick={() => setNameOpen(true)} data-pf="coach" className="flex h-11 w-full items-center gap-2 rounded-xl bg-secondary px-3 text-left text-[15px] font-semibold"><Mascot size={26} className="drop-shadow-none" /><span className="truncate">{f.coachName ? f.coachName.replace(/^coach\s+/i, '') : <span className="font-normal text-muted-foreground">Name them</span>}</span></button>
            <CoachNameSheet open={nameOpen} onClose={() => setNameOpen(false)} value={f.coachName ?? ''} onSave={(n) => up({ coachName: n })} /></div>
        </div>
        <Label>Goal</Label><textarea value={f.goal} onChange={(e) => up({ goal: e.target.value })} className="min-h-20 w-full rounded-2xl bg-secondary px-4 py-3 text-[15px] outline-none" />
        <Label hint="tap to cycle office → home → off">Your week</Label>
        <div className="grid grid-cols-7 gap-1">
          {DOW.map((d, i) => { const v = f.weekPattern?.[i] ?? 'home'; const nx: Record<DayKind, DayKind> = { office: 'home', home: 'off', off: 'office' }
            return <button key={d} data-week={i} onClick={() => up({ weekPattern: { ...f.weekPattern, [i]: nx[v] } })} className={cn('flex flex-col items-center rounded-2xl py-2 text-[11px] font-semibold ring-1', v === 'office' ? 'bg-[var(--train)]/15 ring-[var(--train)]/40' : v === 'home' ? 'bg-[var(--fuel)]/15 ring-[var(--fuel)]/40' : 'bg-secondary ring-border')}>{d}<span className="text-[10px] font-medium capitalize opacity-70">{v}</span></button> })}
        </div>
        <Label>Work hours</Label><Input value={f.workHours ?? ''} onChange={(e) => up({ workHours: e.target.value })} placeholder="e.g. 09:00–17:00" />
        <Label>Gym days a week</Label>
        <Segmented value={String(f.gymDaysPerWeek ?? 3)} onChange={(v) => up({ gymDaysPerWeek: +v })} options={['2', '3', '4', '5', '6'].map((v) => ({ value: v, label: v }))} />
        <Label>Usual training time</Label>
        <Segmented value={f.gymTime} onChange={(v) => up({ gymTime: v as GymTime })} options={[{ value: 'early', label: 'Early' }, { value: 'after3', label: 'After 3' }, { value: 'evening', label: 'Evening' }, { value: 'custom', label: 'Custom' }]} />
        {f.gymTime === 'custom' && <Input className="mt-2" type="time" value={f.gymTimeCustom ?? '18:00'} onChange={(e) => up({ gymTimeCustom: e.target.value })} />}
        <Button className="mt-5 w-full" size="lg" variant="move" onClick={save} data-pf-save><Check size={18} />Save changes</Button>
        {onFullSetup && <button onClick={() => { onClose(); onFullSetup() }} className="mt-3 w-full text-center text-[12.5px] text-muted-foreground underline">Redo the full setup instead</button>}
      </div>
    </Sheet>
  )
}
