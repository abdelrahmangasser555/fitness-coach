import { Fx } from './fx'
import { cn } from '@/lib/utils'
import type { VState } from '@/lib/logic'

/** Verified / pending-review / rejected badge used on every user upload. */
export function VBadge({ state, className, compact }: { state: VState; className?: string; compact?: boolean }) {
  const m = {
    verified: { fx: 'verified' as const, t: 'Verified', c: 'bg-[var(--fuel)]/14 text-[color-mix(in_oklab,var(--fuel)_75%,var(--foreground))]' },
    pending: { fx: 'hourglass' as const, t: compact ? 'Pending' : 'Pending review', c: 'bg-[var(--gold)]/14 text-[var(--gold)]' },
    rejected: { fx: 'hourglass' as const, t: 'Not accepted', c: 'bg-destructive/14 text-destructive' },
  }[state]
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full py-0.5 pl-1 pr-2 text-[11px] font-semibold', m.c, className)}>
      {state === 'rejected' ? <span className="grid h-4 w-4 place-items-center">✕</span> : <Fx name={m.fx} size={16} />}{m.t}
    </span>
  )
}
