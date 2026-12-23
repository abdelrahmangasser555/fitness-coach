// Snap review: a flipbook / timelapse of every daily body snap, with play/pause, speed, scrub and a date overlay.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { Button, Card, Segmented } from '@/components/ui'
import { Fx } from '@/components/fx'
import { Char } from '@/components/char'
import { VBadge } from '@/components/badges'
import { loadImage, useStoreVersion } from '@/lib/hooks'
import { go } from '@/lib/app'
import { store } from '@/lib/store'
import { K, fmtDate, type BlobMeta, type BodyDay } from '@/lib/model'
import { reviewV } from '@/lib/logic'
import { openViewer } from '@/lib/viewer'

export default function SnapReview() {
  const v = useStoreVersion()
  const frames = useMemo(() => store.keysWithPrefix('body:').map((k) => store.get<BodyDay>(k)!).filter((b) => b?.photos?.length).sort((a, b) => a.date.localeCompare(b.date)).map((b) => {
    const metas = b.photos.map((id) => store.get<BlobMeta>(K.blob(id))).filter(Boolean) as BlobMeta[]
    const front = metas.find((m) => (m.pose ?? 'front') === 'front') ?? metas[0]
    return { date: b.date, id: front?.id ?? b.photos[0], weight: b.weightKg, state: reviewV(b) }
  }), [v])
  useEffect(() => { void store.loadAllSnaps() }, [])
  const [i, setI] = useState(0); const [playing, setPlaying] = useState(false); const [fps, setFps] = useState('4')
  const [urls, setUrls] = useState<Record<string, string>>({}); const [loaded, setLoaded] = useState(0)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => {
    let live = true
    ;(async () => { for (const f of frames) { const u = await loadImage(f.id, 'full').catch(() => undefined); if (!live) return; if (u) setUrls((x) => ({ ...x, [f.id]: u })); setLoaded((n) => n + 1) } })()
    return () => { live = false }
  }, [frames])
  useEffect(() => {
    if (!playing || frames.length < 2) return
    timer.current = window.setInterval(() => setI((x) => (x + 1) % frames.length), 1000 / +fps)
    return () => clearInterval(timer.current)
  }, [playing, fps, frames.length])
  const f = frames[Math.min(i, frames.length - 1)]
  const first = frames[0]
  if (!frames.length) return (
    <div className="pt-2"><Back /><Card className="mt-3 flex flex-col items-center py-8 text-center"><Char name="scale" size={140} /><div className="mt-3 text-[17px] font-semibold">No snaps yet</div><p className="mt-1 max-w-xs text-[13px] text-muted-foreground">Take a daily snap and they’ll play here as a timelapse of your progress.</p></Card></div>
  )
  const dW = f.weight != null && first.weight != null ? Math.round((f.weight - first.weight) * 10) / 10 : null
  return (
    <div className="pt-2">
      <Back />
      <div className="relative mx-auto mt-3 aspect-[3/4] w-full max-w-md overflow-hidden rounded-[26px] bg-secondary ring-1 ring-border">
        <button type="button" className="h-full w-full" aria-label="Open snaps" onClick={(e) => openViewer(frames.map((x) => ({ id: x.id, name: 'You', at: x.date, full: urls[x.id] })), i, e.currentTarget.getBoundingClientRect())}>
          {urls[f.id] ? <img src={urls[f.id]} className="h-full w-full object-cover" draggable={false} /> : <div className="shimmer h-full w-full" />}
        </button>
        <div className="absolute inset-x-0 top-0 flex items-start justify-between bg-gradient-to-b from-black/60 to-transparent p-3 text-white">
          <div><div className="text-[20px] font-bold leading-tight">{fmtDate(f.date, { day: 'numeric', month: 'short', year: 'numeric' })}</div><div className="text-[12px] opacity-80">Day {i + 1} of {frames.length}</div></div>
          <VBadge state={f.state} compact className="bg-black/40" />
        </div>
        {(f.weight != null) && <div className="absolute bottom-3 left-3 rounded-full bg-black/55 px-3 py-1 text-[13px] font-semibold text-white">{f.weight} kg{dW != null && dW !== 0 ? ` · ${dW > 0 ? '+' : ''}${dW}` : ''}</div>}
        {loaded < frames.length && <div className="absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1 text-[11.5px] text-white">Loading {loaded}/{frames.length}</div>}
      </div>
      <Card className="mt-3">
        <input type="range" min={0} max={frames.length - 1} value={i} onChange={(e) => { setPlaying(false); setI(+e.target.value) }} className="w-full accent-[var(--move)]" aria-label="Scrub" />
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{fmtDate(first.date)}</span><span>{fmtDate(frames[frames.length - 1].date)}</span></div>
        <div className="mt-3 flex items-center justify-center gap-3">
          <button onClick={() => { setPlaying(false); setI((x) => Math.max(0, x - 1)) }} className="grid h-11 w-11 place-items-center rounded-full bg-secondary"><SkipBack size={18} /></button>
          <Button size="lg" variant="move" className="w-28" onClick={() => setPlaying((x) => !x)} disabled={frames.length < 2}>{playing ? <><Pause size={18} /> Pause</> : <><Play size={18} /> Play</>}</Button>
          <button onClick={() => { setPlaying(false); setI((x) => Math.min(frames.length - 1, x + 1)) }} className="grid h-11 w-11 place-items-center rounded-full bg-secondary"><SkipForward size={18} /></button>
        </div>
        <div className="mt-3"><Segmented value={fps} onChange={setFps} options={[{ value: '2', label: 'Slow' }, { value: '4', label: 'Normal' }, { value: '8', label: 'Fast' }, { value: '14', label: 'Turbo' }]} /></div>
      </Card>
    </div>
  )
}
function Back() {
  return <div className="flex items-center gap-2"><button onClick={() => history.length > 1 ? history.back() : go('progress')} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><ArrowLeft size={18} /></button><Fx name="flipbook" size={34} /><h1 className="text-[24px] font-bold tracking-tight">Snap review</h1></div>
}
