import type { DayPlan, Pantry, PlanMeal, Profile } from './model'
import { dow } from './model'

/** Fallback plan when the coach hasn't written plan:<date> yet. Simple, Egyptian-kitchen friendly, budget aware. */
export function autoPlan(p: Profile, date: string, kcal: number, protein: number, pantry?: Pantry, loc?: string): DayPlan {
  const kind = loc === 'office' ? 'office' : loc === 'out' ? 'out' : p.weekPattern?.[dow(date)] ?? 'home'
  const mum = pantry?.mum?.find((m) => m.date === date)
  const fridge = (pantry?.fridge || []).map((f) => f.item.toLowerCase())
  const has = (w: string) => fridge.some((f) => f.includes(w))
  const k = (r: number) => Math.round((kcal * r) / 10) * 10
  const pr = (r: number) => Math.round(protein * r)
  const meals: PlanMeal[] = [
    { slot: 'Breakfast', time: '07:00', title: has('egg') || !fridge.length ? '3 eggs, foul & wholegrain baladi' : 'Greek yogurt, oats & banana', items: ['3 eggs (boiled or omelette)', '½ cup foul with olive oil & cumin', '1 small baladi bread', 'Cucumber & tomato'], where: 'Home', source: 'home', kcal: k(0.25), protein: pr(0.25), cost: 0 },
    mum
      ? { slot: 'Lunch', time: '15:30', title: `Mum’s ${mum.dish}`, items: ['1 plate, protein first', 'Half the usual rice/bread', 'Big salad on the side'], where: 'Home (mum)', source: 'mum', kcal: k(0.35), protein: pr(0.35), cost: 0 }
      : kind === 'office' || kind === 'out'
        ? { slot: 'Lunch', time: '13:30', title: 'Grilled chicken bowl', items: ['Grilled chicken / shish tawook (250 g)', 'Rice ½ portion or baladi ½', 'Salad + tahini on the side'], where: 'Order near the office', source: 'outside', kcal: k(0.35), protein: pr(0.38), cost: 180 }
        : { slot: 'Lunch', time: '15:30', title: 'Chicken, rice & salad', items: ['Chicken breast 200 g', 'Rice 1 cup cooked', 'Green salad, lemon & olive oil'], where: 'Home', source: 'home', kcal: k(0.35), protein: pr(0.35), cost: 0 },
    { slot: 'Snack', time: '17:30', title: has('yog') ? 'Greek yogurt & fruit' : 'Protein shake or Greek yogurt', items: ['Greek yogurt 200 g or 1 scoop whey', '1 fruit (apple / guava)'], where: 'Groceries', source: 'groceries', kcal: k(0.12), protein: pr(0.15), cost: 40 },
    { slot: 'Dinner', time: '21:00', title: has('tuna') ? 'Tuna salad bowl' : 'Light protein dinner', items: ['Tuna / cottage cheese / grilled fish', 'Big salad', 'Small handful of nuts'], where: 'Home', source: 'home', kcal: k(0.28), protein: pr(0.25), cost: 0 },
  ]
  return { date, by: 'auto', meals, note: mum ? `Built around mum’s ${mum.dish}.` : undefined }
}
