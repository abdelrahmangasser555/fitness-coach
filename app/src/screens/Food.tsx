import { useState } from 'react'
import { motion } from 'framer-motion'
import { Plus, Trash2, Pencil, ChevronRight } from 'lucide-react'
import { Bar, Button, Card, Chip, SectionTitle, Sheet } from '@/components/ui'
import { Fx, type FxName } from '@/components/fx'
import { Char } from '@/components/char'
import { Thumb } from '@/components/sheets'
import { VBadge } from '@/components/badges'
import { mealV } from '@/lib/logic'
import { KcalBars } from '@/components/charts'
import { useKey, useStoreVersion } from '@/lib/hooks'
import { monthSpend } from '@/screens/More'
import { getDay, getPlan, updateDay, useDay, useProfile, useToday, money, toast, go } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { K, addDays, adaptiveTarget, baseTargets, fmtDate, sumMacros, type Expense, type FoodEntry } from '@/lib/model'
import { cn } from '@/lib/utils'

const SRC_FX: Record<string, [FxName, string]> = { home: ['home', 'Home'], mum: ['mum', 'Mum'], outside: ['outside', 'Outside'], groceries: ['groceries', 'Groceries'] }
function Src({ s }: { s: string }) { const v = SRC_FX[s] ?? ['food', s]; return <span className="inline-flex items-center gap-1"><Fx name={v[0]} size={16} />{v[1]}</span> }

export default function Food() {
  useStoreVersion()
  const p = useProfile()!
  const t = useToday()
  const [date, setDate] = useState(t)
  const [open, setOpen] = useState<FoodEntry | null>(null)
  const day = useDay(date)
  const meals = (day?.meals ?? []).slice().sort((a, b) => a.time.localeCompare(b.time))
  const m = sumMacros(meals)
  const base = baseTargets(p)
  const adapt = adaptiveTarget(p, date, getDay, getPlan)
  const kcalT = getPlan(date)?.targets?.kcal ?? adapt.today
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6))
  const chart = adapt.days.map((d) => ({ day: fmtDate(d.date, { weekday: 'short' }), eaten: d.eaten, target: d.target }))
  const spent = meals.reduce((a, e) => a + (e.cost || 0), 0)

  return (
    <div>
      <div className="mt-3 flex items-center justify-between">
        <h1 className="text-[30px] font-bold tracking-tight">Food</h1>
        <div className="flex gap-2"><Button size="sm" variant="secondary" data-open-pantry onClick={() => go('pantry')}><Fx name="pantry" size={20} />Pantry</Button><Button size="sm" variant="move" onClick={() => openSheet({ kind: 'food', date })}><Plus size={15} /> Log</Button></div>
      </div>
      <FoodBudgetCard />
      <div className="no-scrollbar -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {days.map((d) => { const on = d === date; const lg = getDay(d); const has = (lg?.meals?.length ?? 0) > 0; return (
          <button key={d} onClick={() => setDate(d)} className={cn('flex min-w-[46px] flex-1 flex-col items-center rounded-2xl py-2 ring-1 transition', on ? 'bg-primary text-primary-foreground ring-transparent' : 'bg-card ring-border')}>
            <span className="text-[10.5px] font-semibold uppercase opacity-70">{fmtDate(d, { weekday: 'short' })}</span>
            <span className="num text-[17px] font-bold">{fmtDate(d, { day: 'numeric' })}</span>
            <span className={cn('mt-0.5 h-1.5 w-1.5 rounded-full', has ? 'bg-[var(--move)]' : 'bg-transparent')} />
          </button>) })}
      </div>

      <Card className="mt-3">
        <div className="flex items-end justify-between">
          <div><div className="text-[12px] font-semibold text-[var(--move)]">Calories</div><div className="num text-[34px] font-bold leading-none">{m.kcal.toLocaleString()}<span className="ml-1 text-[14px] font-medium text-muted-foreground">/ {kcalT.toLocaleString()}</span></div></div>
          <div className="text-right"><div className="text-[12px] text-muted-foreground">{kcalT - m.kcal >= 0 ? 'Left' : 'Over'}</div><div className={cn('num text-[20px] font-bold', kcalT - m.kcal < 0 && 'text-[var(--gold)]')}>{Math.abs(kcalT - m.kcal).toLocaleString()}</div></div>
        </div>
        <Bar className="mt-3 h-3" value={m.kcal} max={kcalT} />
        <div className="mt-4 grid grid-cols-4 gap-3">
          {([['Protein', m.protein, base.protein, 'var(--fuel)'], ['Carbs', m.carbs, base.carbs, 'var(--train)'], ['Fat', m.fat, base.fat, 'var(--gold)'], ['Fibre', m.fibre, base.fibre, 'var(--violet)']] as const).map(([l, v, mx, c]) => (
            <div key={l}><div className="text-[11.5px] text-muted-foreground">{l}</div><div className="num text-[15px] font-semibold">{Math.round(v)}<span className="text-[11px] text-muted-foreground">/{mx}g</span></div><Bar className="mt-1 h-1.5" value={v} max={mx} color={c} /></div>
          ))}
        </div>
        {spent > 0 && <div className="mt-3 text-[12.5px] text-muted-foreground">Spent on food this day: <b className="text-foreground">{money(spent)}</b></div>}
      </Card>

      <SectionTitle sub={date === t ? 'Today' : fmtDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}>Meals</SectionTitle>
      {meals.length === 0 ? (
        <Card><div className="flex flex-col items-center py-4 text-center"><Char name="food" size={140} /><div className="mt-3 text-[16px] font-semibold">Nothing logged yet</div><div className="mt-1 max-w-xs text-[13px] text-muted-foreground">Snap your plate or type “I ate…”. Your coach counts the calories for you.</div><Button className="mt-4" variant="move" onClick={() => openSheet({ kind: 'food', date })}><Plus size={16} /> Log a meal</Button></div></Card>
      ) : (
        <div className="space-y-2">
          {meals.map((e, i) => (
            <motion.div key={e.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Card onClick={() => setOpen(e)} className="flex items-center gap-3 p-3">
                {e.photo ? <Thumb id={e.photo} view={{ name: e.title, at: e.time, items: meals.filter((m) => m.photo).map((m) => ({ id: m.photo, name: m.title, at: m.time })) }} className="h-16 w-16 shrink-0 rounded-2xl" /> : <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-secondary"><Fx name="food" size={40} /></div>}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground"><span className="capitalize">{e.slot}</span>·<span>{new Date(e.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>·<Src s={e.source} /></div>
                  <div className="truncate font-semibold">{e.title}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <VBadge state={mealV(e)} compact />{e.kcal != null && <Chip tone="move">{e.kcal} kcal{mealV(e) !== 'verified' ? '?' : ''}</Chip>}{e.protein != null && <Chip tone="fuel">{e.protein}g P</Chip>}
                    {!!e.cost && <Chip>{money(e.cost)}</Chip>}
                  </div>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <SectionTitle sub="Bars: eaten vs adaptive target">This week</SectionTitle>
      <Card className="px-2 pb-2"><KcalBars data={chart} /></Card>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.title}>
        {open && (<div>
          {open.photo && <Thumb id={open.photo} variant="full" view={{ name: open.title, at: open.time }} className="aspect-[4/3] w-full rounded-3xl" />}
          <div className="mt-3 flex flex-wrap gap-1.5"><Chip><Src s={open.source} /></Chip>{open.place && <Chip>{open.place}</Chip>}{!!open.cost && <Chip tone="gold">{money(open.cost)}</Chip>}<VBadge state={mealV(open)} />{open.confidence && mealV(open) === 'verified' && <Chip>Confidence {open.confidence}</Chip>}</div>
          {mealV(open) === 'pending' && <p className="mt-2 text-[12.5px] text-muted-foreground">{open.userEntered ? 'Your numbers are shown but unverified. ' : ''}Your coach will review the photo and confirm the calories shortly.</p>}
          {open.rejected && open.reviewNote && <p className="mt-2 text-[12.5px] text-destructive">{open.reviewNote}</p>}
          {open.photoRemoved && <p className="mt-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px] text-muted-foreground">Your coach removed the photo on this entry{open.photoRemoved.reason ? `: ${open.photoRemoved.reason}` : '.'} Add a photo of the food itself so it can be verified.</p>}
          {open.text && open.text !== open.title && <p className="mt-3 text-[14px] text-muted-foreground">{open.text}</p>}
          <div className="mt-4 grid grid-cols-5 gap-2 text-center">
            {([['kcal', open.kcal, 'var(--move)'], ['P', open.protein, 'var(--fuel)'], ['C', open.carbs, 'var(--train)'], ['F', open.fat, 'var(--gold)'], ['Fib', open.fibre, 'var(--violet)']] as const).map(([l, v, c]) => (
              <div key={l} className="rounded-2xl bg-secondary py-2"><div className="num text-[17px] font-bold" style={{ color: c }}>{v ?? '–'}</div><div className="text-[11px] text-muted-foreground">{l}</div></div>
            ))}
          </div>
          {open.coachNote && <div className="mt-3 rounded-2xl bg-secondary p-3 text-[13.5px]"><b>Coach:</b> {open.coachNote}</div>}
          <div className="mb-2 mt-5 flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => { const e = open; setOpen(null); openSheet({ kind: 'food', date, edit: e }) }}><Pencil size={15} /> Edit</Button>
            <Button variant="danger" className="flex-1" onClick={async () => { await updateDay(date, (d) => ({ ...d, meals: d.meals.filter((x) => x.id !== open.id) })); setOpen(null); toast('Meal removed') }}><Trash2 size={15} /> Delete</Button>
          </div>
        </div>)}
      </Sheet>
    </div>
  )
}

/** Food budget at a glance; opens the full budget page. */
function FoodBudgetCard() {
  const p = useProfile()!; const t = useToday(); const exps = useKey<Expense[]>(K.exp(t.slice(0, 7))) ?? []
  const s = monthSpend(p, t, exps)
  return (
    <button onClick={() => go('budget')} data-open-budget className="mt-3 flex w-full items-center gap-3 rounded-[22px] bg-card px-3.5 py-3 text-left ring-1 ring-border">
      <Fx name="budget" size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between"><span className="text-[14px] font-semibold">Food budget</span><span className="num text-[12.5px] text-muted-foreground">{money(s.total)} / {money(s.budget)}</span></div>
        <Bar className="mt-1.5 h-2" value={s.total} max={Math.max(1, s.budget)} color="var(--gold)" />
        <div className="mt-1 text-[11.5px] text-muted-foreground">{s.left >= 0 ? `${money(s.left)} left this month` : `${money(-s.left)} over this month`}</div>
      </div>
      <ChevronRight size={18} className="text-muted-foreground" />
    </button>
  )
}
