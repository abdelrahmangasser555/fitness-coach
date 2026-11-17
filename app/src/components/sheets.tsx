import { useEffect, useRef, useState } from 'react'
import { Camera, Check, ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { Button, Chip, Input, Label, Segmented, Sheet, Textarea } from './ui'
import { Fx, type FxName } from './fx'
import { saveImage, useImage } from '@/lib/hooks'
import { K, uid, today, type BodyDay, type BodyScan, type FoodEntry, type Session, type Source, type WorkoutLog, type GymCheckin } from '@/lib/model'
import { store } from '@/lib/store'
import { toast, updateDay } from '@/lib/app'
import { cn } from '@/lib/utils'

function PhotoPick({ file, setFile, label = 'Snap or choose a photo', big, inputRef }: { file: File | null; setFile: (f: File | null) => void; label?: string; big?: boolean; inputRef?: React.RefObject<HTMLInputElement | null> }) {
  const own = useRef<HTMLInputElement>(null); const ref = inputRef ?? own
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => { if (!file) { setUrl(null); return } const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u) }, [file])
  return (
    <div>
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      {url ? (
        <div className="relative overflow-hidden rounded-3xl">
          <img src={url} className="max-h-72 w-full object-cover" />
          <button onClick={() => setFile(null)} className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/60 text-white"><Trash2 size={16} /></button>
        </div>
      ) : (
        <button onClick={() => ref.current?.click()} className={cn("flex w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-border bg-secondary/60 text-muted-foreground active:scale-[0.99]", big ? "h-52" : "h-40")}>
          {big ? <Fx name="photo" size={64} /> : <Camera size={26} />}<span className="text-[14px] font-medium">{label}</span>
        </button>
      )}
    </div>
  )
}

export function FoodSheet({ open, onClose, date = today(), edit }: { open: boolean; onClose: () => void; date?: string; edit?: FoodEntry }) {
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [source, setSource] = useState<Source>('home')
  const [cost, setCost] = useState('')
  const [place, setPlace] = useState('')
  const [kcal, setKcal] = useState(''); const [protein, setProtein] = useState('')
  const [slot, setSlot] = useState<FoodEntry['slot']>(() => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 19 ? 'snack' : 'dinner' })
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState(0)
  useEffect(() => { if (open) { setFile(null); setText(edit?.text ?? edit?.title ?? ''); setSource(edit?.source ?? 'home'); setCost(edit?.cost ? String(edit.cost) : ''); setPlace(edit?.place ?? ''); setKcal(edit?.kcal ? String(edit.kcal) : ''); setProtein(edit?.protein ? String(edit.protein) : '') } }, [open, edit])
  const save = async () => {
    if (!file && !text.trim() && !edit) { toast('Snap a photo of what you ate'); return }
    setBusy(true)
    try {
      let photo = edit?.photo
      if (file) photo = (await saveImage(file, 'food', { date }, setProg)).id
      const typed = !!(kcal || protein)
      const changed = !edit || !!file || text.trim() !== (edit.text ?? '') || typed
      const e: FoodEntry = {
        ...(edit || {}), id: edit?.id ?? uid(), time: edit?.time ?? new Date().toISOString(), title: text.trim().split('\n')[0].slice(0, 80) || edit?.title || 'Meal photo', text: text.trim(), photo, source, slot,
        place: place || undefined, cost: cost ? +cost : undefined,
        kcal: kcal ? +kcal : edit?.kcal, protein: protein ? +protein : edit?.protein,
        userEntered: typed || edit?.userEntered,
        // every new or changed upload is unverified until the coach reviews it
        status: changed ? 'pending' : edit!.status, verified: changed ? undefined : edit?.verified, rejected: changed ? undefined : edit?.rejected,
      }
      await updateDay(date, (d) => ({ ...d, meals: edit ? d.meals.map((m) => (m.id === e.id ? e : m)) : [...d.meals, e] }))
      toast('Saved. Your coach will verify it shortly')
      onClose()
    } catch (err) { toast((err as Error).message) } finally { setBusy(false); setProg(0) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={<span className="flex items-center gap-2"><Fx name="food" size={28} />{edit ? 'Edit meal' : 'Log food'}</span>}>
      {!edit?.photo && <PhotoPick file={file} setFile={setFile} label="Snap your plate" big />}
      <Label hint="optional">Note</Label>
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Papa John’s, 2 slices" />
      <details className="mt-3 rounded-2xl bg-secondary/60 px-4 py-3" open={!!edit}>
        <summary className="cursor-pointer text-[13px] font-medium text-muted-foreground">More details (optional)</summary>
        <Label>Meal</Label>
        <Segmented value={slot} onChange={setSlot} options={[{ value: 'breakfast', label: 'Bfast' }, { value: 'lunch', label: 'Lunch' }, { value: 'dinner', label: 'Dinner' }, { value: 'snack', label: 'Snack' }]} />
        <Label>Where from?</Label>
        <div className="grid grid-cols-4 gap-2">
          {([['home', 'Home', 'home'], ['mum', 'Mum', 'mum'], ['outside', 'Outside', 'outside'], ['groceries', 'Groceries', 'groceries']] as [Source, string, FxName][]).map(([v, l, e]) => (
            <button key={v} onClick={() => setSource(v)} className={cn('flex flex-col items-center gap-1 rounded-2xl py-2.5 text-[12px] font-semibold ring-1 transition', source === v ? 'bg-primary text-primary-foreground ring-transparent' : 'bg-card ring-border')}><Fx name={e} size={30} />{l}</button>
          ))}
        </div>
        {(source === 'outside' || source === 'groceries') && (
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Place</Label><Input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Papa John’s" /></div>
            <div><Label>Cost (EGP)</Label><Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" /></div>
          </div>
        )}
        <Label hint={<span className="flex items-center gap-1"><Fx name="hourglass" size={14} /> marked unverified</span>}>I know the calories</Label>
        <div className="grid grid-cols-2 gap-2">
          <Input inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value.replace(/\D/g, ''))} placeholder="kcal" />
          <Input inputMode="numeric" value={protein} onChange={(e) => setProtein(e.target.value.replace(/\D/g, ''))} placeholder="protein g" />
        </div>
      </details>
      <p className="mt-3 px-1 text-[12px] text-muted-foreground">Just the photo is enough. Your coach reviews it, fills in calories and macros, and marks it verified.</p>
      <Button size="lg" variant="move" className="mb-2 mt-4 w-full" onClick={save} disabled={busy}>{busy ? <><Loader2 className="animate-spin" size={18} /> {prog ? `Uploading ${Math.round(prog * 100)}%` : 'Saving…'}</> : <><Check size={18} /> Save meal</>}</Button>
    </Sheet>
  )
}

export function BodyPhotoSheet({ open, onClose, date = today() }: { open: boolean; onClose: () => void; date?: string }) {
  const [file, setFile] = useState<File | null>(null)
  const [pose, setPose] = useState('front')
  const [weight, setWeight] = useState(''); const [waist, setWaist] = useState('')
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState(0)
  useEffect(() => { if (open) { setFile(null); setWeight(''); setWaist('') } }, [open])
  const save = async () => {
    if (!file) { toast('Take your daily snap first'); return }
    setBusy(true)
    try {
      let id: string | undefined
      if (file) id = (await saveImage(file, 'body', { date, pose }, setProg)).id
      await store.update<BodyDay>(K.body(date), (b) => ({ date, photos: [...(b?.photos || []), ...(id ? [id] : [])], weightKg: weight ? +weight : b?.weightKg, waistCm: waist ? +waist : b?.waistCm, note: b?.note, verified: undefined, rejected: undefined }))
      toast('Snap saved. Pending coach review'); onClose()
    } catch (e) { toast((e as Error).message) } finally { setBusy(false); setProg(0) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={<span className="flex items-center gap-2"><Fx name="photo" size={28} />Daily snap</span>}>
      <Segmented className="mb-3" value={pose} onChange={setPose} options={[{ value: 'front', label: 'Front' }, { value: 'side', label: 'Side' }, { value: 'back', label: 'Back' }]} />
      <PhotoPick file={file} setFile={setFile} label="Same spot, same light, every day" big />
      <div className="grid grid-cols-2 gap-2">
        <div><Label hint="optional">Weight (kg)</Label><Input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))} placeholder="—" /></div>
        <div><Label hint="optional">Waist (cm)</Label><Input inputMode="decimal" value={waist} onChange={(e) => setWaist(e.target.value.replace(/[^\d.]/g, ''))} placeholder="—" /></div>
      </div>
      <p className="mt-3 px-1 text-[12px] text-muted-foreground">Only the photo is needed. Weight is optional and stays unverified until your coach reviews the snap. Tip: mornings, same spot, same light.</p>
      <Button size="lg" variant="train" className="mb-2 mt-4 w-full" onClick={save} disabled={busy}>{busy ? <><Loader2 className="animate-spin" size={18} /> {prog ? `Uploading ${Math.round(prog * 100)}%` : 'Saving…'}</> : <><ImagePlus size={18} /> Save check-in</>}</Button>
    </Sheet>
  )
}

export function ScanSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [f, setF] = useState<Record<string, string>>({})
  const [date, setDate] = useState(today())
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setF({}); setFile(null); setDate(today()) } }, [open])
  const fields: [string, string, string][] = [['weightKg', 'Weight', 'kg'], ['bodyFatPct', 'Body fat', '%'], ['muscleKg', 'Muscle mass', 'kg'], ['waistCm', 'Waist', 'cm'], ['visceral', 'Visceral fat', 'lvl'], ['bmr', 'BMR', 'kcal'], ['waterPct', 'Body water', '%']]
  const save = async () => {
    setBusy(true)
    try {
      let photo: string | undefined
      if (file) photo = (await saveImage(file, 'scan', { date })).id
      const s: BodyScan = { id: uid(), date, photo, note: f.note }
      for (const [k] of fields) if (f[k]) (s as unknown as Record<string, number>)[k] = +f[k]
      await store.update<BodyScan[]>(K.scans, (x) => [...(x || []), s].sort((a, b) => a.date.localeCompare(b.date)))
      toast('Body scan saved'); onClose()
    } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={<span className="flex items-center gap-2"><Fx name="bodyscan" size={28} />Body scan</span>}>
      <Label>Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        {fields.map(([k, l, u]) => <div key={k}><Label hint={u}>{l}</Label><Input inputMode="decimal" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/[^\d.]/g, '') })} placeholder="—" /></div>)}
      </div>
      <Label hint="optional">Photo of the scan printout</Label>
      <PhotoPick file={file} setFile={setFile} label="Snap the InBody sheet" />
      <Button size="lg" variant="fuel" className="mb-2 mt-4 w-full" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save scan'}</Button>
    </Sheet>
  )
}

export function WorkoutSheet({ open, onClose, session, date = today() }: { open: boolean; onClose: () => void; session: Session | null; date?: string }) {
  const [done, setDone] = useState<string[]>([])
  const [start, setStart] = useState<number | null>(null)
  const [, tick] = useState(0)
  useEffect(() => { if (open) { setDone([]); setStart(null) } }, [open, session?.id])
  useEffect(() => { if (!start) return; const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t) }, [start])
  if (!session) return null
  const el = start ? Math.floor((Date.now() - start) / 1000) : 0
  const finish = async () => {
    const minutes = start ? Math.max(1, Math.round(el / 60)) : session.minutes
    const w: WorkoutLog = { id: uid(), time: new Date().toISOString(), kind: session.kind === 'rest' ? 'walk' : session.kind, title: session.title, minutes, kcal: Math.round((session.kcal / session.minutes) * minutes), done }
    await updateDay(date, (d) => ({ ...d, workouts: [...d.workouts, w] }))
    toast(`${session.title} logged 🔥`); onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} tall title={<span className="flex items-center gap-2"><Fx name="workout" size={28} />{session.title}</span>}>
      <div className="flex items-center justify-between rounded-3xl bg-secondary p-4">
        <div><div className="text-[12px] text-muted-foreground">{session.subtitle}</div><div className="num text-[40px] font-bold leading-none">{String(Math.floor(el / 60)).padStart(2, '0')}:{String(el % 60).padStart(2, '0')}</div></div>
        {!start ? <Button variant="train" onClick={() => setStart(Date.now())}>Start</Button> : <Chip tone="train" blink>Live</Chip>}
      </div>
      <div className="mt-3 space-y-2">
        {session.blocks.map((b) => { const on = done.includes(b.name); return (
          <button key={b.name} onClick={() => setDone(on ? done.filter((x) => x !== b.name) : [...done, b.name])} className={cn('flex w-full items-center gap-3 rounded-2xl p-3.5 text-left ring-1 transition', on ? 'bg-[var(--train)]/12 ring-[var(--train)]/40' : 'bg-card ring-border')}>
            <div className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full ring-2', on ? 'bg-[var(--train)] text-black ring-transparent' : 'ring-border')}>{on && <Check size={15} strokeWidth={3} />}</div>
            <div className="min-w-0 flex-1"><div className={cn('font-semibold', on && 'line-through opacity-60')}>{b.name}</div><div className="text-[13px] text-muted-foreground">{b.detail}</div></div>
          </button>) })}
      </div>
      <Button size="lg" variant="move" className="mb-2 mt-5 w-full" onClick={finish}><Check size={18} /> Finish & log {start ? `${Math.max(1, Math.round(el / 60))} min` : `${session.minutes} min`}</Button>
    </Sheet>
  )
}

export function Thumb({ id, className, variant = 'thumb' }: { id?: string; className?: string; variant?: 'thumb' | 'full' }) {
  const { url } = useImage(id, variant)
  return url ? <img src={url} className={cn('object-cover', className)} draggable={false} /> : <div className={cn('shimmer bg-secondary', className)} />
}

/** Start training: a photo at / outside / on the way to the gym is required before gym mode opens. */
export function GymCheckinSheet({ open, onClose, session }: { open: boolean; onClose: () => void; session?: Session | null }) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) { setFile(null); const t = setTimeout(() => input.current?.click(), 350); return () => clearTimeout(t) } }, [open])
  const start = async () => {
    if (!file) { input.current?.click(); return }
    setBusy(true)
    try {
      const date = today()
      const m = await saveImage(file, 'gym', { date }, setProg)
      const c: GymCheckin = { id: uid(), at: new Date().toISOString(), photo: m.id, session: session?.id }
      await updateDay(date, (d) => ({ ...d, gym: [...(d.gym || []), c] }))
      onClose(); location.hash = `#/gym?c=${c.id}`
    } catch (e) { toast((e as Error).message) } finally { setBusy(false); setProg(0) }
  }
  return (
    <Sheet open={open} onClose={onClose} title={<span className="flex items-center gap-2"><Fx name="gymcam" size={28} />Start training</span>}>
      <p className="mb-3 px-1 text-[13.5px] text-muted-foreground">Snap a photo at the gym, outside it, or on your way. It unlocks gym mode, and your coach verifies it for your gym streak.</p>
      <PhotoPick file={file} setFile={setFile} label="Take your gym check-in photo" big inputRef={input} />
      <div className="mt-3 flex items-center gap-2 rounded-2xl bg-secondary/60 px-3 py-2.5 text-[12.5px] text-muted-foreground"><Fx name="hourglass" size={22} /> Pending review until your coach confirms it’s really the gym.</div>
      <Button size="lg" variant="train" className="mb-2 mt-4 w-full" onClick={start} disabled={busy}>{busy ? <><Loader2 className="animate-spin" size={18} /> {prog ? `Uploading ${Math.round(prog * 100)}%` : 'Saving…'}</> : file ? <><Check size={18} /> Start gym mode</> : <><Camera size={18} /> Open camera</>}</Button>
    </Sheet>
  )
}
