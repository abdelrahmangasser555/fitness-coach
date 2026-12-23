// Memories (#/memories?s=dm:<code> | fam): a shared, browsable timeline of dated moments with photos.
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronLeft, Plus, Trash2, X, Loader2, Camera, Images, Check } from 'lucide-react'
import { Sheet, Button, Input, Label } from '@/components/ui'
import { usePhotoInputs } from '@/components/photo-pick'
import { cn } from '@/lib/utils'
import { openViewer } from '@/lib/viewer'
import { attachSpaceMemories, detachSpaceMemories, spaceBlobUrl } from '@/lib/spaces'
import { PeerAvatar } from '@/components/peer-avatar'
import { Fx } from '@/components/fx'
import { useRoute, go, toast } from '@/lib/app'
import { today } from '@/lib/model'
import { prepImage } from '@/lib/media'
import { scan, useTogether, type Space } from '@/lib/together'
import { addMemory, deleteMemory, memSpace, uploadMedia, useFastSync, useMemories, usePeer, type Media } from '@/lib/peers'

export default function Memories() {
  const route = useRoute(); const scope = route.q.get('s') || 'fam'; const peer = usePeer(scope.startsWith('dm:') ? scope.slice(3) : null); const tv = useTogether()
  const mems = useMemories(scope); const [sp, setSp] = useState<Space>(); const [add, setAdd] = useState(false)
  useEffect(() => {
    let activeSp: Space | null = null
    let alive = true
    void memSpace(scope).then((s) => {
      if (!alive) return
      activeSp = s
      attachSpaceMemories(s)
      setSp(s)
      return scan()
    }).catch((e) => toast((e as Error).message))
    return () => { alive = false; if (activeSp) detachSpaceMemories(activeSp) }
  }, [scope])
  useFastSync()
  const title = scope === 'fam' ? `${tv.family?.name ?? 'Family'} memories` : `You & ${(peer?.name ?? '').split(' ')[0] || 'them'}`
  const md = today().slice(5)
  const onThisDay = mems.filter((m) => m.date.slice(5) === md && m.date !== today())
  const byMonth = mems.reduce<Record<string, typeof mems>>((a, m) => { (a[m.date.slice(0, 7)] ||= []).push(m); return a }, {})
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background" data-memories>
      <header className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-[max(10px,env(safe-area-inset-top))]">
        <button aria-label="Back" onClick={() => (history.length > 1 ? history.back() : go('today'))} className="glass grid h-11 w-11 place-items-center rounded-full ring-1 ring-border"><ChevronLeft size={22} /></button>
        <div className="glass flex min-w-0 items-center gap-2 rounded-full py-1 pl-1 pr-4 ring-1 ring-border">{peer ? <PeerAvatar s={peer.share} size={34} showTimer={false} /> : <span className="grid h-9 w-9 place-items-center"><Fx name="today" size={30} /></span>}<span className="truncate text-[15px] font-bold">{title}</span></div>
        <div className="flex-1" />
        <button aria-label="Add memory" data-add-memory onClick={() => setAdd(true)} className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-[var(--move)] to-[var(--move-2)] text-white"><Plus size={22} /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(24px,env(safe-area-inset-bottom))]">
        {onThisDay.length > 0 && <div className="mb-3 rounded-[24px] bg-gradient-to-br from-[var(--gold)]/25 to-transparent p-3 ring-1 ring-[var(--gold)]/30"><div className="text-[12px] font-bold uppercase tracking-wide text-[var(--gold)]">On this day</div>{onThisDay.map((m) => <div key={m.id} className="mt-1 text-[14px] font-semibold">{m.title} <span className="font-normal text-muted-foreground">· {new Date(m.date).getFullYear()}</span></div>)}</div>}
        {!mems.length && <div className="mt-20 flex flex-col items-center text-center"><Fx name="photo" size={88} /><div className="mt-3 text-[18px] font-bold">No memories yet</div><div className="mt-1 max-w-[280px] text-[13.5px] text-muted-foreground">Save a day: what happened, where, and a few photos. Everyone in this space can see and add to it.</div><Button className="mt-4" variant="move" onClick={() => setAdd(true)}><Plus size={18} />Add the first memory</Button></div>}
        {Object.entries(byMonth).map(([ym, list]) => (
          <div key={ym} className="mb-4">
            <div className="sticky top-0 z-10 -mx-4 bg-background/90 px-4 py-2 text-[13px] font-bold text-muted-foreground backdrop-blur">{new Date(ym + '-15').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div>
            <div className="relative space-y-3 border-l-2 border-dashed border-border pl-4">
              {list.map((m) => (
                <motion.div key={m.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative rounded-[22px] bg-card p-3 ring-1 ring-border" data-memory={m.title}>
                  <span className="absolute -left-[27px] top-4 grid h-5 w-5 place-items-center rounded-full bg-[var(--move)] ring-4 ring-background" />
                  <div className="flex items-start gap-2">
                    <div className="grid w-12 shrink-0 place-items-center rounded-2xl bg-secondary py-1.5 text-center"><div className="num text-[18px] font-extrabold leading-none">{m.date.slice(8)}</div><div className="text-[10px] uppercase text-muted-foreground">{new Date(m.date + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short' })}</div></div>
                    <div className="min-w-0 flex-1"><div className="text-[16px] font-bold leading-tight" dir="auto">{m.title}</div>{m.text && <div className="mt-0.5 whitespace-pre-wrap text-[13.5px] text-muted-foreground" dir="auto">{m.text}</div>}<div className="mt-1 text-[11px] text-muted-foreground">Added by {m.byName}</div></div>
                    {m.by === tv.code && <button aria-label="Delete memory" onClick={async () => { if (confirm('Delete this memory?')) await deleteMemory(scope, m.id) }} className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground"><Trash2 size={15} /></button>}
                  </div>
                  {m.photos.length > 0 && <MemoryPhotos sp={sp} photos={m.photos} name={m.byName} at={m.date} />}
                </motion.div>))}
            </div>
          </div>))}
      </div>
      <AddMemory open={add} onClose={() => setAdd(false)} scope={scope} />
    </div>
  )
}

/** WhatsApp-style photo grid: 1 big, 2 side by side, 3 = one tall + two, 4+ = 2×2 with "+N". Tap to swipe through all. */
function MemoryPhotos({ sp, photos, name, at }: { sp?: Space; photos: Media[]; name: string; at: string }) {
  const [urls, setUrls] = useState<Record<number, string>>({})
  useEffect(() => { if (!sp) return; let live = true
    photos.slice(0, 4).forEach((p, i) => { void spaceBlobUrl(sp, p.chunks, p.mime).then((u) => { if (live && u) setUrls((o) => ({ ...o, [i]: u })) }).catch(() => {}) })
    return () => { live = false } }, [sp?.id, photos.map((p) => p.chunks[0]).join()])
  const open = (i: number, el: HTMLElement) => openViewer(photos.map((p, j) => ({ full: urls[j], thumb: p.thumb, name, at, resolve: () => (sp ? spaceBlobUrl(sp, p.chunks, p.mime) : Promise.resolve(undefined)) })), i, el.getBoundingClientRect())
  const n = photos.length; const shown = photos.slice(0, 4)
  const grid = n === 1 ? 'grid-cols-1' : n === 2 ? 'grid-cols-2' : 'grid-cols-2 grid-rows-2'
  return (
    <div className={cn('mt-2.5 grid gap-1 overflow-hidden rounded-[18px]', grid, n >= 3 && 'aspect-square', n === 2 && 'aspect-[2/1]')} data-memory-photos={n}>
      {shown.map((p, i) => (
        <button key={i} type="button" data-memory-photo={i} onClick={(e) => open(i, e.currentTarget)} className={cn('relative min-h-0 overflow-hidden bg-secondary', n === 1 && 'max-h-[340px]', n === 3 && i === 0 && 'row-span-2')} style={n === 1 ? { aspectRatio: `${p.w || 4} / ${p.h || 3}` } : undefined}>
          <img src={urls[i] || p.thumb} alt="" className={cn('h-full w-full object-cover transition duration-300', !urls[i] && 'scale-105 blur-md')} />
          {i === 3 && n > 4 && <span className="absolute inset-0 grid place-items-center bg-black/55 text-[26px] font-extrabold text-white num" data-memory-more>+{n - 4}</span>}
        </button>))}
    </div>
  )
}

const MAX_PHOTOS = 10
interface Pick { id: string; file: File; url: string }
function AddMemory({ open, onClose, scope }: { open: boolean; onClose: () => void; scope: string }) {
  const [date, setDate] = useState(today()); const [title, setTitle] = useState(''); const [text, setText] = useState('')
  const [picks, setPicks] = useState<Pick[]>([]); const [prog, setProg] = useState<Record<string, number>>({}); const [busy, setBusy] = useState<string | null>(null)
  const add = (fs: File[]) => setPicks((o) => { const room = MAX_PHOTOS - o.length; if (fs.length > room) toast(`Up to ${MAX_PHOTOS} photos per memory`); return [...o, ...fs.slice(0, Math.max(0, room)).map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }))] })
  const remove = (id: string) => setPicks((o) => { const x = o.find((p) => p.id === id); if (x) URL.revokeObjectURL(x.url); return o.filter((p) => p.id !== id) })
  const { inputs, pick } = usePhotoInputs({ multiple: true, onFiles: add })
  const reset = () => { picks.forEach((p) => URL.revokeObjectURL(p.url)); setTitle(''); setText(''); setPicks([]); setProg({}); setDate(today()) }
  const save = async () => {
    if (!title.trim()) { toast('Give it a title'); return }
    setBusy('Saving…')
    try {
      const sp = await memSpace(scope); const photos: Media[] = []
      for (const [i, p] of picks.entries()) {
        setBusy(`Uploading ${i + 1} of ${picks.length}…`); setProg((o) => ({ ...o, [p.id]: 0.02 }))
        const im = await prepImage(p.file)
        photos.push(await uploadMedia(sp, { kind: 'image', ...im }, (f) => setProg((o) => ({ ...o, [p.id]: Math.max(0.02, f) }))))
        setProg((o) => ({ ...o, [p.id]: 1 }))
      }
      await addMemory(scope, { date, title: title.trim(), text: text.trim() || undefined, photos }); toast('Memory saved 💛'); reset(); onClose()
    } catch (e) { toast((e as Error).message) } finally { setBusy(null) }
  }
  const total = useMemo(() => picks.length ? picks.reduce((a, p) => a + (prog[p.id] ?? 0), 0) / picks.length : 0, [picks, prog])
  const full = picks.length >= MAX_PHOTOS
  return (
    <Sheet open={open} onClose={() => { if (!busy) onClose() }} tall title={<span className="flex items-center gap-2"><Fx name="photo" size={26} />New memory</span>}>
      <div data-memory-form>
        {inputs}
        <Label>Date</Label><Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} data-mem-date />
        <Label>What happened?</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. First 10 km walk together" maxLength={80} data-mem-title dir="auto" />
        <Label hint="optional">The story</Label><textarea value={text} onChange={(e) => setText(e.target.value)} dir="auto" maxLength={1200} className="min-h-24 w-full rounded-2xl bg-secondary px-4 py-3 text-[15px] outline-none" placeholder="Where you were, how it felt…" data-mem-text />
        <Label hint={`${picks.length}/${MAX_PHOTOS}`}>Photos</Label>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={full || !!busy} onClick={() => pick('camera')} data-mem-camera className="flex items-center justify-center gap-2 rounded-2xl bg-secondary py-3.5 text-[14.5px] font-bold ring-1 ring-border transition active:scale-[0.98] disabled:opacity-40"><Camera size={19} className="text-[var(--move)]" />Take photo</button>
          <button type="button" disabled={full || !!busy} onClick={() => pick('gallery')} data-mem-gallery className="flex items-center justify-center gap-2 rounded-2xl bg-secondary py-3.5 text-[14.5px] font-bold ring-1 ring-border transition active:scale-[0.98] disabled:opacity-40"><Images size={19} className="text-[var(--move)]" />Gallery</button>
        </div>
        {picks.length > 0 && <div className="mt-2.5 grid grid-cols-4 gap-1.5" data-mem-previews>
          {picks.map((p) => { const pr = prog[p.id]; return (
            <div key={p.id} className="relative aspect-square overflow-hidden rounded-2xl bg-secondary" data-mem-preview>
              <img src={p.url} className="h-full w-full object-cover" alt="" />
              {pr !== undefined && pr < 1 && <div className="absolute inset-0 grid place-items-center bg-black/45"><ProgressRing v={pr} /></div>}
              {pr === 1 && <span className="absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-[var(--fuel)] text-black"><Check size={12} strokeWidth={3} /></span>}
              {!busy && <button type="button" aria-label="Remove photo" data-mem-remove onClick={() => remove(p.id)} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/65 text-white backdrop-blur"><X size={13} /></button>}
            </div>) })}
        </div>}
        {busy && picks.length > 0 && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary" data-mem-progress><div className="h-full rounded-full bg-gradient-to-r from-[var(--move)] to-[var(--move-2)] transition-[width]" style={{ width: `${Math.round(total * 100)}%` }} /></div>}
        <Button className="mt-5 w-full" size="lg" variant="move" disabled={!!busy} onClick={save} data-mem-save>{busy ? <><Loader2 className="animate-spin" size={18} />{busy}</> : picks.length ? `Save memory · ${picks.length} photo${picks.length > 1 ? 's' : ''}` : 'Save memory'}</Button>
      </div>
    </Sheet>
  )
}

function ProgressRing({ v }: { v: number }) {
  const r = 13, c = 2 * Math.PI * r
  return <svg width="34" height="34" viewBox="0 0 34 34" className="-rotate-90"><circle cx="17" cy="17" r={r} fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="3.5" /><circle cx="17" cy="17" r={r} fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} style={{ transition: 'stroke-dashoffset .2s' }} /></svg>
}
