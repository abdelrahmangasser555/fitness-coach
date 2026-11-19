// Guided daily snap: Front, then Side, then Back, with a pose outline, a self-timer and a review.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Check, ImagePlus, Loader2, RotateCcw, SkipForward, SwitchCamera, Timer } from 'lucide-react'
import { Button, Sheet } from './ui'
import { Fx } from './fx'
import { feedback } from '@/lib/feedback'
import { saveImage } from '@/lib/hooks'
import { K, today, type BodyDay } from '@/lib/model'
import { store } from '@/lib/store'
import { toast } from '@/lib/app'

const POSES = [
  { id: 'front', label: 'Front', hint: 'Face the camera. Arms relaxed, same distance as yesterday.' },
  { id: 'side', label: 'Side', hint: 'Turn sideways. Stand tall, the same spot and light.' },
  { id: 'back', label: 'Back', hint: 'Turn around. Keep the phone where it was.' },
] as const

function Silhouette({ pose }: { pose: string }) {
  // front and back share the outline; side is a profile so people turn the right way
  return (
    <svg viewBox="0 0 120 280" className="pointer-events-none h-[62%] w-auto opacity-80" aria-hidden data-silhouette={pose}>
      <g fill="none" stroke="white" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={pose === 'back' ? '7 6' : undefined}>
        {pose === 'side' ? (
          <>
            <circle cx="62" cy="36" r="17" />
            <path d="M70 34 l6 5 -6 2" />
            <path d="M58 53 v8 c-8 4 -12 14 -12 28 v30 c0 8 4 14 8 18 v20 c-2 20 -2 40 0 60 v28 M66 61 c8 6 10 18 10 30 v26 c0 8 -4 14 -6 18 v20 c2 20 2 40 0 60 v26" />
            <path d="M60 70 c-2 18 -2 34 2 50" />
          </>
        ) : (
          <>
            <circle cx="60" cy="36" r="18" />
            <path d="M60 54 v62 M40 78 h40 M44 116 l-10 70 M76 116 l10 70 M34 186 v58 M86 186 v58" />
          </>
        )}
      </g>
    </svg>
  )
}

export function BodyPhotoSheet({ open, onClose, date = today() }: { open: boolean; onClose: () => void; date?: string }) {
  const [step, setStep] = useState(0)
  const [shots, setShots] = useState<(File | null)[]>([null, null, null])
  const [review, setReview] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [weight, setWeight] = useState('')
  const [cam, setCam] = useState(false)
  const [facing, setFacing] = useState<'user' | 'environment'>('user')
  const [fromReview, setFromReview] = useState(false)
  const auto = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tick = useRef<ReturnType<typeof setInterval> | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const pose = POSES[step]

  const stopCam = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setCam(false) }
  const clearTimers = () => { if (auto.current) clearTimeout(auto.current); if (tick.current) clearInterval(tick.current); auto.current = null; tick.current = null }
  useEffect(() => {
    clearTimers()
    if (!open) return
    setStep(0); setShots([null, null, null]); setReview(false); setFromReview(false); setCount(null); setWeight(''); setBusy(false)
  }, [open])
  useEffect(() => {
    if (!open) { stopCam(); clearTimers(); return }
    let live = true
    ;(async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false })
        if (!live) { s.getTracks().forEach((t) => t.stop()); return }
        stream.current = s; setCam(true)
        if (video.current) video.current.srcObject = s
      } catch { setCam(false) }
    })()
    return () => { live = false; stopCam() }
  }, [open, facing])
  // the <video> remounts on every step (a captured step shows its photo instead), so attach the stream on mount
  const attach = (el: HTMLVideoElement | null) => { video.current = el; if (el && stream.current && el.srcObject !== stream.current) el.srcObject = stream.current }

  const grab = () => {
    const v = video.current; if (!v || !v.videoWidth) { toast('Camera isn’t ready. Upload from your gallery instead'); return }
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight
    const g = c.getContext('2d')!
    if (facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1) }
    g.drawImage(v, 0, 0)
    c.toBlob((b) => {
      if (!b) return
      put(step, new File([b], `${pose.id}.jpg`, { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.9)
  }
  const startTimer = () => {
    if (!cam) { toast('Allow the camera, or upload this step from your gallery'); return }
    setCount(3); feedback('toggle')
    let n = 3
    const t = setInterval(() => {
      n -= 1
      if (n <= 0) { clearInterval(t); tick.current = null; setCount(null); grab() }
      else { setCount(n); feedback('toggle') }
    }, 1000)
    tick.current = t
  }
  // a photo lands in the slot for its pose, then the guide moves on by itself (Retake within a moment stops it)
  function put(i: number, f: File) {
    setShots((xs) => xs.map((x, j) => (j === i ? f : x)))
    feedback('success')
    if (auto.current) clearTimeout(auto.current)
    auto.current = setTimeout(() => {
      auto.current = null
      if (fromReview || i >= 2) { setFromReview(false); setReview(true) } else setStep(i + 1)
    }, 750)
  }
  const retake = () => { if (auto.current) clearTimeout(auto.current); auto.current = null; setShots((xs) => xs.map((x, i) => (i === step ? null : x))) }
  const next = () => { if (auto.current) clearTimeout(auto.current); auto.current = null; if (step < 2 && !fromReview) setStep(step + 1); else { setFromReview(false); setReview(true) } }
  // one object URL per photo, revoked only when that photo is gone (re-creating them all made <img>s hit revoked URLs)
  const urlCache = useRef(new Map<File, string>())
  const urls = useMemo(() => {
    const keep = new Set(shots.filter(Boolean) as File[])
    for (const [f, u] of urlCache.current) if (!keep.has(f)) { URL.revokeObjectURL(u); urlCache.current.delete(f) }
    return shots.map((f) => { if (!f) return null; let u = urlCache.current.get(f); if (!u) { u = URL.createObjectURL(f); urlCache.current.set(f, u) } return u })
  }, [shots])
  useEffect(() => { if (open) return; for (const u of urlCache.current.values()) URL.revokeObjectURL(u); urlCache.current.clear() }, [open])
  const save = async () => {
    if (!shots.some(Boolean)) { toast('Take at least one photo'); return }
    setBusy(true)
    try {
      const ids: string[] = []
      for (let i = 0; i < 3; i++) if (shots[i]) ids.push((await saveImage(shots[i]!, 'body', { date, pose: POSES[i].id })).id)
      await store.update<BodyDay>(K.body(date), (b) => ({ date, photos: [...(b?.photos || []), ...ids], weightKg: weight ? +weight : b?.weightKg, waistCm: b?.waistCm, note: b?.note, verified: undefined, rejected: undefined }))
      feedback('success'); toast('Snaps saved. Pending coach review'); onClose()
    } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <Sheet open={open} onClose={onClose} tall title={<span className="flex items-center gap-2"><Fx name="photo" size={28} />Daily snap</span>}>
      {!review ? (
        <div data-snap-guide data-snap-step={pose.id}>
          <div className="mb-2 flex items-center justify-between text-[13px] font-semibold">
            <span>{step + 1}/3 {pose.label}</span>
            <span className="text-muted-foreground">{pose.hint}</span>
          </div>
          <div className="mb-3 flex gap-1">{POSES.map((p, i) => <span key={p.id} className="h-1.5 flex-1 rounded-full" style={{ background: i < step || shots[i] ? 'var(--train)' : i === step ? 'var(--foreground)' : 'var(--secondary)' }} />)}</div>
          <div className="relative flex h-80 items-center justify-center overflow-hidden rounded-3xl bg-black">
            {shots[step] ? <img src={urls[step]!} alt="" className="h-full w-full object-cover" /> : (
              <>
                {cam ? <video ref={attach} autoPlay playsInline muted className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''}`} /> : <div className="px-6 text-center text-[13px] text-white/70">Camera is off. Upload this step from your gallery, or allow the camera and reopen the snap.</div>}
                {!shots[step] && <div className="absolute inset-0 grid place-items-center"><Silhouette pose={pose.id} /></div>}
              </>
            )}
            {count != null && <div className="num absolute text-[88px] font-black text-white drop-shadow" data-snap-count>{count}</div>}
            {cam && !shots[step] && <button type="button" aria-label="Switch camera" data-snap-flip onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white"><SwitchCamera size={18} /></button>}
            {shots[step] && <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-[var(--train)] px-2.5 py-1 text-[12px] font-bold text-black" data-snap-saved><Check size={13} />{pose.label} saved</span>}
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            <button data-snap-timer onClick={startTimer} disabled={!!shots[step] || count != null} className="flex h-12 flex-col items-center justify-center rounded-2xl bg-secondary text-[11px] font-semibold disabled:opacity-40"><Timer size={16} />3-2-1</button>
            <button data-snap-shutter onClick={grab} disabled={!cam || !!shots[step]} className="flex h-12 items-center justify-center rounded-2xl bg-[var(--train)] font-bold text-black disabled:opacity-40"><Camera size={18} /></button>
            <button data-snap-gallery onClick={() => file.current?.click()} className="flex h-12 flex-col items-center justify-center rounded-2xl bg-secondary text-[11px] font-semibold"><ImagePlus size={16} />Gallery</button>
            <button data-snap-skip onClick={next} className="flex h-12 flex-col items-center justify-center rounded-2xl bg-secondary text-[11px] font-semibold"><SkipForward size={16} />{shots[step] ? 'Next' : 'Skip'}</button>
          </div>
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) put(step, f); e.target.value = '' }} />
          {shots[step] && <div className="mt-3 flex gap-2"><Button variant="secondary" className="flex-1" data-snap-retake onClick={retake}><RotateCcw size={15} />Retake</Button><Button variant="train" className="flex-1" data-snap-next onClick={next}>{step === 2 || fromReview ? 'Review' : 'Keep, next'}</Button></div>}
        </div>
      ) : (
        <div data-snap-review>
          <p className="mb-3 text-[13px] text-muted-foreground">These are the angles that will be saved. Retake any of them, or save what you have.</p>
          <div className="grid grid-cols-3 gap-2">
            {POSES.map((p, i) => (
              <button key={p.id} onClick={() => { setStep(i); setFromReview(true); setReview(false) }} className="overflow-hidden rounded-2xl bg-secondary text-left">
                {urls[i] ? <img src={urls[i]!} alt="" className="aspect-[3/4] w-full object-cover" /> : <div className="grid aspect-[3/4] place-items-center text-[12px] text-muted-foreground">Skipped</div>}
                <div className="px-2 py-1.5 text-[12px] font-semibold">{p.label}</div>
              </button>
            ))}
          </div>
          <label className="mt-3 block text-[12px] text-muted-foreground">Weight (kg, optional)<input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))} placeholder="—" className="mt-1 h-11 w-full rounded-2xl bg-secondary px-3 text-[16px] text-foreground outline-none" /></label>
          <Button size="lg" variant="train" className="mb-2 mt-4 w-full" data-snap-save disabled={busy} onClick={save}>{busy ? <><Loader2 className="animate-spin" size={18} />Saving…</> : <><Check size={18} />Save check-in</>}</Button>
        </div>
      )}
    </Sheet>
  )
}
