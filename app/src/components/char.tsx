// Clay-style 3D characters (background removed) with a soft floating shadow and gentle idle motion.
// Every "me" character has a male and a female version; the profile's sex picks one (override with `sex`).
import { motion, useReducedMotion } from 'framer-motion'
import wave from '@/assets/chars/wave.webp'
import lift from '@/assets/chars/lift.webp'
import office from '@/assets/chars/office-pushup.webp'
import food from '@/assets/chars/food-photo.webp'
import scale from '@/assets/chars/progress-scale.webp'
import celebrate from '@/assets/chars/celebrate.webp'
import home from '@/assets/chars/home-sofa.webp'
import desk from '@/assets/chars/desk.webp'
import out from '@/assets/chars/out-walk.webp'
import fwave from '@/assets/chars/f-wave.webp'
import flift from '@/assets/chars/f-lift.webp'
import foffice from '@/assets/chars/f-office-pushup.webp'
import ffood from '@/assets/chars/f-food-photo.webp'
import fscale from '@/assets/chars/f-progress-scale.webp'
import fcelebrate from '@/assets/chars/f-celebrate.webp'
import fhome from '@/assets/chars/f-home-sofa.webp'
import fdesk from '@/assets/chars/f-desk.webp'
import fout from '@/assets/chars/f-out-walk.webp'
import couple from '@/assets/chars/couple.webp'
import family from '@/assets/chars/family.webp'
import { cn } from '@/lib/utils'
import { useKey } from '@/lib/hooks'
import type { Profile } from '@/lib/model'

const M = { wave, lift, office, food, scale, celebrate, home, desk, out, couple, family }
const F: typeof M = { wave: fwave, lift: flift, office: foffice, food: ffood, scale: fscale, celebrate: fcelebrate, home: fhome, desk: fdesk, out: fout, couple, family }
export type CharName = keyof typeof M
export function charSrc(name: CharName, sex?: 'male' | 'female') { return (sex === 'female' ? F : M)[name] }

export function Char({ name, size = 160, className, still, sex }: { name: CharName; size?: number; className?: string; still?: boolean; sex?: 'male' | 'female' }) {
  const reduce = useReducedMotion()
  const prof = useKey<Profile>('profile')
  const anim = !still && !reduce
  const src = charSrc(name, sex ?? prof?.sex)
  return (
    <div className={cn('relative flex shrink-0 flex-col items-center', className)} style={{ width: size }}>
      <motion.img key={src} src={src} alt="" draggable={false} className="relative z-10 w-full select-none object-contain" style={{ height: size }}
        initial={{ opacity: 0.4, scale: 0.94 }}
        animate={anim ? { opacity: 1, scale: 1, y: [0, -6, 0], rotate: name === 'wave' ? [0, -1.5, 0] : 0 } : { opacity: 1, scale: 1 }}
        transition={{ opacity: { duration: 0.2 }, scale: { duration: 0.2 }, y: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }, rotate: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' } }} />
      <motion.div className="-mt-3 h-3 rounded-[50%] bg-black/45 blur-[6px] dark:bg-black/70"
        style={{ width: size * 0.55 }}
        animate={anim ? { scaleX: [1, 0.86, 1], opacity: [0.55, 0.35, 0.55] } : undefined}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }} />
    </div>
  )
}
