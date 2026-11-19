import type { FoodEntry, Session } from './model'
export type SheetState = { kind: 'food'; date?: string; edit?: FoodEntry } | { kind: 'photo'; date?: string } | { kind: 'scan' } | { kind: 'workout'; session: Session; date?: string } | { kind: 'train'; today?: boolean } | { kind: 'person'; code: string; ctx?: { kind: 'couple' | 'family' | 'group'; code: string } } | { kind: 'coachName' } | null
let setter: ((s: SheetState) => void) | null = null
export function bindSheets(f: (s: SheetState) => void) { setter = f }
export function openSheet(s: SheetState) { setter?.(s) }
