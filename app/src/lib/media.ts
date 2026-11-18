// Media helpers for chat and memories: image compression, video re-encoding (canvas + MediaRecorder), voice notes.
// Everything stays small on purpose: here.now records are 10.8 KB chunks, so a 1 MB file is ~95 records.

export const LIMITS = { imagePx: 1280, videoSec: 60, videoBytes: 3_000_000, voiceSec: 120 }

async function bitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions) } catch {
    const url = URL.createObjectURL(file); const img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url); return img
  }
}
function draw(src: CanvasImageSource, w0: number, h0: number, max: number) {
  const s = Math.min(1, max / Math.max(w0, h0)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w0 * s)); c.height = Math.max(1, Math.round(h0 * s))
  const ctx = c.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(src, 0, 0, c.width, c.height); return c
}
const toBlob = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', q))

/** JPEG at most `max` px plus a ~48 px data-URL placeholder that rides inside the message record. */
export async function prepImage(file: Blob, max = LIMITS.imagePx) {
  const bmp = await bitmap(file); const w0 = (bmp as ImageBitmap).width, h0 = (bmp as ImageBitmap).height
  const c = draw(bmp, w0, h0, max); const blob = await toBlob(c, 0.8)
  const t = draw(bmp, w0, h0, 48)
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height, mime: 'image/jpeg', thumb: t.toDataURL('image/jpeg', 0.6) }
}

function pickMime(kind: 'video' | 'audio') {
  const opts = kind === 'video' ? ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg']
  return opts.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? ''
}

/** Video: poster frame + size check; files over 3 MB are re-encoded to ≤480 px at ~600 kbps (takes as long as the clip). */
export async function prepVideo(file: File, onProgress?: (p: number) => void) {
  const url = URL.createObjectURL(file)
  try {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url
    await new Promise<void>((r, j) => { v.onloadeddata = () => r(); v.onerror = () => j(new Error('Could not read that video')) })
    const dur = v.duration || 0
    if (dur > LIMITS.videoSec + 0.5) throw new Error(`Videos can be up to ${LIMITS.videoSec} seconds`)
    v.currentTime = Math.min(0.5, dur / 2); await new Promise<void>((r) => { v.onseeked = () => r() })
    const poster = draw(v, v.videoWidth, v.videoHeight, 160).toDataURL('image/jpeg', 0.6)
    let bytes = new Uint8Array(await file.arrayBuffer()); let mime = file.type || 'video/mp4'
    if (bytes.length > LIMITS.videoBytes) {
      const m = pickMime('video'); if (!m || !('captureStream' in HTMLCanvasElement.prototype)) throw new Error('That video is too large (max 3 MB) and this browser can’t shrink it')
      const c = draw(v, v.videoWidth, v.videoHeight, 480); const ctx = c.getContext('2d')!
      const stream = (c as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(24)
      try { const ac = new AudioContext(); const src = ac.createMediaElementSource(v); const dst = ac.createMediaStreamDestination(); src.connect(dst); dst.stream.getAudioTracks().forEach((t) => stream.addTrack(t)) } catch { /* no audio */ }
      const rec = new MediaRecorder(stream, { mimeType: m, videoBitsPerSecond: 600_000, audioBitsPerSecond: 64_000 }); const parts: Blob[] = []
      rec.ondataavailable = (e) => e.data.size && parts.push(e.data)
      const done = new Promise<void>((r) => { rec.onstop = () => r() })
      v.muted = false; v.volume = 0.0001; v.currentTime = 0; await new Promise<void>((r) => { v.onseeked = () => r() })
      rec.start(500); await v.play()
      await new Promise<void>((r) => { const step = () => { if (v.ended || v.paused) { r(); return } ctx.drawImage(v, 0, 0, c.width, c.height); onProgress?.(v.currentTime / Math.max(1, dur)); requestAnimationFrame(step) }; step() })
      rec.stop(); await done
      const out = new Blob(parts, { type: m.split(';')[0] }); bytes = new Uint8Array(await out.arrayBuffer()); mime = out.type
      if (bytes.length > LIMITS.videoBytes * 1.4) throw new Error('That video is still too large after shrinking. Try a shorter clip.')
    }
    return { bytes, mime, w: v.videoWidth, h: v.videoHeight, dur: Math.round(dur), thumb: poster }
  } finally { URL.revokeObjectURL(url) }
}

/** Voice note recorder (Opus/webm on Android & desktop, AAC/mp4 on iPhone). */
export class VoiceRecorder {
  rec: MediaRecorder | null = null; parts: Blob[] = []; started = 0; stream: MediaStream | null = null
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    const m = pickMime('audio'); this.rec = new MediaRecorder(this.stream, m ? { mimeType: m, audioBitsPerSecond: 32_000 } : undefined)
    this.parts = []; this.rec.ondataavailable = (e) => e.data.size && this.parts.push(e.data); this.rec.start(250); this.started = Date.now()
  }
  async stop(): Promise<{ bytes: Uint8Array; mime: string; dur: number } | null> {
    const r = this.rec; if (!r) return null
    const done = new Promise<void>((ok) => { r.onstop = () => ok() }); r.stop(); await done
    this.stream?.getTracks().forEach((t) => t.stop()); this.rec = null
    const dur = Math.round((Date.now() - this.started) / 1000); const blob = new Blob(this.parts, { type: (r.mimeType || 'audio/webm').split(';')[0] })
    if (dur < 1 || !blob.size) return null
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type, dur }
  }
  cancel() { try { this.rec?.stop() } catch { /* ignore */ } this.stream?.getTracks().forEach((t) => t.stop()); this.rec = null }
}
export const fmtDur = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
