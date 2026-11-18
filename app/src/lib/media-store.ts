// Upload and read private media. Bytes go to S3 (or the local adapter). Firestore only stores the key.
import { idToken } from './firebase'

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
