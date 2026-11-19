// Home context wheel: a semicircle dial at the top of Today with partner / family / groups.
// Drag sideways or tap an item to bring it to the top. The top item is in colour and named; the rest are greyscale.
// Tapping the top item again opens its options. The choice persists on this device (lib/ctx).
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import { charSrc } from './char'
import { GroupPic, RankBadge, TierEmblem, groupIconSrc } from './groups'
import { useBoards, placeIn } from '@/lib/boards'
import { MeAvatar } from './peer-avatar'
import { useGroups } from '@/lib/groups'
import { useTogether } from '@/lib/together'
import { openCtx, setCtx, useCtx } from '@/lib/ctx'
import { useProfile } from '@/lib/app'
import { feedback } from '@/lib/feedback'
import { cn } from '@/lib/utils'

export interface CtxItem { id: string; label: string; kind: 'partner' | 'family' | 'group'; render: (size: number, gray: boolean) => React.ReactNode; rank?: number; tier?: string }
const first = (n?: string) => (n || '').split(' ')[0]

export function useContexts(): CtxItem[] {
  const tv = useTogether(); const groups = useGroups(); const p = useProfile(); const boards = useBoards()
  return useMemo(() => {
    const placeOf = (id: string) => { const b = boards.find((x) => x.id === id); const me = b?.rows.find((r) => r.me); return b && me && b.rows.length > 1 ? placeIn(b.rows, me.code) || undefined : undefined }
    const out: CtxItem[] = []
    if (tv.couple && tv.couple.status !== 'left') out.push({ id: 'partner', kind: 'partner', label: `${first(p?.name) || 'You'} & ${first(tv.couple.name) || 'Partner'}`, render: (s, gray) => <img src={charSrc('couple')} alt="" draggable={false} className="object-contain" style={{ width: s, height: s, filter: gray ? 'grayscale(1)' : undefined }} /> })
    if (tv.family) {
      out.push({ id: 'family', kind: 'family', label: tv.family.name || 'Family', rank: placeOf('family'), render: (s, gray) => tv.family?.image ? <img src={tv.family.image} alt="" draggable={false} className="rounded-full object-cover" style={{ width: s, height: s, filter: gray ? 'grayscale(1)' : undefined }} /> : <img src={charSrc('family')} alt="" draggable={false} className="object-contain" style={{ width: s, height: s, filter: gray ? 'grayscale(1)' : undefined }} /> }) }
    for (const g of groups) {
      out.push({ id: 'g:' + g.code, kind: 'group', label: g.name, tier: g.tier, rank: g.me?.plays ? placeOf(g.code) : undefined, render: (s, gray) => <GroupPic g={g} size={s} gray={gray} /> }) }
    return out
  }, [tv, groups, p?.name, boards])
}
/** The persisted context, falling back to the first one available. */
export function useActiveCtx(items: CtxItem[]): string | null {
  const saved = useCtx()
  return items.find((i) => i.id === saved)?.id ?? items[0]?.id ?? null
}

const STEP = 32 // degrees between items
const R = 150
const RY = 105 // the dial is a flattened arc so two items fit on each side
const TOP = 60 // y of the selected item's centre
const PAD = 26 // room above the road's apex for half its stroke
export function ContextWheel({ items, active, beside }: { items: CtxItem[]; active: string | null; beside?: React.ReactNode }) {
  const p = useProfile()
  const idx = Math.max(0, items.findIndex((i) => i.id === active))
  const [pos, setPos] = useState(idx); const [drag, setDrag] = useState(false)
  const st = useRef<{ x: number; pos: number; moved: boolean; id: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!drag) setPos(idx) }, [idx, drag])
  const pick = (i: number) => { const it = items[i]; if (!it) return; if (it.id !== active) { setCtx(it.id); feedback('toggle') } setPos(i) }
  const reselect = (it: CtxItem) => { feedback('open'); openCtx(it.kind === 'group' ? { kind: 'group', code: it.id.slice(2) } : it.kind === 'family' ? { kind: 'family' } : { kind: 'partnerOpts' }) }
  const onDown = (e: React.PointerEvent) => { st.current = { x: e.clientX, pos, moved: false, id: e.pointerId } }
  const onMove = (e: React.PointerEvent) => {
    const s = st.current; if (!s) return; const dx = e.clientX - s.x
    if (!s.moved && Math.abs(dx) > 6) { s.moved = true; setDrag(true); box.current?.setPointerCapture(s.id) }
    if (s.moved) setPos(Math.max(-0.4, Math.min(items.length - 0.6, s.pos - dx / ((R * STEP * Math.PI) / 180))))
  }
  const onUp = (e: React.PointerEvent) => {
    const s = st.current; st.current = null; if (!s) return
    if (s.moved) { setDrag(false); pick(Math.max(0, Math.min(items.length - 1, Math.round(pos)))); return }
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-ctx-item]'); if (!el) return
    const i = items.findIndex((x) => x.id === el.dataset.ctxItem); if (i < 0) return
    if (items[i].id === active) reselect(items[i]); else pick(i)
  }
  const cur = items[idx]
  return (
    <div className="relative -mx-4 select-none" data-ctx-wheel={active ?? ''}>
      <div className="absolute left-4 top-0 z-20 flex items-center gap-1.5"><MeAvatar id={p?.avatar} sex={p?.sex} size={40} />{beside}</div>
      <button onClick={() => openCtx({ kind: 'add' })} aria-label="Add group, family or partner" data-ctx-plus className="absolute right-4 top-0 z-20 grid h-10 w-10 place-items-center rounded-full bg-[var(--move)] text-white shadow-[0_6px_18px_-6px_var(--move)] active:scale-95"><Plus size={22} strokeWidth={2.6} /></button>
      <div ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { st.current = null; setDrag(false) }} className="relative h-[158px] touch-pan-y overflow-clip">
        {/* the road: drawn with room above its apex, so the 44px stroke is never cut off at the top */}
        <svg className="pointer-events-none absolute left-1/2 -translate-x-1/2" style={{ top: TOP - PAD }} width={R * 2 + 40} height={RY + PAD} viewBox={`${-R - 20} ${-PAD} ${R * 2 + 40} ${RY + PAD}`}>
          <path d={`M ${-R} ${RY} A ${R} ${RY} 0 0 1 ${R} ${RY}`} fill="none" stroke="currentColor" strokeOpacity=".09" strokeWidth="44" strokeLinecap="round" />
          <path d={`M ${-R} ${RY} A ${R} ${RY} 0 0 1 ${R} ${RY}`} fill="none" stroke="currentColor" strokeOpacity=".12" strokeDasharray="2 8" strokeWidth="2" />
        </svg>
        {items.map((it, i) => {
          const a = ((i - pos) * STEP * Math.PI) / 180; const on = i === idx && !drag; const near = Math.abs(i - pos) < 0.5
          const x = R * Math.sin(a); const y = RY * (1 - Math.cos(a)); const size = near ? 74 : 50
          const off = Math.abs(a) > Math.PI * 0.6 // off the dial: kept in the DOM, not drawn
          return (
            <div key={it.id} data-ctx-item={it.id} data-selected={on || undefined} role="button" aria-label={it.label}
              className={cn('absolute left-1/2 flex items-center justify-center rounded-full', !drag && 'transition-all duration-300 ease-out')}
              style={{ top: TOP, width: size + 10, height: size + 10, transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`, zIndex: near ? 3 : 1, opacity: near ? 1 : 0.75, visibility: off ? 'hidden' : undefined }}>
              <div className={cn('grid place-items-center rounded-full', near ? 'bg-card shadow-[0_8px_24px_-8px_rgba(0,0,0,.45)] ring-2 ring-[var(--gold)]' : 'bg-secondary')} style={{ width: size + 8, height: size + 8 }}>
                {it.render(size, !near)}
              </div>
              {it.rank && <RankBadge n={it.rank} size={near ? 22 : 16} className="absolute -bottom-0.5 -right-0.5" />}
            </div>)
        })}
      </div>
        <div className="pointer-events-none -mt-3 flex flex-col items-center">
          {cur && <motion.div key={cur.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex max-w-[70%] items-center gap-1.5" data-ctx-name>
            <span className="truncate text-[17px] font-extrabold tracking-tight">{cur.label}</span>
            {cur.tier && <TierEmblem tier={cur.tier as 'C'} size={20} />}
          </motion.div>}
          <span className="text-[10.5px] text-muted-foreground">{items.length > 1 ? 'Swipe to switch · tap again for options' : 'Tap for options'}</span>
        </div>
    </div>
  )
}
/** No partner, family or group yet: one card with every way in. */
export function TogetherStart() {
  return (
    <div className="mt-3 rounded-[26px] bg-secondary/50 p-4" data-together-start>
      <div className="flex items-center gap-3">
        <div className="flex -space-x-3">{(['girls', 'boys', 'nerds'] as const).map((n) => <img key={n} src={groupIconSrc(n, 48)} className="h-11 w-11 rounded-full ring-2 ring-background" alt="" />)}</div>
        <div className="min-w-0 flex-1"><div className="text-[15px] font-bold">Train together</div><div className="text-[12px] text-muted-foreground">Groups, family or your partner. Compete on verified streaks.</div></div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button onClick={() => openCtx({ kind: 'create' })} className="rounded-2xl bg-[var(--move)] py-2.5 text-[13.5px] font-bold text-white" data-start="create-group">Create group</button>
        <button onClick={() => openCtx({ kind: 'joinGroup' })} className="rounded-2xl bg-card py-2.5 text-[13.5px] font-semibold ring-1 ring-border" data-start="join-group">Join group</button>
        <button onClick={() => openCtx({ kind: 'joinFamily' })} className="rounded-2xl bg-card py-2.5 text-[13.5px] font-semibold ring-1 ring-border" data-start="join-family">Join family</button>
        <button onClick={() => openCtx({ kind: 'partner' })} className="rounded-2xl bg-card py-2.5 text-[13.5px] font-semibold ring-1 ring-border" data-start="partner">Add partner</button>
      </div>
    </div>
  )
}
