import { useSyncExternalStore, useEffect, useState } from 'react'
import { store } from './store'
import { get as idbGet, set as idbSet } from 'idb-keyval'
import type { BlobMeta } from './model'
import { K, uid, today } from './model'

export function useStoreVersion() { return useSyncExternalStore(store.subscribe, store.getVersion) }
export function useKey<T>(k: string): T | undefined { useStoreVersion(); return store.get<T>(k) }

// ---------- images ----------
async function compress(file: Blob, max: number, q: number) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions).catch(async () => {
    const url = URL.createObjectURL(file)
    const img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url); return img as unknown as ImageBitmap
  })
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s)
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  ctx.drawImage(bmp, 0, 0, w, h)
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', q))
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h }
}

const mem = new Map<string, string>()
export async function saveImage(file: Blob, kind: BlobMeta['kind'], opts: { date?: string; pose?: string; max?: number } = {}, onProgress?: (p: number) => void): Promise<BlobMeta> {
  const full = await compress(file, opts.max ?? (kind === 'body' ? 1280 : 1080), 0.8)
  const th = await compress(file, 360, 0.72)
  const id = uid()
  await idbSet(`img:${id}:full`, full.bytes); await idbSet(`img:${id}:thumb`, th.bytes)
  const thumb = await store.putBytes(th.bytes)
  const chunks = await store.putBytes(full.bytes, onProgress)
  const meta: BlobMeta = { id, kind, mime: 'image/jpeg', w: full.w, h: full.h, bytes: full.bytes.length, chunks, thumb, date: opts.date ?? today(), pose: opts.pose, drive: { status: 'pending' }, createdAt: new Date().toISOString() }
  await store.put(K.blob(id), meta)
  return meta
}
export async function loadImage(id: string, variant: 'thumb' | 'full'): Promise<string | undefined> {
  const ck = `${id}:${variant}`
  if (mem.has(ck)) return mem.get(ck)
  let bytes = await idbGet<Uint8Array>(`img:${ck}`)
  if (!bytes) {
    const meta = store.get<BlobMeta>(K.blob(id)) ?? await store.loadKey<BlobMeta>(K.blob(id))
    if (!meta) return undefined
    const ids = variant === 'thumb' && meta.thumb?.length ? meta.thumb : meta.chunks
    bytes = await store.getBytes(ids)
    await idbSet(`img:${ck}`, bytes)
  }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/jpeg' }))
  mem.set(ck, url)
  return url
}
export function useImage(id: string | undefined, variant: 'thumb' | 'full' = 'thumb') {
  const v = useStoreVersion()
  const [url, setUrl] = useState<string | undefined>(id ? mem.get(`${id}:${variant}`) : undefined)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let live = true
    if (!id) { setUrl(undefined); return }
    loadImage(id, variant).then((u) => { if (live) setUrl(u) }).catch(() => live && setErr(true))
    return () => { live = false }
  }, [id, variant, v > 0 && !!id && !!store.get(K.blob(id))])
  return { url, err }
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [q])
  return m
}
