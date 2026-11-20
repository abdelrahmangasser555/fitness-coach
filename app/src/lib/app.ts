import { useEffect, useState } from 'react'
import { store } from './store'
import { K, type Profile, type DayLog, type DayPlan, today, DEFAULT_PROFILE } from './model'
import { useKey } from './hooks'

// ---------- tiny hash router ----------
export function parseHash() {
  const h = location.hash.replace(/^#\/?/, '')
  const [path, q] = h.split('?')
  return { path: path || 'today', q: new URLSearchParams(q || '') }
}
export function go(path: string) { location.hash = '#/' + path }
export function useRoute() {
  const [r, setR] = useState(parseHash())
  useEffect(() => { const f = () => setR(parseHash()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  return r
}

// ---------- domain hooks ----------
export function useProfile() { return useKey<Profile>(K.profile) }
export function useDay(d: string) { return useKey<DayLog>(K.day(d)) }
export function getDay(d: string) { return store.get<DayLog>(K.day(d)) }
export function getPlan(d: string) { return store.get<DayPlan>(K.plan(d)) }
export async function updateDay(d: string, fn: (x: DayLog) => DayLog) {
  await store.update<DayLog>(K.day(d), (p) => fn(p ? { ...p, meals: [...(p.meals || [])], workouts: [...(p.workouts || [])] } : { meals: [], workouts: [] }))
}
export async function updateProfile(fn: (p: Profile) => Profile) {
  await store.update<Profile>(K.profile, (p) => fn(p ?? DEFAULT_PROFILE()))
}
export function useToday() {
  const [d, setD] = useState(today())
  useEffect(() => { const t = setInterval(() => setD(today()), 60_000); return () => clearInterval(t) }, [])
  return d
}

// ---------- toast ----------
let toastSet: ((s: string | null) => void) | null = null
export function bindToast(f: (s: string | null) => void) { toastSet = f }
let toastTimer: ReturnType<typeof setTimeout> | undefined
let toastTap: (() => void) | null = null
/** Show a short message. `onClick` makes it tappable (e.g. open the chat it came from). */
export function toast(s: string, opts: { onClick?: () => void; ms?: number } = {}) {
  toastTap = opts.onClick ?? null; toastSet?.(s); clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastTap = null; toastSet?.(null) }, opts.ms ?? (opts.onClick ? 3800 : 2200))
}
export function toastAction() { return toastTap }
export function dismissToast() { clearTimeout(toastTimer); toastTap = null; toastSet?.(null) }

// ---------- theme ----------
export function getTheme(): 'dark' | 'light' { return (localStorage.getItem('fc.theme') as 'dark' | 'light') || 'dark' }
export function applyTheme(t: 'dark' | 'light') {
  localStorage.setItem('fc.theme', t)
  document.documentElement.classList.toggle('dark', t === 'dark')
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#000000' : '#f2f2f7')
}

export const money = (n: number, c = 'EGP') => `${Math.round(n).toLocaleString('en-US')} ${c}`
