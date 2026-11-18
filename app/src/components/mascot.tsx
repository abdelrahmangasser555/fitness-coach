// The coach mascot: an original clay kettlebell buddy with seven moods (assets/coach/coach-<mood>.webp).
import { cn } from '@/lib/utils'
import type { Mood } from '@/lib/coachchat'
const art = import.meta.glob('../assets/coach/*.webp', { eager: true, import: 'default' }) as Record<string, string>
export function mascotSrc(mood: string = 'happy', small = false) { return art[`../assets/coach/coach-${mood}${small ? '-128' : ''}.webp`] ?? art['../assets/coach/coach-happy.webp'] }
export function Mascot({ mood = 'happy', size = 48, className, bob }: { mood?: Mood | string; size?: number; className?: string; bob?: boolean }) {
  return <img src={mascotSrc(mood, size <= 64)} alt="" draggable={false} data-mascot={mood} className={cn('shrink-0 select-none object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.25)]', bob && 'animate-[bob_2.6s_ease-in-out_infinite]', className)} style={{ width: size, height: size }} />
}
