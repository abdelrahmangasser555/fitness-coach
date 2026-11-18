declare module 'zzfx' {
  export const ZZFX: { volume: number; audioContext: AudioContext; buildSamples: (...p: (number | undefined)[]) => number[]; playSamples: (ch: number[][], vol?: number) => unknown }
  export function zzfx(...p: (number | undefined)[]): unknown
}
