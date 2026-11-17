import { motion } from 'framer-motion'
import { useId } from 'react'

export type Ring = { value: number; max: number; from: string; to: string }
export function Rings({ rings, size = 168, stroke = 18, gap = 4, children }: { rings: Ring[]; size?: number; stroke?: number; gap?: number; children?: React.ReactNode }) {
  const id = useId().replace(/:/g, '')
  const c = size / 2
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <defs>
          {rings.map((r, i) => (
            <linearGradient key={i} id={`${id}g${i}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={r.from} /><stop offset="100%" stopColor={r.to} />
            </linearGradient>
          ))}
        </defs>
        {rings.map((r, i) => {
          const rad = c - stroke / 2 - i * (stroke + gap)
          if (rad <= stroke / 2) return null
          const circ = 2 * Math.PI * rad
          const p = Math.max(0, r.value / (r.max || 1))
          const shown = Math.min(p, 1)
          return (
            <g key={i}>
              <circle cx={c} cy={c} r={rad} fill="none" stroke={r.from} strokeOpacity={0.18} strokeWidth={stroke} />
              <motion.circle cx={c} cy={c} r={rad} fill="none" stroke={`url(#${id}g${i})`} strokeWidth={stroke} strokeLinecap="round"
                strokeDasharray={circ} initial={{ strokeDashoffset: circ }} animate={{ strokeDashoffset: circ * (1 - shown) }}
                transition={{ type: 'spring', stiffness: 50, damping: 16, delay: 0.1 + i * 0.12 }} />
              {p > 1 && (
                <motion.circle cx={c} cy={c} r={rad} fill="none" stroke={r.to} strokeWidth={stroke} strokeLinecap="round"
                  strokeDasharray={`${circ * Math.min(p - 1, 0.98)} ${circ}`} initial={{ opacity: 0 }} animate={{ opacity: 0.9 }} transition={{ delay: 1 }}
                  style={{ filter: 'drop-shadow(0 0 3px rgba(0,0,0,.6))' }} />
              )}
            </g>
          )
        })}
      </svg>
      {children && <div className="absolute inset-0 grid place-items-center">{children}</div>}
    </div>
  )
}
export function MiniRing({ value, max, color, size = 34, stroke = 5 }: { value: number; max: number; color: string; size?: number; stroke?: number }) {
  const r = size / 2 - stroke / 2
  const circ = 2 * Math.PI * r
  const p = Math.min(1, Math.max(0, value / (max || 1)))
  return (
    <svg width={size} height={size} className="-rotate-90 shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.2} strokeWidth={stroke} />
      <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circ} initial={{ strokeDashoffset: circ }} animate={{ strokeDashoffset: circ * (1 - p) }} transition={{ type: 'spring', stiffness: 60, damping: 18 }} />
    </svg>
  )
}
