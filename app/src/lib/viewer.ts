// Opens the shared image viewer. Screens pass blob ids or already-signed URLs.
import { feedback } from './feedback'

export interface ViewImage {
  id?: string
  full?: string
  thumb?: string
  name?: string
  at?: string
  resolve?: () => Promise<string | undefined>
}
export interface ViewerState {
  items: ViewImage[]
  index: number
  origin?: { left: number; top: number; width: number; height: number }
  compare?: boolean
}
type Setter = (s: ViewerState | null) => void
let set: Setter = () => {}
export function bindViewer(fn: Setter) { set = fn }
export function closeViewer() { set(null) }
export function openViewer(items: ViewImage[], index = 0, origin?: DOMRect | ViewerState['origin'], opts?: { compare?: boolean }) {
  const list = items.filter((x) => x.id || x.full || x.thumb)
  if (!list.length) return
  feedback('open')
  const o = origin && 'left' in origin ? { left: origin.left, top: origin.top, width: origin.width, height: origin.height } : undefined
  set({ items: list, index: Math.max(0, Math.min(index, list.length - 1)), origin: o, compare: opts?.compare })
}
