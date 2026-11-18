// Profile picture: photo or a still frame from a short video, stored as an encrypted blob (kind "profile").
import { useRef, useState } from 'react'
import { Camera, Loader2, Video, ImagePlus } from 'lucide-react'
import { Thumb } from './sheets'
import { charSrc } from './char'
import { saveImage } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { toast } from '@/lib/app'
import { openViewer } from '@/lib/viewer'

export function Avatar({ id, sex, size = 44, className, ring }: { id?: string; sex?: 'male' | 'female'; size?: number; className?: string; ring?: string }) {
  return (
    <div className={cn('relative shrink-0 overflow-hidden rounded-full bg-secondary', className)} style={{ width: size, height: size, boxShadow: ring ? `0 0 0 2.5px ${ring}` : undefined }}>
      {id ? <Thumb id={id} className="h-full w-full" /> : <img src={charSrc('wave', sex)} className="h-[150%] w-full object-cover object-top" alt="" />}
    </div>
  )
}

async function videoFrame(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = url
    await new Promise<void>((r, j) => { v.onloadeddata = () => r(); v.onerror = () => j(new Error('Could not read that video')) })
    v.currentTime = Math.min(1, (v.duration || 2) / 2)
    await new Promise<void>((r) => { v.onseeked = () => r() })
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    return await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9))
  } finally { URL.revokeObjectURL(url) }
}

export function AvatarPicker({ value, sex, onChange }: { value?: string; sex?: 'male' | 'female'; onChange: (id: string) => void }) {
  const cam = useRef<HTMLInputElement>(null); const lib = useRef<HTMLInputElement>(null); const vid = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const handle = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    try {
      const blob = f.type.startsWith('video/') ? await videoFrame(f) : f
      const m = await saveImage(blob, 'profile', { max: 640 })
      onChange(m.id)
    } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="flex items-center gap-4">
      <button type="button" className="relative" aria-label="View profile photo" onClick={(e) => { if (!value) return; openViewer([{ id: value, name: 'You', at: 'Profile' }], 0, e.currentTarget.getBoundingClientRect()) }}><Avatar id={value} sex={sex} size={76} ring="var(--move)" />{busy && <div className="absolute inset-0 grid place-items-center rounded-full bg-black/50"><Loader2 className="animate-spin text-white" /></div>}</button>
      <div className="flex flex-wrap gap-2">
        <input ref={cam} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => handle(e.target.files?.[0])} />
        <input ref={lib} type="file" accept="image/*" className="hidden" onChange={(e) => handle(e.target.files?.[0])} />
        <input ref={vid} type="file" accept="video/*" capture="user" className="hidden" onChange={(e) => handle(e.target.files?.[0])} />
        <button onClick={() => cam.current?.click()} className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-2 text-[13px] font-semibold"><Camera size={15} /> Selfie</button>
        <button onClick={() => vid.current?.click()} className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-2 text-[13px] font-semibold"><Video size={15} /> Video</button>
        <button onClick={() => lib.current?.click()} className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-2 text-[13px] font-semibold"><ImagePlus size={15} /> Upload</button>
      </div>
    </div>
  )
}
