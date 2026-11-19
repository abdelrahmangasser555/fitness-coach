import { getPref, setPref } from '@/lib/feedback'
import { Toggle } from '@/components/together'
import { useEffect, useState } from 'react'
import { ArrowLeft, Bell, Sun, ChevronRight, Download, ExternalLink, LogOut, Moon, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import PantryScreen from '@/screens/Pantry'
import { ProfileEditSheet } from '@/components/profile-edit'
import { Bar, Button, Card, Chip, Empty, Input, Label, SectionTitle, Segmented } from '@/components/ui'
import { Fx, type FxName } from '@/components/fx'
import { Char } from '@/components/char'
import { Avatar, AvatarPicker } from '@/components/avatar'
import { openViewer } from '@/lib/viewer'
import { signOut, requestDeletion } from '@/lib/account'
import { SpendLine } from '@/components/charts'
import { useKey, useStoreVersion } from '@/lib/hooks'
import { applyTheme, getDay, getTheme, go, money, toast, updateProfile, useProfile, useToday } from '@/lib/app'
import { auth } from '@/lib/firebase'
import { store } from '@/lib/store'
import { enablePush, disablePush, localNotify, pushSupport } from '@/lib/push'
import { K, addDays, autoTargets, fmtDate, uid, type CoachNote, type Expense, type Pantry } from '@/lib/model'
import { cn, coachLabel } from '@/lib/utils'

type Props = { path: string; onRerunSetup?: () => void; onSignOut?: () => void }

export default function More(props: Props) {
  if (props.path === 'budget') return <Budget />
  if (props.path === 'pantry') return <PantryScreen />
  if (props.path === 'settings') return <Settings {...props} />
  const tiles: [string, FxName, string, string][] = [
    ['calendar', 'calendar', 'Detailed calendar', 'Each day: where you were, food, snaps, training'],
    ['notifications', 'bell', 'Notifications', 'Coach messages, kisses, nudges and memories'],
    ['settings', 'today', 'Profile & settings', 'Targets, reminders, Sync ID, devices'],
  ]
  return (
    <div>
      <h1 className="mt-3 text-[30px] font-bold tracking-tight">More</h1>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        {tiles.map(([path, fx, t, s]) => (
          <Card key={path} onClick={() => go(path)} className="flex items-center gap-3">
            <Fx name={fx} size={52} />
            <div className="min-w-0 flex-1"><div className="font-semibold">{t}</div><div className="text-[13px] text-muted-foreground">{s}</div></div>
            <ChevronRight className="text-muted-foreground" />
          </Card>
        ))}
      </div>
      <InstallCard always />
    </div>
  )
}

function Back({ title, fx, to = 'more' }: { title: string; fx?: FxName; to?: string }) {
  return (
    <div className="mt-2 flex items-center gap-2">
      <button onClick={() => go(to)} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><ArrowLeft size={18} /></button>
      {fx && <Fx name={fx} size={40} />}
      <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
    </div>
  )
}

// ---------------- Budget ----------------
/** This month's food spending (meal costs + logged expenses) against the plan. */
export function monthSpend(p: { budget: { total: number } }, t: string, exps: Expense[]) {
  const ym = t.slice(0, 7); let total = 0
  for (let i = 1; i <= +t.slice(8, 10); i++) for (const m of getDay(`${ym}-${String(i).padStart(2, '0')}`)?.meals ?? []) total += m.cost || 0
  for (const e of exps) total += e.amount
  return { total, budget: p.budget.total, left: p.budget.total - total }
}
export function Budget() {
  useStoreVersion()
  const p = useProfile()!
  const t = useToday()
  const ym = t.slice(0, 7)
  const exps = useKey<Expense[]>(K.exp(ym)) ?? []
  const [amt, setAmt] = useState(''); const [cat, setCat] = useState<Expense['cat']>('groceries'); const [note, setNote] = useState('')
  const daysInMonth = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate()
  const dayN = +t.slice(8, 10)
  const spent = { out: 0, groceries: 0, other: 0 }
  const daily: number[] = Array(daysInMonth).fill(0)
  for (let i = 1; i <= dayN; i++) {
    const d = `${ym}-${String(i).padStart(2, '0')}`
    for (const m of getDay(d)?.meals ?? []) if (m.cost) { const c = m.source === 'outside' ? 'out' : m.source === 'groceries' ? 'groceries' : 'other'; spent[c] += m.cost; daily[i - 1] += m.cost }
  }
  for (const e of exps) { spent[e.cat] += e.amount; daily[+e.date.slice(8, 10) - 1] += e.amount }
  const total = spent.out + spent.groceries + spent.other
  const b = p.budget
  let run = 0
  const chart = daily.slice(0, dayN).map((v, i) => { run += v; return { day: String(i + 1), spent: run, pace: Math.round((b.total / daysInMonth) * (i + 1)) } })
  const left = b.total - total
  const perDay = left / Math.max(1, daysInMonth - dayN + 1)
  const add = async () => {
    if (!+amt) return
    await store.update<Expense[]>(K.exp(ym), (x) => [...(x || []), { id: uid(), date: t, amount: +amt, cat, note: note || undefined }])
    setAmt(''); setNote(''); toast('Expense added')
  }
  return (
    <div>
      <Back title="Food budget" fx="budget" to="food" />
      <Card className="mt-4">
        <div className="text-[12px] font-medium text-muted-foreground">{fmtDate(`${ym}-01`, { month: 'long', year: 'numeric' })}</div>
        <div className="num mt-1 text-[34px] font-bold leading-none">{money(total)}<span className="ml-1 text-[14px] font-medium text-muted-foreground">of {money(b.total)}</span></div>
        <Bar className="mt-3 h-3" value={total} max={b.total} color="var(--gold)" marker={(b.total / daysInMonth) * dayN} />
        <div className="mt-2 flex justify-between text-[12.5px] text-muted-foreground"><span>{left >= 0 ? `${money(left)} left` : `${money(-left)} over`}</span><span>≈ {money(Math.max(0, perDay))}/day for {daysInMonth - dayN + 1} days</span></div>
      </Card>
      <div className="mt-2 grid gap-2 md:grid-cols-3">
        {([['out', 'Eating out', 'var(--move)'], ['groceries', 'Groceries', 'var(--fuel)'], ['other', 'Other', 'var(--train)']] as const).map(([k, l, c]) => (
          <Card key={k} className="p-3.5"><div className="flex justify-between text-[13px]"><span className="font-semibold">{l}</span><span className="num text-muted-foreground">{money(spent[k])} / {money(b[k])}</span></div><Bar className="mt-2" value={spent[k]} max={b[k]} color={c} /></Card>
        ))}
      </div>
      <SectionTitle sub="Cumulative spend vs even pace">This month</SectionTitle>
      <Card className="px-2 pb-2">{chart.length > 1 ? <SpendLine data={chart} /> : <Empty icon={<Fx name="budget" size={44} />} title="Your spending curve appears here" body="Costs from outside meals and groceries land here automatically." />}</Card>
      <SectionTitle sub="Meal costs are added automatically">Add an expense</SectionTitle>
      <Card>
        <Segmented value={cat} onChange={setCat} options={[{ value: 'out', label: 'Out' }, { value: 'groceries', label: 'Groceries' }, { value: 'other', label: 'Other' }]} />
        <div className="mt-2 grid grid-cols-[1fr_2fr] gap-2"><Input inputMode="decimal" placeholder="EGP" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ''))} /><Input placeholder="Note (e.g. Kazyon run)" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <Button className="mt-3 w-full" onClick={add}><Plus size={16} /> Add</Button>
      </Card>
      {exps.length > 0 && <Card className="mt-2 divide-y divide-border p-0">{exps.slice().reverse().map((e) => <div key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-[14px]"><Chip>{e.cat}</Chip><span className="min-w-0 flex-1 truncate">{e.note ?? ''}</span><span className="num font-semibold">{money(e.amount)}</span><button onClick={() => store.update<Expense[]>(K.exp(ym), (x) => (x || []).filter((y) => y.id !== e.id))} className="text-muted-foreground"><X size={15} /></button></div>)}</Card>}
      <Button variant="ghost" className="mt-3 w-full" onClick={() => go('settings')}>Change budget split</Button>
    </div>
  )
}

// ---------------- Pantry ----------------
// ---------------- Settings ----------------
function Settings({ onRerunSetup, onSignOut }: Props) {
  useStoreVersion()
  const p = useProfile()
  const [theme, setTheme] = useState(getTheme())
  const [msg, setMsg] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const sub = useKey<unknown>(K.push(store.device))
  // every hook above runs on each render; only then bail out while the profile is still loading
  if (!p) return null
  const ps = pushSupport()
  const auto = autoTargets(p)
  const email = auth.currentUser?.email || ''
  return (
    <div>
      <Back title="Settings" />
      <SectionTitle>Profile</SectionTitle>
      <Card className="flex items-center gap-3"><button type="button" aria-label="View profile photo" onClick={(e) => { if (!p.avatar) return; openViewer([{ id: p.avatar, name: p.name || 'You', at: 'Profile' }], 0, e.currentTarget.getBoundingClientRect()) }}><Avatar id={p.avatar} sex={p.sex} size={60} ring="var(--gold)" /></button><div className="min-w-0 flex-1"><div className="font-semibold">{p.name || 'You'}</div><div className="text-[13px] text-muted-foreground">{[p.age && `${p.age} yrs`, p.heightCm && `${p.heightCm} cm`, p.weightKg && `${p.weightKg} kg`].filter(Boolean).join(' · ') || 'Age, height and weight missing'}</div></div><Button size="sm" variant="secondary" onClick={() => setEditing(true)} data-edit-profile><RotateCcw size={14} /> Edit</Button></Card>
      <ProfileEditSheet open={editing} onClose={() => setEditing(false)} p={p} onFullSetup={onRerunSetup} />
      <Card className="mt-2"><div className="mb-2 text-[13px] font-semibold">Profile picture</div><AvatarPicker value={p.avatar} sex={p.sex} onChange={(id) => updateProfile((x) => ({ ...x, avatar: id }))} /><p className="mt-2 text-[12px] text-muted-foreground">A photo, or a still from a short video. Used in comparisons and couples / family views.</p></Card>
      <SectionTitle sub={p.targets?.setBy === 'coach' ? 'Set by your coach' : 'Auto-calculated (Mifflin-St Jeor, ~18% deficit)'}>Daily targets</SectionTitle>
      <Card className="grid grid-cols-4 gap-2">
        {([['kcal', 'Calories', 'var(--move)'], ['protein', 'Protein', 'var(--fuel)'], ['carbs', 'Carbs', 'var(--train)'], ['fat', 'Fat', 'var(--gold)']] as const).map(([k, l, c]) => (
          <div key={k}><div className="text-[11.5px] text-muted-foreground">{l}</div><input inputMode="numeric" defaultValue={p.targets?.[k] ?? auto[k]} onBlur={(e) => { const v = +e.target.value; if (v && v !== (p.targets?.[k] ?? auto[k])) updateProfile((x) => ({ ...x, targets: { ...(x.targets || {}), [k]: v, setBy: 'me' } })) }} className="num w-full bg-transparent text-[20px] font-bold outline-none" style={{ color: c }} /></div>
        ))}
      </Card>
      <SectionTitle>Budget split (EGP / month)</SectionTitle>
      <Card className="grid grid-cols-4 gap-2">
        {(['total', 'out', 'groceries', 'other'] as const).map((k) => (
          <div key={k}><div className="text-[11.5px] capitalize text-muted-foreground">{k}</div><input inputMode="numeric" defaultValue={p.budget[k]} onBlur={(e) => { const v = +e.target.value; if (v >= 0) updateProfile((x) => ({ ...x, budget: { ...x.budget, [k]: v } })) }} className="num w-full bg-transparent text-[18px] font-bold outline-none" /></div>
        ))}
      </Card>

      <SectionTitle sub="Daily snap, meals, training and streak alerts">Notifications</SectionTitle>
      <Card>
        <div className="flex items-center gap-3"><Fx name="bell" size={44} /><div className="flex-1"><div className="font-semibold">{sub ? 'On for this device' : 'Off on this device'}</div><div className="text-[12.5px] text-muted-foreground">{ps.ios && !ps.standalone ? 'iPhone: add to Home Screen first' : `Permission: ${ps.permission}`}</div></div>
          {sub ? <Button size="sm" variant="secondary" onClick={async () => { await disablePush(); toast('Notifications off') }}>Turn off</Button> : <Button size="sm" variant="train" onClick={async () => { const r = await enablePush(); setMsg(r === 'ok' ? 'Notifications on ✓' : r) }}><Bell size={14} /> Turn on</Button>}
        </div>
        {msg && <p className="mt-2 text-[13px] text-muted-foreground">{msg}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2 text-[13.5px]">
          <label className="flex items-center justify-between rounded-xl bg-secondary px-3 py-2">Body photo<input type="time" defaultValue={p.reminders.photo} onBlur={(e) => updateProfile((x) => ({ ...x, reminders: { ...x.reminders, photo: e.target.value } }))} className="bg-transparent" /></label>
          <label className="flex items-center justify-between rounded-xl bg-secondary px-3 py-2">Workout<input type="time" defaultValue={p.reminders.workout} onBlur={(e) => updateProfile((x) => ({ ...x, reminders: { ...x.reminders, workout: e.target.value } }))} className="bg-transparent" /></label>
          {p.reminders.meals.map((m, i) => <label key={i} className="flex items-center justify-between rounded-xl bg-secondary px-3 py-2">Meal {i + 1}<input type="time" defaultValue={m} onBlur={(e) => updateProfile((x) => { const meals = [...x.reminders.meals]; meals[i] = e.target.value; return { ...x, reminders: { ...x.reminders, meals } } })} className="bg-transparent" /></label>)}
        </div>
        <Button size="sm" variant="ghost" className="mt-2" onClick={async () => { const ok = await localNotify('Test from Fitness Coach', 'Tap me to open your body check-in.', '#/progress?photo=1', 'icons/n-photo-checkin.png'); if (!ok) toast('Allow notifications first') }}>Send a test notification</Button>
      </Card>

      <SectionTitle sub="Off unless you switch it on">Location status</SectionTitle>
      <Card className="py-1.5" data-location-setting={p.locationOn ? 'on' : 'off'}>
        <Toggle on={!!p.locationOn} onChange={(v) => updateProfile((x) => ({ ...x, locationOn: v }))} label="Home / office / out" fx="home" hint="Tap where you are on Today so workouts and reminders fit your day. You choose who sees it per space. Never GPS." />
      </Card>

      <SectionTitle sub="Signed in on this device">Account</SectionTitle>
      <Card data-account-email={email}>
        <div className="text-[16px] font-semibold">{email || 'Signed in'}</div>
        <div className="mt-1 text-[12.5px] text-muted-foreground">Same account on another phone brings your food, training and people with you. Your partner code lives under Couples & family.</div>
        <Button size="sm" variant="secondary" className="mt-3" data-open-claim onClick={() => { location.hash = '#/claim'; window.dispatchEvent(new HashChangeEvent('hashchange')) }}>I have an old Sync ID</Button>
      </Card>

      {p.drive?.root && <><SectionTitle>Google Drive archive</SectionTitle><Card onClick={() => window.open((p.drive!.user ?? p.drive!.root).link, '_blank')} className="flex items-center gap-3"><Fx name="photo" size={40} /><div className="flex-1"><div className="font-semibold">Your folder: {store.syncId}</div><div className="text-[12.5px] text-muted-foreground">Snaps, food, scans, gym check-ins and profile photos are copied here by your coach every hour</div></div><ExternalLink size={16} className="text-muted-foreground" /></Card></>}

      <SectionTitle sub="On this device">Sounds & haptics</SectionTitle>
      <Card className="py-1.5"><FeedbackToggles /></Card>

      <SectionTitle>Appearance</SectionTitle>
      <Card><Segmented value={theme} onChange={(v) => { setTheme(v); applyTheme(v); location.reload() }} options={[{ value: 'dark', label: 'Dark', icon: <Moon size={14} /> }, { value: 'light', label: 'Light', icon: <Sun size={14} /> }]} /></Card>

      <SectionTitle>Together</SectionTitle>
      <Card onClick={() => go('together')} className="flex items-center gap-3"><Fx name="link" size={44} /><div className="min-w-0 flex-1"><div className="font-semibold">Couples & family mode</div><div className="text-[12.5px] text-muted-foreground">Partner code, privacy, and your coach’s name{p.coachName ? ` (${p.coachName})` : ''}</div></div><ChevronRight size={18} className="text-muted-foreground" /></Card>
      <SectionTitle>Account</SectionTitle>
      <AccountActions />
      <p className="mt-4 text-center text-[11.5px] text-muted-foreground">Last sync {store.status.lastSync ? new Date(store.status.lastSync).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—'} (Cairo)</p>
    </div>
  )
}

// ---------------- Install prompt ----------------
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> }
let deferred: BIP | null = null
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIP })
export function InstallCard({ always }: { always?: boolean }) {
  const [, force] = useState(0)
  useEffect(() => { const f = () => force((x) => x + 1); window.addEventListener('beforeinstallprompt', f); return () => window.removeEventListener('beforeinstallprompt', f) }, [])
  const ps = pushSupport()
  const dismissed = localStorage.getItem('fc.installDismissed') === '1'
  if (ps.standalone || (!always && dismissed)) return null
  if (!deferred && !ps.ios && !always) return null
  return (
    <Card className={cn('relative mt-3 flex items-center gap-3 overflow-hidden')}>
      <Fx name="app" size={52} />
      <div className="min-w-0 flex-1"><div className="font-semibold">Install Fitness Coach</div><div className="text-[12.5px] text-muted-foreground">{ps.ios ? 'Tap Share → Add to Home Screen. Needed for notifications on iPhone.' : deferred ? 'Full screen, offline, and notifications.' : 'Use your browser menu → Install app / Add to Home screen.'}</div></div>
      {deferred && <Button size="sm" variant="move" onClick={async () => { await deferred!.prompt(); deferred = null; force((x) => x + 1) }}><Download size={14} /> Install</Button>}
      {!always && <button onClick={() => { localStorage.setItem('fc.installDismissed', '1'); force((x) => x + 1) }} className="absolute right-2 top-2 text-muted-foreground"><X size={14} /></button>}
    </Card>
  )
}

function AccountActions() {
  const [step, setStep] = useState(0)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-2">
      <Card className="flex items-center gap-3">
        <LogOut size={22} className="shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1"><div className="font-semibold">Sign out</div><div className="text-[12.5px] text-muted-foreground">Signs this device out. Your data stays on your account. Sign back in with the same email or Google account.</div></div>
        <Button size="sm" variant="secondary" onClick={() => { if (confirm('Sign out of this device?')) void signOut() }}>Sign out</Button>
      </Card>
      <Card className="ring-destructive/30">
        <div className="flex items-center gap-3">
          <Trash2 size={22} className="shrink-0 text-destructive" />
          <div className="min-w-0 flex-1"><div className="font-semibold text-destructive">Delete account</div><div className="text-[12.5px] text-muted-foreground">Deletes your meals, snaps, chats, photos and login. You leave every couple, family and group. This can’t be undone.</div></div>
          {step === 0 && <Button size="sm" variant="danger" onClick={() => setStep(1)}>Delete</Button>}
        </div>
        {step === 1 && (
          <div className="mt-3 rounded-2xl bg-destructive/10 p-3 text-[13px]">
            <b>Are you sure?</b> Your coach loses your whole history, and every device signed in to this account is signed out.
            <div className="mt-2 flex gap-2"><Button size="sm" variant="secondary" className="flex-1" onClick={() => setStep(0)}>Keep my data</Button><Button size="sm" variant="danger" className="flex-1" onClick={() => setStep(2)}>Yes, continue</Button></div>
          </div>
        )}
        {step === 2 && (
          <div className="mt-3 rounded-2xl bg-destructive/10 p-3 text-[13px]">
            Type <b>DELETE</b> to confirm.
            <Input className="mt-2" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="DELETE" autoCapitalize="characters" />
            <div className="mt-2 flex gap-2"><Button size="sm" variant="secondary" className="flex-1" onClick={() => { setStep(0); setTyped('') }}>Cancel</Button>
              <Button size="sm" variant="danger" className="flex-1" disabled={typed.trim() !== 'DELETE' || busy} onClick={async () => { setBusy(true); try { await requestDeletion() } catch (e) { toast((e as Error).message); setBusy(false) } }}>{busy ? 'Deleting…' : 'Delete forever'}</Button></div>
            <p className="mt-2 text-[11.5px] text-muted-foreground">Your data, photos and login are deleted now. A Drive archive the coach already filed is removed the next time the coach runs.</p>
          </div>
        )}
      </Card>
    </div>
  )
}

function FeedbackToggles() {
  const [snd, setSnd] = useState(getPref('sound')); const [hap, setHap] = useState(getPref('haptics'))
  return (<div data-feedback-settings>
    <div data-pref="sound"><Toggle on={snd} onChange={(v) => { setPref('sound', v); setSnd(v) }} label="Sound effects" fx="bell" hint="Small sounds for sends, kisses, coach replies and wins" /></div>
    <div data-pref="haptics"><Toggle on={hap} onChange={(v) => { setPref('haptics', v); setHap(v) }} label="Haptics" fx="today" hint={'vibrate' in navigator ? 'Light taps and buzzes on Android' : 'Not supported in this browser (iPhone Safari has no vibration)'} /></div>
  </div>)
}
