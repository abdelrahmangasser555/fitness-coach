// Haptics (navigator.vibrate; silently does nothing on iOS Safari) and small sound effects (ZzFX, MIT, ~1 KB, synthesised:
// no audio files). Both are device settings: localStorage fc.haptics / fc.sound ('0' = off). ZzFX is loaded lazily on the
// first sound so its AudioContext is created after a user gesture.
export type Fx = 'tap' | 'send' | 'receive' | 'kiss' | 'nudge' | 'success' | 'like' | 'dislike' | 'error' | 'toggle' | 'open'
const VIB: Partial<Record<Fx, number | number[]>> = { tap: 8, toggle: 12, open: 10, send: 14, receive: [10, 40, 10], kiss: [20, 60, 20, 60, 40], nudge: [40, 30, 40], success: [15, 50, 30], like: [12, 30, 12], dislike: [30], error: [60, 40, 60] }
// ZzFX parameter lists: volume, randomness, frequency, attack, sustain, release, shape, shapeCurve, slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime …
const SND: Partial<Record<Fx, (number | undefined)[]>> = {
  send: [0.45, 0, 740, 0.005, 0.02, 0.07, 0, 1.6, 9],
  receive: [0.5, 0, 620, 0.01, 0.04, 0.12, 0, 1.4, 0, 0, 240, 0.05],
  kiss: [0.55, 0, 480, 0.02, 0.05, 0.2, 0, 1.3, 0, 0, 320, 0.07, 0, 0, 0, 0, 0, 0.8],
  nudge: [0.4, 0, 230, 0, 0.03, 0.07, 1, 1, 0, 0, 0, 0, 0.06],
  success: [0.5, 0, 523, 0.02, 0.08, 0.22, 0, 1.6, 0, 0, 262, 0.07, 0.07],
  like: [0.45, 0, 880, 0.005, 0.03, 0.1, 0, 2, 0, 0, 440, 0.03],
  dislike: [0.4, 0, 300, 0.01, 0.04, 0.12, 0, 1, -3],
  error: [0.4, 0, 170, 0.01, 0.05, 0.15, 1, 1, -2],
  toggle: [0.3, 0, 1100, 0, 0.01, 0.03, 0, 2],
}
export const getPref = (k: 'haptics' | 'sound') => localStorage.getItem(`fc.${k}`) !== '0'
export function setPref(k: 'haptics' | 'sound', on: boolean) { localStorage.setItem(`fc.${k}`, on ? '1' : '0'); if (on) feedback(k === 'sound' ? 'toggle' : 'toggle') }

let Z: typeof import('zzfx') | null = null; let loading: Promise<void> | null = null; const cache = new Map<Fx, number[]>()
const log: { fx: Fx; vib: boolean; snd: boolean; at: number }[] = []; (globalThis as unknown as { __fcFx: unknown }).__fcFx = log
export function haptic(fx: Fx) { const p = VIB[fx]; if (!p || !getPref('haptics') || !('vibrate' in navigator)) return false; try { return navigator.vibrate(p) } catch { return false } }
export function sound(fx: Fx) {
  const p = SND[fx]; if (!p || !getPref('sound')) return false
  const play = () => { if (!Z) return; try { if (Z.ZZFX.audioContext.state === 'suspended') void Z.ZZFX.audioContext.resume(); let s = cache.get(fx); if (!s) { s = Z.ZZFX.buildSamples(...p); cache.set(fx, s) } Z.ZZFX.playSamples([s]) } catch { /* no audio */ } }
  if (Z) play(); else { loading ||= import('zzfx').then((m) => { Z = m; m.ZZFX.volume = 0.22 }); void loading.then(play) }
  return true
}
/** One call for both: haptic pattern + sound, each honouring its own setting. */
export function feedback(fx: Fx) { const v = haptic(fx); const s = sound(fx); log.push({ fx, vib: !!v, snd: s, at: Date.now() }); if (log.length > 50) log.shift() }

let bound = false
/** Light tap haptic on every button press (no sound: sounds are kept for meaningful moments). */
export function bindTapHaptics() {
  if (bound) return; bound = true
  document.addEventListener('click', (e) => { const el = (e.target as HTMLElement | null)?.closest('button, a, [role=button]'); if (el && !el.hasAttribute('data-no-haptic')) haptic('tap') }, { capture: true, passive: true })
}
