// Pantry / fridge / freezer: shared by the app (screens/Pantry.tsx) and the coach CLI (scripts/coach.mjs).
// Stored under the existing `pantry` key: {fridge: PantryItem[] (all places, see `where`), mum, notes, seeded?}.
export type Where = 'fridge' | 'cupboard' | 'freezer'
export type Unit = 'pcs' | 'g' | 'kg' | 'ml' | 'l' | 'loaf' | 'can' | 'pack' | 'cup'
export interface PantryItem {
  id: string; item: string; added: string
  qty?: string // legacy free text (old fridge chips)
  amount?: number; unit?: Unit; where?: Where
  seed?: string // seed id (built-in image) …
  photo?: string // … or a blob id (photo the user took)
  emoji?: string; low?: boolean; updatedAt?: string; usedAt?: string
}
export interface Pantry { fridge: PantryItem[]; mum: { date: string; dish: string; meal?: string }[]; notes?: string; seeded?: boolean }
export interface Seed { id: string; name: string; where: Where; unit: Unit; amount: number; emoji: string; img?: boolean; kcal: number; protein: number; per: string; match: string[] }
// kcal/protein per `per` (rough Egyptian household portions). img: true = clay image in assets/pantry/<id>.webp
export const SEEDS: Seed[] = [
  { id: 'eggs', name: 'Eggs', where: 'fridge', unit: 'pcs', amount: 10, emoji: '🥚', img: true, kcal: 72, protein: 6, per: '1 egg', match: ['egg', 'بيض'] },
  { id: 'aish', name: 'Aish baladi', where: 'cupboard', unit: 'loaf', amount: 5, emoji: '🫓', img: true, kcal: 250, protein: 9, per: '1 loaf', match: ['aish', 'bread', 'baladi', 'عيش'] },
  { id: 'foul', name: 'Foul medames', where: 'cupboard', unit: 'can', amount: 2, emoji: '🫘', img: true, kcal: 330, protein: 21, per: '1 can (400 g)', match: ['foul', 'ful', 'fava', 'فول'] },
  { id: 'cheese', name: 'White cheese', where: 'fridge', unit: 'g', amount: 500, emoji: '🧀', img: true, kcal: 260, protein: 15, per: '100 g', match: ['cheese', 'gibna', 'domty', 'جبن'] },
  { id: 'yoghurt', name: 'Yoghurt', where: 'fridge', unit: 'cup', amount: 4, emoji: '🥛', img: true, kcal: 110, protein: 6, per: '1 cup', match: ['yoghurt', 'yogurt', 'zabadi', 'زبادي'] },
  { id: 'rice', name: 'Rice', where: 'cupboard', unit: 'kg', amount: 1, emoji: '🍚', img: true, kcal: 360, protein: 7, per: '100 g dry', match: ['rice', 'roz', 'رز'] },
  { id: 'chicken', name: 'Chicken breast', where: 'freezer', unit: 'kg', amount: 1, emoji: '🍗', kcal: 165, protein: 31, per: '100 g', match: ['chicken', 'frakh', 'فراخ'] },
  { id: 'tuna', name: 'Tuna', where: 'cupboard', unit: 'can', amount: 3, emoji: '🐟', kcal: 190, protein: 30, per: '1 can drained', match: ['tuna', 'تونة'] },
  { id: 'pasta', name: 'Pasta', where: 'cupboard', unit: 'pack', amount: 2, emoji: '🍝', kcal: 350, protein: 12, per: '100 g dry', match: ['pasta', 'macarona', 'penne', 'مكرونة'] },
  { id: 'tomatoes', name: 'Tomatoes', where: 'fridge', unit: 'kg', amount: 1, emoji: '🍅', kcal: 18, protein: 1, per: '100 g', match: ['tomato', 'طماطم'] },
  { id: 'cucumbers', name: 'Cucumbers', where: 'fridge', unit: 'kg', amount: 0.5, emoji: '🥒', kcal: 15, protein: 1, per: '100 g', match: ['cucumber', 'khiyar', 'خيار'] },
  { id: 'oats', name: 'Oats', where: 'cupboard', unit: 'g', amount: 500, emoji: '🥣', kcal: 380, protein: 13, per: '100 g', match: ['oat', 'شوفان'] },
  { id: 'milk', name: 'Milk', where: 'fridge', unit: 'l', amount: 1, emoji: '🥛', kcal: 64, protein: 3.3, per: '100 ml', match: ['milk', 'laban', 'لبن'] },
  { id: 'bananas', name: 'Bananas', where: 'cupboard', unit: 'pcs', amount: 6, emoji: '🍌', kcal: 105, protein: 1.3, per: '1 banana', match: ['banana', 'moz', 'موز'] },
  { id: 'molokhia', name: 'Molokhia', where: 'freezer', unit: 'pack', amount: 2, emoji: '🥬', kcal: 120, protein: 6, per: '1 pack (400 g) cooked', match: ['molokhia', 'mulukhiyah', 'ملوخية'] },
  { id: 'lentils', name: 'Lentils', where: 'cupboard', unit: 'kg', amount: 0.5, emoji: '🫘', kcal: 350, protein: 25, per: '100 g dry', match: ['lentil', 'ads', 'عدس'] },
  { id: 'potatoes', name: 'Potatoes', where: 'cupboard', unit: 'kg', amount: 1, emoji: '🥔', kcal: 77, protein: 2, per: '100 g', match: ['potato', 'batates', 'بطاطس'] },
  { id: 'dates', name: 'Dates', where: 'cupboard', unit: 'g', amount: 500, emoji: '🌴', kcal: 280, protein: 2.5, per: '100 g', match: ['date', 'tamr', 'balah', 'تمر', 'بلح'] },
]
export const UNITS: Unit[] = ['pcs', 'g', 'kg', 'ml', 'l', 'loaf', 'can', 'pack', 'cup']
export const step = (u?: Unit) => (u === 'g' || u === 'ml' ? 100 : u === 'kg' || u === 'l' ? 0.25 : 1)
export const fmtAmt = (x: Pick<PantryItem, 'amount' | 'unit' | 'qty'>) => x.amount == null ? x.qty || '' : `${+x.amount.toFixed(2)} ${x.unit === 'pcs' ? '' : x.unit ?? ''}`.trim()
export const seedOf = (x: Pick<PantryItem, 'seed' | 'item'>) => SEEDS.find((s) => s.id === x.seed) ?? SEEDS.find((s) => s.match.some((m) => x.item.toLowerCase().includes(m)))
export const isLow = (x: PantryItem) => !!x.low || (x.amount != null && x.amount <= (x.unit === 'g' || x.unit === 'ml' ? 100 : x.unit === 'kg' || x.unit === 'l' ? 0.25 : 1))
export const isOut = (x: PantryItem) => x.amount != null && x.amount <= 0

/** Home meals the coach (and the app) can suggest from what is in stock. need = seed ids, use = amount per serving in the item's seed unit. */
export interface Recipe { id: string; title: string; slot: 'breakfast' | 'lunch' | 'dinner' | 'snack'; need: [string, number][]; optional?: string[]; kcal: number; protein: number; how: string }
export const RECIPES: Recipe[] = [
  { id: 'foul-eggs', title: 'Foul, eggs and aish baladi', slot: 'breakfast', need: [['foul', 0.5], ['eggs', 2], ['aish', 1]], optional: ['tomatoes', 'cucumbers'], kcal: 560, protein: 33, how: 'Half a can of foul with oil and cumin, two boiled eggs, one loaf, salad on the side.' },
  { id: 'egg-cheese', title: 'Eggs with white cheese', slot: 'breakfast', need: [['eggs', 3], ['cheese', 60], ['aish', 1]], optional: ['tomatoes', 'cucumbers'], kcal: 620, protein: 36, how: 'Three-egg omelette, a slice of gibna beda, one loaf, tomato and cucumber.' },
  { id: 'oats-banana', title: 'Oats with milk and banana', slot: 'breakfast', need: [['oats', 60], ['milk', 0.25], ['bananas', 1]], optional: ['dates'], kcal: 500, protein: 18, how: '60 g oats cooked in 250 ml milk, sliced banana, a date or two if you like.' },
  { id: 'chicken-rice', title: 'Chicken, rice and salad', slot: 'lunch', need: [['chicken', 0.2], ['rice', 0.08]], optional: ['tomatoes', 'cucumbers'], kcal: 640, protein: 50, how: '200 g grilled chicken, a cup of cooked rice (80 g dry), big salad.' },
  { id: 'molokhia-chicken', title: 'Molokhia with chicken and rice', slot: 'lunch', need: [['molokhia', 0.5], ['chicken', 0.15], ['rice', 0.07]], kcal: 620, protein: 42, how: 'Half a pack of molokhia, 150 g chicken, a modest scoop of rice.' },
  { id: 'tuna-pasta', title: 'Tuna pasta with tomato', slot: 'dinner', need: [['tuna', 1], ['pasta', 0.2]], optional: ['tomatoes'], kcal: 560, protein: 40, how: '80 g pasta (a fifth of a pack), one can of tuna, quick tomato sauce.' },
  { id: 'lentil-soup', title: 'Lentil soup with bread', slot: 'dinner', need: [['lentils', 0.08], ['aish', 0.5]], optional: ['potatoes'], kcal: 430, protein: 24, how: '80 g red lentils simmered with onion and cumin, half a loaf.' },
  { id: 'yoghurt-dates', title: 'Yoghurt with dates', slot: 'snack', need: [['yoghurt', 1], ['dates', 30]], kcal: 200, protein: 7, how: 'A cup of yoghurt with three dates.' },
  { id: 'tuna-salad', title: 'Tuna salad', slot: 'dinner', need: [['tuna', 1], ['tomatoes', 0.15], ['cucumbers', 0.1]], kcal: 260, protein: 32, how: 'One can of tuna over tomato and cucumber, lemon and a little oil.' },
  { id: 'eggs-potato', title: 'Eggs and potatoes', slot: 'dinner', need: [['eggs', 3], ['potatoes', 0.2]], kcal: 400, protein: 21, how: 'Boiled or air-fried potato (200 g) with three eggs.' },
]
/** amount of a seed in stock, converted to the seed's unit (g↔kg, ml↔l); undefined amounts count as "some" (1 serving). */
export function stockOf(items: PantryItem[], seedId: string): number {
  const s = SEEDS.find((x) => x.id === seedId)!; let n = 0
  for (const it of items) { if (seedOf(it)?.id !== seedId) continue
    if (it.amount == null) { n += 1e9; continue }
    const a = it.amount, u = it.unit ?? s.unit
    n += u === s.unit ? a : u === 'g' && s.unit === 'kg' ? a / 1000 : u === 'kg' && s.unit === 'g' ? a * 1000 : u === 'ml' && s.unit === 'l' ? a / 1000 : u === 'l' && s.unit === 'ml' ? a * 1000 : a }
  return n
}
export function canMake(items: PantryItem[]) {
  return RECIPES.map((r) => { const missing = r.need.filter(([id, q]) => stockOf(items, id) < q).map(([id]) => id); return { ...r, missing, ok: !missing.length } })
    .sort((a, b) => Number(b.ok) - Number(a.ok) || a.missing.length - b.missing.length)
}
/** Decrement items for one serving of a recipe (or a list of [seedId|itemId, amount]). Returns the new list and what ran low. */
/** Take the used amounts off the pantry. Not a React hook (it used to be named useItems). */
export function consumeItems(items: PantryItem[], uses: [string, number][], now = new Date().toISOString()) {
  const next = items.map((x) => ({ ...x })); const low: string[] = []
  for (const [key, q0] of uses) {
    const it = next.find((x) => x.id === key) ?? next.find((x) => seedOf(x)?.id === key && (x.amount ?? 1) > 0); if (!it || it.amount == null) continue
    const s = seedOf(it); let q = q0
    if (s && it.unit && it.unit !== s.unit) q = it.unit === 'g' || it.unit === 'ml' ? q0 * 1000 : q0 / 1000
    it.amount = Math.max(0, +(it.amount - q).toFixed(3)); it.usedAt = now; it.updatedAt = now
    if (isLow(it)) low.push(it.item)
  }
  return { items: next, low }
}
