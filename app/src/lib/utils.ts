import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)) }
/** "Coach Salma" stays as is; "Salma" becomes "Coach Salma". */
export const coachLabel = (n?: string | null) => (!n ? 'Coach' : /^coach\b/i.test(n.trim()) ? n.trim() : `Coach ${n.trim()}`)
