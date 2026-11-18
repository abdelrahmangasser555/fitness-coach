// Home context wheel state (partner / family / groups) and the sheets it opens. The selected context persists on this device.
import { useSyncExternalStore } from 'react'

export type CtxSheet = null
  | { kind: 'add' } | { kind: 'create' } | { kind: 'joinGroup'; code?: string } | { kind: 'joinFamily'; code?: string } | { kind: 'createFamily' }
  | { kind: 'partner' } | { kind: 'invite'; type: 'g' | 'f'; code: string } | { kind: 'group'; code: string } | { kind: 'family' } | { kind: 'partnerOpts' }
let sheet: CtxSheet = null
const KEY = 'fc.ctx'
let ctx: string | null = (() => { try { return localStorage.getItem(KEY) } catch { return null } })()
const ls = new Set<() => void>()
const emit = () => ls.forEach((f) => f())
const sub = (f: () => void) => { ls.add(f); return () => { ls.delete(f) } }
export function openCtx(s: CtxSheet) { sheet = s; emit() }
export const closeCtx = () => openCtx(null)
export function useCtxSheet() { return useSyncExternalStore(sub, () => sheet) }
export function setCtx(id: string) { ctx = id; try { localStorage.setItem(KEY, id) } catch { /* private mode */ } emit() }
export function useCtx() { return useSyncExternalStore(sub, () => ctx) }
