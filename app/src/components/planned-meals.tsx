// Today's planned meals (coach plan or auto plan). Hidden from Today since round 10 while meals are being
// reworked; kept here so it can come back. Usage: <PlannedMeals plan={plan} tKcal={tKcal} />
import { Card, Chip, SectionTitle } from '@/components/ui'
import { money } from '@/lib/app'
import type { DayPlan } from '@/lib/model'

export function PlannedMeals({ plan, tKcal }: { plan: DayPlan; tKcal: number }) {
  return (<>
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
  </>)
}
