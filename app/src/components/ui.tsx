import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { dismissToast, toastAction } from '@/lib/app'
import { type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, useEffect } from 'react'

export function Card({ className, children, onClick, ...rest }: { className?: string; children: ReactNode; onClick?: () => void } & { [k: `data-${string}`]: string | number | boolean | undefined }) {
  return <div {...rest} onClick={onClick} className={cn('rounded-[22px] bg-card p-4 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset] ring-1 ring-border', onClick && 'cursor-pointer active:scale-[0.99] transition-transform', className)}>{children}</div>
}
export function SectionTitle({ children, action, sub }: { children: ReactNode; action?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-end justify-between gap-3 px-1">
      <div className="min-w-0">
        <h2 className="text-[19px] font-semibold tracking-tight">{children}</h2>
        {sub && <p className="text-[12.5px] text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  )
}
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'move' | 'fuel' | 'train' | 'danger'; size?: 'sm' | 'md' | 'lg' }
export function Button({ className, variant = 'primary', size = 'md', ...p }: BtnProps) {
  const v = {
    primary: 'bg-primary text-primary-foreground',
    secondary: 'bg-secondary text-secondary-foreground',
    ghost: 'bg-transparent text-foreground hover:bg-secondary',
    move: 'bg-gradient-to-r from-[var(--move)] to-[var(--move-2)] text-white',
    fuel: 'bg-gradient-to-r from-[var(--fuel)] to-[var(--fuel-2)] text-black',
    train: 'bg-gradient-to-r from-[var(--train)] to-[var(--train-2)] text-black',
    danger: 'bg-destructive/15 text-destructive',
  }[variant]
  const s = { sm: 'h-8 px-3 text-[13px] rounded-full', md: 'h-11 px-5 text-[15px] rounded-full', lg: 'h-14 px-6 text-[16px] rounded-2xl' }[size]
  return <button {...p} className={cn('inline-flex select-none items-center justify-center gap-2 font-semibold transition active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none', v, s, className)} />
}
export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cn('h-12 w-full rounded-2xl bg-secondary px-4 text-[16px] outline-none ring-1 ring-transparent placeholder:text-muted-foreground focus:ring-ring', className)} />
}
export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cn('min-h-24 w-full rounded-2xl bg-secondary px-4 py-3 text-[16px] outline-none ring-1 ring-transparent placeholder:text-muted-foreground focus:ring-ring', className)} />
}
export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return <div className="mb-1.5 mt-4 flex items-baseline justify-between px-1 text-[13px] font-medium text-muted-foreground"><span>{children}</span>{hint && <span className="text-[12px]">{hint}</span>}</div>
}
export function Segmented<T extends string>({ value, onChange, options, className }: { value: T | undefined; onChange: (v: T) => void; options: { value: T; label: ReactNode; icon?: ReactNode }[]; className?: string }) {
  return (
    <div className={cn('relative flex rounded-full bg-secondary p-1', className)}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button key={o.value} onClick={() => onChange(o.value)} className={cn('relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-[13.5px] font-medium transition-colors', on ? 'text-primary-foreground' : 'text-muted-foreground')}>
            {on && <motion.span layoutId={`seg-${options.map((x) => x.value).join('')}`} className="absolute inset-0 -z-10 rounded-full bg-primary" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            {o.icon}{o.label}
          </button>
        )
      })}
    </div>
  )
}
export function Chip({ children, tone = 'muted', className, blink }: { children: ReactNode; tone?: 'muted' | 'move' | 'fuel' | 'train' | 'gold' | 'violet'; className?: string; blink?: boolean }) {
  const t = { muted: 'bg-secondary text-muted-foreground', move: 'bg-[var(--move)]/15 text-[var(--move)]', fuel: 'bg-[var(--fuel)]/15 text-[color-mix(in_oklab,var(--fuel)_70%,var(--foreground))]', train: 'bg-[var(--train)]/15 text-[color-mix(in_oklab,var(--train)_75%,var(--foreground))]', gold: 'bg-[var(--gold)]/15 text-[var(--gold)]', violet: 'bg-[var(--violet)]/15 text-[var(--violet)]' }[tone]
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', t, blink && 'blink', className)}>{children}</span>
}
export function Bar({ value, max, color = 'var(--move)', className, marker }: { value: number; max: number; color?: string; className?: string; marker?: number }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100))
  const over = value > max
  return (
    <div className={cn('relative h-2.5 w-full overflow-hidden rounded-full bg-secondary', className)}>
      <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 120, damping: 22 }} className="h-full rounded-full" style={{ background: over ? 'var(--gold)' : color }} />
      {marker != null && <div className="absolute top-0 h-full w-0.5 bg-foreground/60" style={{ left: `${Math.min(100, (marker / (max || 1)) * 100)}%` }} />}
    </div>
  )
}
export function Sheet({ open, onClose, title, children, tall }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; tall?: boolean }) {
  useEffect(() => {
    if (!open) return
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', f); document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', f); document.body.style.overflow = '' }
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" />
          <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 600) onClose() }}
            className={cn('relative z-10 flex w-full max-w-lg flex-col rounded-t-[28px] bg-popover pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl md:rounded-[28px]', tall ? 'h-[92dvh]' : 'max-h-[92dvh]')}>
            <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-foreground/20 md:hidden" />
            <div className="flex shrink-0 items-center justify-between px-5 pb-1 pt-3">
              <div className="text-[17px] font-semibold">{title}</div>
              <button aria-label="Close" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-secondary text-muted-foreground"><X size={16} /></button>
            </div>
            <div data-sheet-body className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-2 [-webkit-overflow-scrolling:touch] [touch-action:pan-y]" onPointerDown={(e) => e.stopPropagation()}>{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
export function Stat({ label, value, unit, tone, sub }: { label: ReactNode; value: ReactNode; unit?: string; tone?: string; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[12px] font-medium text-muted-foreground">{label}</div>
      <div className="num mt-0.5 text-[22px] font-semibold leading-none" style={tone ? { color: tone } : undefined}>{value}<span className="ml-0.5 text-[13px] font-medium text-muted-foreground">{unit}</span></div>
      {sub && <div className="mt-1 text-[11.5px] text-muted-foreground">{sub}</div>}
    </div>
  )
}
export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-8 text-center">
      {icon && <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">{icon}</div>}
      <div className="text-[15px] font-semibold">{title}</div>
      {body && <div className="mt-1 max-w-xs text-[13px] text-muted-foreground">{body}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
export function Toast({ msg }: { msg: string | null }) {
  const tap = msg ? toastAction() : null
  return (
    <AnimatePresence>
      {msg && <motion.div key={msg} data-toast data-toast-action={tap ? '' : undefined} role={tap ? 'button' : undefined} onClick={tap ? () => { dismissToast(); tap() } : undefined} initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }} className={cn('fixed left-1/2 top-[max(12px,env(safe-area-inset-top))] z-[60] max-w-[92vw] -translate-x-1/2 truncate rounded-full bg-popover px-4 py-2 text-[13.5px] font-medium shadow-xl ring-1 ring-border', tap && 'cursor-pointer active:scale-[0.98]')}>{msg}</motion.div>}
    </AnimatePresence>
  )
}
