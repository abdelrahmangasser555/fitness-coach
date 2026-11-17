// Exercise library: browse / search 220+ exercises by category, add them to a session, and create your own.
import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronLeft, Eye, Plus, Search, Trash2, PenLine, X } from 'lucide-react'
import { Sheet, Input, Button } from './ui'
import { Fx, FX_NAMES, type FxName } from './fx'
import { ExArt, VideoSheet, useCustomEx, initials } from './training'
import { store } from '@/lib/store'
import { toast } from '@/lib/app'
import { uid } from '@/lib/model'
import { CATS, EQUIP, EX_LIST, TK, customToExercise, searchEx, type Cat, type CustomExercise, type ExKind, type Exercise, type Place } from '@/lib/training'
import { cn } from '@/lib/utils'

const KIND_LABEL: Record<ExKind, string> = { reps: 'Reps', weighted: 'Weight + reps', time: 'Time', cardio: 'Distance & time' }
const ICONS: FxName[] = (['workout', 'train', 't-core', 't-upper', 't-lower', 't-full', 't-cardio', 't-mobility', 't-push', 't-pull', 't-legs', 'flame', 'medal', 'inside', 'atgym', 'home', 'out', 'crown', 'rope', 'progress', 'bodyscan', 'calendar', 'verified', 'photo'] as FxName[]).filter((x) => FX_NAMES.includes(x))
const NO_KIT = new Set(['bodyweight', 'band', 'other'])

export function ExerciseLibrary({ open, onClose, onPick, picked = [], place }: { open: boolean; onClose: () => void; onPick?: (e: Exercise) => void; picked?: string[]; place?: Place }) {
  const custom = useCustomEx()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string>('all')
  const [noKit, setNoKit] = useState(place === 'inside')
  const [form, setForm] = useState<CustomExercise | 'new' | null>(null)
  const [video, setVideo] = useState<Exercise | null>(null)
  const [added, setAdded] = useState<string[]>([])
  const mine = useMemo(() => custom.map(customToExercise), [custom])
  const list = useMemo(() => {
    if (cat === 'mine') return searchEx(mine, q)
    const base = searchEx([...mine, ...EX_LIST], q, cat === 'all' ? undefined : cat)
    return noKit ? base.filter((e) => e.custom || NO_KIT.has(e.equip ?? '')) : base
  }, [q, cat, mine, noKit])
  const close = () => { onClose(); setTimeout(() => { setQ(''); setForm(null); setAdded([]) }, 300) }
  const pick = (e: Exercise) => { onPick?.(e); setAdded((a) => [...a, e.id]); navigator.vibrate?.(20); toast(`${e.name} added`) }
  return (
    <>
      <Sheet open={open && !video} onClose={close} tall title={form ? <span className="flex items-center gap-2"><button aria-label="Back" onClick={() => setForm(null)} className="-ml-1 grid h-8 w-8 place-items-center rounded-full bg-secondary"><ChevronLeft size={18} /></button>{form === 'new' ? 'New exercise' : 'Edit exercise'}</span> : <span className="flex items-center gap-2"><Fx name="workout" size={28} />Exercise library</span>}>
        {form ? <CustomForm initial={form === 'new' ? null : form} seed={form === 'new' ? q : ''} onDone={(c) => { setForm(null); if (c && onPick) pick(customToExercise(c)); if (c) setCat('mine') }} /> : (
          <div data-library>
            <div className="sticky top-0 z-10 -mx-1 bg-popover px-1 pb-2">
              <div className="flex items-center gap-2 rounded-2xl bg-secondary px-3"><Search size={17} className="text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${EX_LIST.length + mine.length} exercises`} className="h-11 w-full bg-transparent text-[15px] outline-none" data-ex-search />{q && <button onClick={() => setQ('')} aria-label="Clear"><X size={16} /></button>}</div>
              <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
                {[{ id: 'all', name: 'All' }, { id: 'mine', name: `Mine${mine.length ? ` · ${mine.length}` : ''}` }, ...CATS].map((c) => (
                  <button key={c.id} onClick={() => setCat(c.id)} data-cat={c.id} className={cn('h-8 shrink-0 rounded-full px-3 text-[12.5px] font-semibold', cat === c.id ? 'bg-foreground text-background' : 'bg-secondary text-muted-foreground')}>{c.name}</button>
                ))}
              </div>
              <div className="mt-1 flex items-center justify-between">
                <button onClick={() => setNoKit(!noKit)} className={cn('flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold ring-1', noKit ? 'bg-[var(--fuel)]/15 text-[var(--fuel)] ring-[var(--fuel)]/40' : 'text-muted-foreground ring-border')}>{noKit && <Check size={12} />}No equipment</button>
                <span className="text-[11.5px] text-muted-foreground">{list.length} shown</span>
              </div>
            </div>
            <button onClick={() => setForm('new')} data-create-ex className="mb-2 flex w-full items-center gap-3 rounded-[20px] bg-gradient-to-r from-[var(--train)]/20 to-transparent p-3 text-left ring-1 ring-[var(--train)]/40">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--train)] text-black"><Plus size={22} strokeWidth={3} /></span>
              <div className="flex-1"><div className="font-bold">Create your own exercise</div><div className="text-[12px] text-muted-foreground">Name, what to log, an icon, a video link. Saved for every session.</div></div>
            </button>
            <div className="space-y-1.5 pb-4">
              {list.map((e) => {
                const isIn = picked.includes(e.id) || added.includes(e.id)
                return (
                  <div key={e.id} data-lib-ex={e.id} className="flex items-center gap-2.5 rounded-[18px] bg-card p-2 ring-1 ring-border">
                    <ExArt id={e.id} ex={e} size={52} className="drop-shadow-none" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold">{e.name}</div>
                      <div className="mt-0.5 flex flex-wrap gap-1 text-[10.5px] text-muted-foreground">
                        <span className="rounded-full bg-secondary px-1.5 py-0.5">{KIND_LABEL[e.kind]}</span>
                        {e.equip && <span className="rounded-full bg-secondary px-1.5 py-0.5">{EQUIP[e.equip]}</span>}
                        {e.custom && <span className="rounded-full bg-[var(--violet)]/20 px-1.5 py-0.5 text-[var(--violet)]">yours</span>}
                      </div>
                    </div>
                    {e.custom && cat === 'mine' && <button aria-label="Edit" onClick={() => setForm(custom.find((c) => c.id === e.id)!)} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><PenLine size={15} /></button>}
                    <button aria-label="How to" onClick={() => setVideo(e)} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><Eye size={16} /></button>
                    {onPick && <motion.button whileTap={{ scale: 0.88 }} aria-label={`Add ${e.name}`} data-add-ex={e.id} onClick={() => pick(e)} className={cn('grid h-9 w-9 place-items-center rounded-full', isIn ? 'bg-[var(--fuel)] text-black' : 'bg-[var(--train)] text-black')}>{isIn ? <Check size={17} strokeWidth={3} /> : <Plus size={18} strokeWidth={3} />}</motion.button>}
                  </div>
                )
              })}
              {!list.length && <div className="py-8 text-center text-[13px] text-muted-foreground">Nothing matches. <button className="font-semibold text-[var(--train)]" onClick={() => setForm('new')}>Create “{q || 'a new exercise'}”</button></div>}
            </div>
            {onPick && <div className="sticky bottom-0 -mx-1 bg-popover px-1 pb-2 pt-1"><Button size="lg" variant="train" className="w-full" onClick={close} data-lib-done><Check size={18} /> {added.length ? `Done · ${added.length} added` : 'Done'}</Button></div>}
          </div>
        )}
      </Sheet>
      <VideoSheet ex={video} onClose={() => setVideo(null)} />
    </>
  )
}

function CustomForm({ initial, seed, onDone }: { initial: CustomExercise | null; seed: string; onDone: (c: CustomExercise | null) => void }) {
  const custom = useCustomEx()
  const [name, setName] = useState(initial?.name ?? seed)
  const [kind, setKind] = useState<ExKind>(initial?.kind ?? 'reps')
  const [cat, setCat] = useState<Cat | undefined>(initial?.cat)
  const [icon, setIcon] = useState<string | undefined>(initial?.icon)
  const [video, setVideo] = useState(initial?.video ?? '')
  const [sets, setSets] = useState(initial?.sets ?? 3)
  const [target, setTarget] = useState<number>(initial?.reps ?? initial?.sec ?? initial?.min ?? 10)
  const [busy, setBusy] = useState(false)
  const unit = kind === 'time' ? 'seconds' : kind === 'cardio' ? 'minutes' : 'reps'
  const preview: CustomExercise = { id: initial?.id ?? 'preview', name: name || 'My exercise', kind, cat, icon, video, sets, rest: 60, createdAt: '' }
  async function save() {
    if (!name.trim()) { toast('Give it a name'); return }
    setBusy(true)
    try {
      const c: CustomExercise = { id: initial?.id ?? `c-${uid()}`, name: name.trim(), kind, cat, icon, video: video.trim() || undefined, sets: Math.max(1, sets), ...(kind === 'time' ? { sec: target } : kind === 'cardio' ? { min: target } : { reps: target }), rest: kind === 'cardio' ? 0 : 60, createdAt: initial?.createdAt ?? new Date().toISOString() }
      await store.put(TK.custom, [...custom.filter((x) => x.id !== c.id), c])
      toast(initial ? 'Exercise updated' : 'Saved to your exercises'); onDone(c)
    } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  async function remove() { if (!initial || !confirm(`Delete ${initial.name}? Past sessions keep their logs.`)) return; await store.put(TK.custom, custom.filter((x) => x.id !== initial.id)); toast('Deleted'); onDone(null) }
  return (
    <div className="space-y-4 pb-4" data-custom-form>
      <div className="flex items-center gap-3 rounded-[22px] bg-secondary/50 p-3"><ExArt id={preview.id} ex={customToExercise(preview)} size={72} /><div className="min-w-0"><div className="truncate text-[17px] font-bold">{name || 'My exercise'}</div><div className="text-[12px] text-muted-foreground">{KIND_LABEL[kind]} · {sets} sets × {target} {unit}</div></div></div>
      <div><div className="mb-1.5 px-1 text-[13px] font-semibold">Name</div><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sandbag carry" data-custom-name /></div>
      <div><div className="mb-1.5 px-1 text-[13px] font-semibold">What do you log?</div>
        <div className="grid grid-cols-2 gap-2">{(Object.keys(KIND_LABEL) as ExKind[]).map((k) => <button key={k} data-kind={k} onClick={() => { setKind(k); setTarget(k === 'time' ? 30 : k === 'cardio' ? 15 : 10) }} className={cn('rounded-2xl px-3 py-2.5 text-left text-[13px] font-semibold ring-1', kind === k ? 'bg-[var(--train)]/15 ring-[var(--train)]' : 'bg-card ring-border')}>{KIND_LABEL[k]}<div className="text-[11px] font-normal text-muted-foreground">{k === 'reps' ? 'Bodyweight reps' : k === 'weighted' ? 'kg and reps per set' : k === 'time' ? 'Seconds per set' : 'Minutes and km'}</div></button>)}</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="rounded-2xl bg-card p-2.5 ring-1 ring-border"><div className="text-[11px] text-muted-foreground">Sets</div><input inputMode="numeric" value={sets} onChange={(e) => setSets(+e.target.value.replace(/\D/g, '') || 1)} className="num w-full bg-transparent text-[18px] font-bold outline-none" /></label>
        <label className="rounded-2xl bg-card p-2.5 ring-1 ring-border"><div className="text-[11px] text-muted-foreground">Target {unit}</div><input inputMode="decimal" value={target} onChange={(e) => setTarget(+e.target.value.replace(/[^\d.]/g, '') || 0)} className="num w-full bg-transparent text-[18px] font-bold outline-none" /></label>
      </div>
      <div><div className="mb-1.5 px-1 text-[13px] font-semibold">Category <span className="font-normal text-muted-foreground">(optional)</span></div>
        <div className="flex flex-wrap gap-1.5">{CATS.map((c) => <button key={c.id} onClick={() => setCat(cat === c.id ? undefined : c.id)} className={cn('h-8 rounded-full px-3 text-[12px] font-semibold', cat === c.id ? 'bg-foreground text-background' : 'bg-secondary text-muted-foreground')}>{c.name}</button>)}</div>
      </div>
      <div><div className="mb-1.5 px-1 text-[13px] font-semibold">Icon</div>
        <div className="grid grid-cols-6 gap-1.5">
          <button onClick={() => setIcon(undefined)} data-icon="none" className={cn('grid aspect-square place-items-center rounded-2xl text-[15px] font-extrabold ring-2', !icon ? 'bg-secondary ring-[var(--train)]' : 'bg-card ring-transparent')}>{initials(name || 'My exercise') || 'Aa'}</button>
          {ICONS.map((n) => <button key={n} data-icon={n} onClick={() => setIcon(n)} className={cn('grid aspect-square place-items-center rounded-2xl ring-2', icon === n ? 'bg-secondary ring-[var(--train)]' : 'bg-card ring-transparent')}><Fx name={n} size={36} /></button>)}
        </div>
        <div className="mt-1 px-1 text-[11px] text-muted-foreground">No icon? It shows the initials on a colour tile.</div>
      </div>
      <div><div className="mb-1.5 px-1 text-[13px] font-semibold">YouTube link <span className="font-normal text-muted-foreground">(optional)</span></div><Input value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://youtu.be/…" inputMode="url" /></div>
      <Button size="lg" variant="train" className="w-full" onClick={save} disabled={busy} data-custom-save><Check size={18} /> {initial ? 'Save changes' : 'Save exercise'}</Button>
      {initial && <button onClick={remove} className="flex w-full items-center justify-center gap-1.5 py-2 text-[13px] font-medium text-destructive"><Trash2 size={14} /> Delete exercise</button>}
    </div>
  )
}
