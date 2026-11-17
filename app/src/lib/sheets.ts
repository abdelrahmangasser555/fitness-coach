import type { FoodEntry, Session } from './model'
export type SheetState = { kind: 'food'; date?: string; edit?: FoodEntry } | { kind: 'photo'; date?: string } | { kind: 'scan' } | { kind: 'workout'; session: Session; date?: string } | { kind: 'gym'; session?: Session } | null
let setter: ((s: SheetState) => void) | null = null
export function bindSheets(f: (s: SheetState) => void) { setter = f }
export function openSheet(s: SheetState) { setter?.(s) }
