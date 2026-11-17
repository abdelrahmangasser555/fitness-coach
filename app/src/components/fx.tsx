// Samsung One UI-style 3D feature icons, cut out onto transparent backgrounds (192px + 96px WebP).
import { cn } from '@/lib/utils'

const files = import.meta.glob('../assets/fx/*.webp', { eager: true, import: 'default' }) as Record<string, string>
const pick = (n: string, s: number) => files[`../assets/fx/${n}-${s}.webp`]
const FILE = {
  today: 'today', food: 'food', workout: 'workout', progress: 'progress', photo: 'photo-checkin', bodyscan: 'bodyscan', budget: 'budget', pantry: 'pantry', app: 'app-icon',
  home: 'loc-home', office: 'loc-office', out: 'loc-out', bell: 'bell', mum: 'src-mum', outside: 'src-outside', groceries: 'src-groceries',
  flame: 'flame', freeze: 'freeze', medal: 'medal', verified: 'verified', hourglass: 'hourglass', gymcam: 'gymcam', flipbook: 'flipbook', calendar: 'calendar', crown: 'crown',
  vs: 'vs', lock: 'lock', link: 'link', rope: 'rope',
  train: 'train-start', inside: 'place-inside', atgym: 'place-gym',
  't-core': 't-core', 't-upper': 't-upper', 't-lower': 't-lower', 't-full': 't-full', 't-cardio': 't-cardio', 't-mobility': 't-mobility', 't-push': 't-push', 't-pull': 't-pull', 't-legs': 't-legs',
} as const
export type FxName = keyof typeof FILE

export function Fx({ name, size = 44, className, style }: { name: FxName; size?: number; className?: string; style?: React.CSSProperties }) {
  const src = pick(FILE[name], size > 48 ? 192 : 96)
  return (
    <img src={src} width={size} height={size} alt="" draggable={false}
      className={cn('shrink-0 select-none', size < 28 ? 'drop-shadow-[0_2px_3px_rgba(0,0,0,0.25)]' : 'drop-shadow-[0_5px_8px_rgba(0,0,0,0.28)]', className)} style={{ width: size, height: size, ...style }} />
  )
}
export const FX_NAMES = Object.keys(FILE) as FxName[]
