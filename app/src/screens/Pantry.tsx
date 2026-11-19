import { useRef, useState } from 'react'
// Pantry & fridge (#/pantry, also linked from Food): what is at home, with counts or weights, plus "Mum is cooking".
// Data: the `pantry` key (see lib/pantry.ts). The coach reads it with `coach.mjs pantry` and plans home meals from it.
import { ArrowLeft, Camera, Check, Minus, Plus, Trash2, X } from 'lucide-react'
import { Button, Card, Chip, Input, Label, SectionTitle, Segmented, Sheet } from '@/components/ui'
import { Fx } from '@/components/fx'
import { Thumb } from '@/components/sheets'
import { store } from '@/lib/store'
import { saveImage, useKey, useStoreVersion } from '@/lib/hooks'
import { go, toast, useToday } from '@/lib/app'
import { K, addDays, fmtDate, uid } from '@/lib/model'
import { SEEDS, UNITS, canMake, fmtAmt, isLow, isOut, seedOf, step, consumeItems, type Pantry, type PantryItem, type Unit, type Where } from '@/lib/pantry'
import { cn } from '@/lib/utils'

const IMG = import.meta.glob('../assets/pantry/*.webp', { eager: true, import: 'default' }) as Record<string, string>
const seedImg = (id?: string) => (id ? IMG[`../assets/pantry/${id}.webp`] : undefined)
const WHERE: { value: Where; label: string }[] = [{ value: 'fridge', label: 'Fridge' }, { value: 'cupboard', label: 'Cupboard' }, { value: 'freezer', label: 'Freezer' }]

export function PantryImg({ it, size = 56, className }: { it: Pick<PantryItem, 'photo' | 'seed' | 'item' | 'emoji'>; size?: number; className?: string }) {
  if (it.photo) return <Thumb id={it.photo} view={{ name: it.item, at: 'Pantry' }} className={cn('rounded-2xl', className)} />
  const s = seedOf(it); const src = seedImg(s?.img ? s.id : undefined)
  if (src) return <img src={src} alt="" width={size} height={size} className={cn('object-contain drop-shadow-sm', className)} draggable={false} />
  return <div className={cn('grid place-items-center rounded-2xl bg-[radial-gradient(circle_at_30%_25%,color-mix(in_oklab,var(--fuel)_30%,transparent),color-mix(in_oklab,var(--fuel)_8%,var(--secondary)))]', className)} style={{ width: size, height: size, fontSize: size * 0.55 }}>{it.emoji || s?.emoji || '🥫'}</div>
}

export default function PantryScreen() {
  useStoreVersion()
  const t = useToday()
  const pantry = useKey<Pantry>(K.pantry) ?? { fridge: [], mum: [] }
  const items = pantry.fridge
  const [where, setWhere] = useState<'all' | Where>('all')
  const [edit, setEdit] = useState<PantryItem | 'new' | null>(null)
  const [adding, setAdding] = useState(false)
  const [dish, setDish] = useState(''); const [when, setWhen] = useState<'today' | 'tomorrow'>('today')
  const save = (p: Pantry) => store.put(K.pantry, p)
  const setItems = (xs: PantryItem[]) => save({ ...pantry, fridge: xs })
  const bump = (it: PantryItem, d: number) => setItems(items.map((x) => x.id === it.id ? { ...x, amount: Math.max(0, +((x.amount ?? 0) + d * step(x.unit)).toFixed(2)), updatedAt: new Date().toISOString() } : x))
  const addSeed = (id: string) => { const s = SEEDS.find((x) => x.id === id)!; const ex = items.find((x) => seedOf(x)?.id === id)
    if (ex) { bump(ex, ex.amount ? 0 : 0); toast(`${s.name} is already here, adjust the amount`); return }
    void setItems([...items, { id: uid(), item: s.name, seed: s.id, amount: s.amount, unit: s.unit, where: s.where, added: t, updatedAt: new Date().toISOString() }]) }
  const shown = items.filter((x) => where === 'all' || (x.where ?? 'fridge') === where)
  const low = items.filter((x) => isLow(x)).length
  const ideas = canMake(items.filter((x) => !isOut(x))).filter((r) => r.ok || r.missing.length === 1).slice(0, 6)
  const upcoming = pantry.mum.filter((m) => m.date >= t).sort((a, b) => a.date.localeCompare(b.date))
  return (
    <div data-pantry>
      <div className="mt-2 flex items-center gap-2">
        <button aria-label="Back" onClick={() => go('food')} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><ArrowLeft size={18} /></button>
        <Fx name="pantry" size={40} /><h1 className="text-[26px] font-bold tracking-tight">Pantry & fridge</h1>
      </div>
      <p className="mt-1 text-[13px] text-muted-foreground">What’s at home right now. When you’re home, your coach plans meals from it and takes off what you use.</p>

      <div className="mt-4 flex items-center gap-2">
        <Segmented className="flex-1" value={where} onChange={setWhere} options={[{ value: 'all', label: `All ${items.length || ''}` }, ...WHERE]} />
      </div>
      {low > 0 && <div className="mt-2 text-[12.5px] text-[var(--gold)]">{low} running low</div>}
      {items.length === 0 ? (
        <Card className="mt-3">
          <div className="font-semibold">What do you usually have?</div>
          <div className="text-[13px] text-muted-foreground">Tap to add. You can set the exact amount after.</div>
          <SeedGrid items={items} onPick={addSeed} />
        </Card>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {shown.map((it) => (
            <Card key={it.id} className={cn('relative p-3', isOut(it) && 'opacity-55')} data-pantry-item={it.item}>
              <div className="flex w-full flex-col items-center text-center">
                <span className="relative z-10" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}><PantryImg it={it} size={64} className="h-16 w-16" /></span>
                <button className="mt-1.5 w-full" onClick={() => setEdit(it)}>
                  <div className="line-clamp-1 font-semibold">{it.item}</div>
                  <div className="text-[12px] text-muted-foreground">{isOut(it) ? 'Finished' : fmtAmt(it) || 'Some'}{isLow(it) && !isOut(it) ? ' · low' : ''}</div>
                </button>
              </div>
              {it.amount != null && <div className="mt-2 flex items-center justify-between">
                <button aria-label="Less" data-minus onClick={() => bump(it, -1)} className="grid h-8 w-8 place-items-center rounded-full bg-secondary"><Minus size={15} /></button>
                <span className="num text-[13px] font-semibold">{fmtAmt(it)}</span>
                <button aria-label="More" data-plus onClick={() => bump(it, 1)} className="grid h-8 w-8 place-items-center rounded-full bg-secondary"><Plus size={15} /></button>
              </div>}
            </Card>
          ))}
          <button onClick={() => setAdding(true)} data-add-pantry className="flex min-h-36 flex-col items-center justify-center gap-1 rounded-3xl border-2 border-dashed border-[var(--fuel)]/50 text-[13px] font-semibold text-[var(--fuel)]"><Plus size={22} />Add item</button>
        </div>
      )}
      {items.length === 0 && <Button className="mt-2 w-full" variant="secondary" onClick={() => setEdit('new')}><Camera size={16} />Add something else with a photo</Button>}

      {ideas.length > 0 && <>
        <SectionTitle sub="Built from what you have">Cook at home</SectionTitle>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {ideas.map((r) => (
            <Card key={r.id} className="w-60 shrink-0 p-3" data-recipe={r.id}>
              <div className="flex items-center gap-1.5"><Chip tone={r.ok ? 'fuel' : 'gold'}>{r.ok ? r.slot : `needs ${SEEDS.find((s) => s.id === r.missing[0])?.name.toLowerCase()}`}</Chip></div>
              <div className="mt-1.5 font-semibold leading-tight">{r.title}</div>
              <div className="mt-0.5 text-[12px] text-muted-foreground">{r.kcal} kcal · {r.protein} g protein</div>
              <div className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">{r.how}</div>
              <div className="mt-2 flex -space-x-2">{r.need.map(([id]) => <PantryImg key={id} it={{ seed: id, item: id }} size={28} className="h-7 w-7 rounded-full bg-popover" />)}</div>
              {r.ok && <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={async () => { const u = consumeItems(items, r.need); await setItems(u.items); toast(u.low.length ? `Taken off. Running low: ${u.low.join(', ')}` : 'Taken off the pantry') }}><Check size={14} />I made this</Button>}
            </Card>
          ))}
        </div>
      </>}

      <SectionTitle sub="Your coach builds lunch around it">Mum is cooking</SectionTitle>
      <Card>
        <Input placeholder="e.g. Molokhia with chicken" value={dish} onChange={(e) => setDish(e.target.value)} />
        <div className="mt-2 flex gap-2"><Segmented className="flex-1" value={when} onChange={setWhen} options={[{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }]} /><Button onClick={async () => { if (!dish.trim()) return; await save({ ...pantry, mum: [...pantry.mum.filter((m) => m.date >= addDays(t, -14)), { date: when === 'today' ? t : addDays(t, 1), dish: dish.trim() }] }); setDish(''); toast('Got it, plan updated') }}>Save</Button></div>
        {upcoming.length > 0 && <div className="mt-3 space-y-1.5">{upcoming.map((m, i) => <div key={i} className="flex items-center gap-2 rounded-xl bg-secondary px-3 py-2 text-[14px]"><Fx name="mum" size={22} /><span className="flex-1">{m.dish}</span><Chip>{m.date === t ? 'Today' : fmtDate(m.date, { weekday: 'short' })}</Chip><button aria-label="Remove" onClick={() => save({ ...pantry, mum: pantry.mum.filter((x) => x !== m) })} className="text-muted-foreground"><X size={15} /></button></div>)}</div>}
      </Card>
      <SectionTitle>Notes for the coach</SectionTitle>
      <Card><textarea defaultValue={pantry.notes} onBlur={(e) => e.target.value !== (pantry.notes ?? '') && save({ ...pantry, notes: e.target.value })} placeholder="e.g. No fish this week, dad bought a lot of chicken" className="min-h-20 w-full bg-transparent text-[15px] outline-none" /></Card>

      <Sheet open={adding} onClose={() => setAdding(false)} tall title={<span className="flex items-center gap-2"><Fx name="pantry" size={28} />Add to pantry</span>}>
        <div className="text-[13px] text-muted-foreground">Tap the usual things, or add your own with a photo.</div>
        <SeedGrid items={items} onPick={addSeed} />
        <Button className="mt-3 w-full" variant="secondary" data-add-own onClick={() => { setAdding(false); setEdit('new') }}><Camera size={16} />Something else</Button>
      </Sheet>
      <ItemSheet item={edit} onClose={() => setEdit(null)} onSave={async (it) => { await setItems(items.some((x) => x.id === it.id) ? items.map((x) => x.id === it.id ? it : x) : [...items, it]); setEdit(null); toast('Saved') }}
        onDelete={async (it) => { await setItems(items.filter((x) => x.id !== it.id)); setEdit(null); toast('Removed') }} today={t} />
    </div>
  )
}

function SeedGrid({ items, onPick }: { items: PantryItem[]; onPick: (id: string) => void }) {
  return (
    <div className="mt-3 grid grid-cols-4 gap-2">
      {SEEDS.map((s) => { const have = items.some((x) => seedOf(x)?.id === s.id)
        return <button key={s.id} data-seed={s.id} onClick={() => onPick(s.id)} className={cn('relative flex flex-col items-center rounded-2xl bg-secondary/60 p-2 text-center text-[11.5px] font-medium', have && 'ring-2 ring-[var(--fuel)]')}>
          <PantryImg it={{ seed: s.id, item: s.name }} size={44} className="h-11 w-11" /><span className="mt-1 line-clamp-1">{s.name}</span>
          {have && <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--fuel)] text-background"><Check size={11} /></span>}
        </button> })}
    </div>
  )
}

function ItemSheet({ item, onClose, onSave, onDelete, today }: { item: PantryItem | 'new' | null; onClose: () => void; onSave: (it: PantryItem) => void; onDelete: (it: PantryItem) => void; today: string }) {
  const open = !!item
  const base: PantryItem = item && item !== 'new' ? item : { id: '', item: '', added: today, amount: 1, unit: 'pcs', where: 'fridge' }
  const [f, setF] = useState<PantryItem>(base); const [key, setKey] = useState<string>('')
  const k = item === 'new' ? 'new' : item?.id ?? ''
  if (open && key !== k) { setKey(k); setF(base) }
  const ref = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false)
  const up = (p: Partial<PantryItem>) => setF((x) => ({ ...x, ...p }))
  return (
    <Sheet open={open} onClose={onClose} tall title={item === 'new' ? 'New item' : 'Edit item'}>
      <div className="flex items-center gap-3">
        <button onClick={() => ref.current?.click()} className="relative" aria-label="Photo" data-item-photo>
          <PantryImg it={f.item || f.photo || f.seed ? f : { item: '', emoji: '📷' }} size={80} className="h-20 w-20" />
          <span className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-foreground text-background"><Camera size={14} /></span>
        </button>
        <div className="flex-1 text-[12.5px] text-muted-foreground">{busy ? 'Saving photo…' : f.photo ? 'Your photo. Tap to retake.' : seedOf(f) ? 'Using the built-in picture. Tap to use your own photo.' : 'Tap to add a photo (optional).'}</div>
        <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; setBusy(true); try { up({ photo: (await saveImage(file, 'pantry', { date: today, max: 720 })).id }) } catch (er) { toast((er as Error).message) } setBusy(false) }} />
      </div>
      <Label>Name</Label>
      <Input value={f.item} data-item-name onChange={(e) => up({ item: e.target.value })} placeholder="e.g. Halawa, frozen peas, labneh" />
      <Label hint="count or weight">How much</Label>
      <div className="flex items-center gap-2">
        <button aria-label="Less" onClick={() => up({ amount: Math.max(0, +((f.amount ?? 0) - step(f.unit)).toFixed(2)) })} className="grid h-11 w-11 place-items-center rounded-full bg-secondary"><Minus size={16} /></button>
        <Input inputMode="decimal" data-item-amount className="num flex-1 text-center text-[18px] font-bold" value={f.amount ?? ''} onChange={(e) => up({ amount: e.target.value === '' ? undefined : +e.target.value })} placeholder="—" />
        <button aria-label="More" onClick={() => up({ amount: +((f.amount ?? 0) + step(f.unit)).toFixed(2) })} className="grid h-11 w-11 place-items-center rounded-full bg-secondary"><Plus size={16} /></button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">{UNITS.map((u) => <button key={u} data-unit={u} onClick={() => up({ unit: u as Unit })} className={cn('rounded-full px-3 py-1.5 text-[13px] font-medium', f.unit === u ? 'bg-foreground text-background' : 'bg-secondary')}>{u}</button>)}</div>
      <Label>Where</Label>
      <Segmented value={f.where ?? 'fridge'} onChange={(w) => up({ where: w })} options={WHERE} />
      <label className="mt-3 flex items-center gap-2 text-[14px]"><input type="checkbox" checked={!!f.low} onChange={(e) => up({ low: e.target.checked })} />Running low (tell the coach to plan around it)</label>
      <Button className="mt-4 w-full" size="lg" variant="fuel" data-item-save disabled={!f.item.trim() || busy} onClick={() => onSave({ ...f, item: f.item.trim(), id: f.id || uid(), seed: f.seed ?? seedOf(f)?.id, updatedAt: new Date().toISOString() })}><Check size={18} />Save</Button>
      {item !== 'new' && item && <Button className="mt-2 w-full" variant="danger" onClick={() => onDelete(item)}><Trash2 size={16} />Remove</Button>}
    </Sheet>
  )
}
