// Upload and read private media. Bytes go to S3 (or the local adapter). Firestore only stores the key.
import { idToken } from './firebase'

/** Real content type from the first bytes, so S3 serves photos, videos and voice notes with the right
 *  Content-Type (iOS Safari will not play `application/octet-stream` in <video>/<audio>). */
export function sniff(b: Uint8Array): { type: string; ext: string } {
  const at = (i: number, ...xs: number[]) => xs.every((x, j) => b[i + j] === x)
  const ascii = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n))
  if (at(0, 0xff, 0xd8, 0xff)) return { type: 'image/jpeg', ext: 'jpg' }
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { type: 'image/png', ext: 'png' }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return { type: 'image/webp', ext: 'webp' }
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) {
    // WebM: video if a video track codec id appears in the header, otherwise a voice note.
    const head = ascii(0, Math.min(b.length, 4096))
    return /V_VP8|V_VP9|V_AV1|V_MPEG4/.test(head) ? { type: 'video/webm', ext: 'webm' } : { type: 'audio/webm', ext: 'weba' }
  }
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4)
    return /M4A|M4B/.test(brand) ? { type: 'audio/mp4', ext: 'm4a' } : { type: 'video/mp4', ext: 'mp4' }
  }
  if (ascii(0, 4) === 'OggS') return { type: 'audio/ogg', ext: 'ogg' }
  if (at(0, 0xff, 0xf1) || at(0, 0xff, 0xf9)) return { type: 'audio/aac', ext: 'aac' }
  return { type: 'application/octet-stream', ext: 'bin' }
}

type Signed = { url: string; expires: string }
const cache = new Map<string, Signed>()

async function authHeaders() {
  return { authorization: `Bearer ${await idToken()}`, 'content-type': 'application/json' }
}

export async function uploadMedia(key: string, bytes: Uint8Array, contentType = 'application/octet-stream', onProgress?: (p: number) => void) {
  const res = await fetch('/api/media/upload-url', {
    method: 'POST', headers: await authHeaders(),
    body: JSON.stringify({ key, contentType, contentLength: bytes.length }),
  })
  const data = await res.json() as { url?: string; headers?: Record<string, string>; error?: string }
  if (!res.ok || !data.url) throw new Error(data.error || 'Could not start the upload')
  const put = await fetch(data.url, { method: 'PUT', headers: { 'content-type': contentType, ...(data.headers || {}) }, body: bytes as BufferSource })
  if (!put.ok) throw new Error('Upload failed, check your connection')
  onProgress?.(1)
  return key
}

export async function signedUrls(keys: string[]): Promise<Record<string, string>> {
  const now = Date.now()
  const need = keys.filter((k) => { const hit = cache.get(k); return !hit || Date.parse(hit.expires) < now + 60_000 })
  if (need.length) {
    const res = await fetch('/api/media/sign', { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ keys: need }) })
    const data = await res.json() as { urls?: Record<string, Signed>; error?: string }
    if (!res.ok || !data.urls) throw new Error(data.error || 'Could not open that photo')
    for (const [k, v] of Object.entries(data.urls)) cache.set(k, v)
  }
  const out: Record<string, string> = {}
  for (const k of keys) out[k] = cache.get(k)?.url || ''
  return out
}

export async function signedUrl(key: string) {
  const urls = await signedUrls([key])
  if (!urls[key]) throw new Error('Image unavailable')
  return urls[key]
}
