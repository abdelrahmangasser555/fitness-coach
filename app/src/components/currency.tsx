// XP and Points, drawn the same way everywhere. Icons, names and colours come from src/config/branding.ts.
import { BRAND, type BrandMark, type Currency } from '@/config/branding'
import { cn } from '@/lib/utils'

export function CurrencyIcon({ kind, size = 16, className, glow }: { kind: BrandMark; size?: number; className?: string; glow?: boolean }) {
  const b = BRAND[kind]
  return <img src={b.icon} alt={b.name} width={size} height={size} draggable={false} data-currency-icon={kind} className={cn('inline-block shrink-0 select-none', className)} style={{ width: size, height: size, filter: glow ? `drop-shadow(0 0 ${Math.round(size / 3)}px ${b.glow}aa)` : `drop-shadow(0 ${size > 24 ? 3 : 1}px ${size > 24 ? 5 : 2}px rgba(0,0,0,.35))` }} />
}
export const XpIcon = (p: { size?: number; className?: string; glow?: boolean }) => <CurrencyIcon kind="xp" {...p} />
export const PointsIcon = (p: { size?: number; className?: string; glow?: boolean }) => <CurrencyIcon kind="points" {...p} />
/** The one kiss mark: every "Send a kiss" button, kiss bubble, notification and overlay uses this. */
export const KissIcon = (p: { size?: number; className?: string; glow?: boolean }) => <CurrencyIcon kind="kiss" {...p} />

const fmt = (n: number) => n.toLocaleString('en-US')
/** "🟣 1,240 XP" or "🪙 32 pts": icon + number + unit, one line. `sign` shows +/− for log rows. */
export function Amount({ kind, value, size = 15, unit = true, sign, className, numClass }: { kind: Currency; value: number | null | undefined; size?: number; unit?: boolean; sign?: boolean; className?: string; numClass?: string }) {
  const b = BRAND[kind]
  const v = value ?? null
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', className)} data-amount={kind}>
      <CurrencyIcon kind={kind} size={size} />
      <span className={cn('num font-bold', numClass)}>{v == null ? '—' : `${sign && v > 0 ? '+' : ''}${fmt(v)}`}</span>
      {unit && <span className="text-[0.8em] font-semibold opacity-70">{b.short}</span>}
    </span>
  )
}
export const Xp = (p: Omit<Parameters<typeof Amount>[0], 'kind'>) => <Amount kind="xp" {...p} />
export const Pts = (p: Omit<Parameters<typeof Amount>[0], 'kind'>) => <Amount kind="points" {...p} />
export const currencyName = (k: Currency) => BRAND[k].name
