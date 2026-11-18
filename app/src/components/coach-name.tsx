// Coach name entry, money-app style: the name is drawn big in the middle with a blinking caret; a hidden input takes the typing.
import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Sheet, Button } from './ui'
import { Mascot } from './mascot'
import { updateProfile, useProfile, toast } from '@/lib/app'
import { feedback } from '@/lib/feedback'
import { cn } from '@/lib/utils'

export const NAME_IDEAS = ['Kemo', 'Salma', 'Captain', 'Zizo', 'Nour', 'Hamada']
const MAX = 18

/** Big centred name with a caret; tap anywhere on it to type. */
export function NameDisplay({ value, onChange, autoFocus, placeholder = 'Name' }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; placeholder?: string }) {
  const ref = useRef<HTMLInputElement>(null); const [focus, setFocus] = useState(false)
  useEffect(() => { if (autoFocus) setTimeout(() => ref.current?.focus(), 350) }, [autoFocus])
  const size = value.length > 12 ? 34 : value.length > 8 ? 42 : 52
  return (
    <div className="relative w-full cursor-text select-none py-3" onClick={() => ref.current?.focus()} data-name-display>
      <div className="flex min-h-[64px] items-center justify-center">
        <span className={cn('font-extrabold tracking-tight transition-[font-size] duration-150', !value && 'text-muted-foreground/40')} style={{ fontSize: size, lineHeight: 1.05 }} dir="auto" data-name-value>
          <AnimatePresence initial={false}>{(value || placeholder).split('').map((ch, i) => (
            <motion.span key={`${i}-${ch}`} initial={value ? { y: 14, opacity: 0, scale: 0.8 } : false} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 30 }} className="inline-block whitespace-pre">{ch}</motion.span>))}
          </AnimatePresence>
        </span>
        <span className={cn('ml-1 inline-block w-[3px] rounded-full bg-[var(--move)]', focus ? 'animate-[caret_1.05s_infinite]' : 'opacity-0')} style={{ height: size * 0.9 }} data-caret />
      </div>
      <div className="mt-1 text-center text-[11.5px] text-muted-foreground"><span className="num">{value.length}</span>/{MAX}</div>
      <input ref={ref} value={value} onChange={(e) => onChange(e.target.value.replace(/\s{2,}/g, ' ').slice(0, MAX))} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        aria-label="Coach name" autoCapitalize="words" autoComplete="off" enterKeyHint="done" data-coach-name-input
        className="absolute inset-0 h-full w-full cursor-text opacity-0" style={{ caretColor: 'transparent' }} />
    </div>
  )
}

export function CoachNameSheet({ open, onClose, value, onSave }: { open: boolean; onClose: () => void; value?: string; onSave?: (n: string | undefined) => void }) {
  const p = useProfile(); const [v, setV] = useState('')
  useEffect(() => { if (open) setV(((value ?? p?.coachName) ?? '').replace(/^coach\s+/i, '')) }, [open])
  const save = async () => { const n = v.trim(); if (onSave) { onSave(n || undefined); feedback('toggle'); onClose(); return } await updateProfile((x) => ({ ...x, coachName: n || undefined })); feedback('success'); toast(n ? `Your coach is now ${n}` : 'Coach name cleared'); onClose() }
  return (
    <Sheet open={open} onClose={onClose} title="Name your coach">
      <div className="flex flex-col items-center pb-2" data-coach-name-sheet>
        <Mascot mood={v ? 'happy' : 'thinking'} size={110} bob />
        <NameDisplay value={v} onChange={setV} autoFocus={open} placeholder="Coach" />
        <div className="mt-1 flex flex-wrap justify-center gap-1.5">{NAME_IDEAS.map((n) => (
          <button key={n} onClick={() => { setV(n); feedback('toggle') }} className={cn('rounded-full px-3 py-1.5 text-[13px] font-semibold', v === n ? 'bg-foreground text-background' : 'bg-secondary text-muted-foreground')}>{n}</button>))}</div>
        <Button className="mt-5 w-full" variant="move" onClick={save} data-coach-name-save>Save</Button>
      </div>
    </Sheet>
  )
}
