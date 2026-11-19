// Memories (#/memories?s=dm:<code> | fam): a shared, browsable timeline of dated moments with photos.
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronLeft, Plus, ImagePlus, Trash2, X, Loader2 } from 'lucide-react'
import { Sheet, Button, Input, Label } from '@/components/ui'
import { MediaView } from '@/components/chat'
import { openViewer } from '@/lib/viewer'
import { spaceBlobUrl } from '@/lib/spaces'
import { PeerAvatar } from '@/components/peer-avatar'
import { Fx } from '@/components/fx'
import { useRoute, go, toast } from '@/lib/app'
import { today } from '@/lib/model'
import { prepImage } from '@/lib/media'
import { scan, useTogether, type Space } from '@/lib/together'
import { addMemory, deleteMemory, memSpace, uploadMedia, useFastSync, useMemories, usePeer } from '@/lib/peers'

export default function Memories() {
  const route = useRoute(); const scope = route.q.get('s') || 'fam'; const peer = usePeer(scope.startsWith('dm:') ? scope.slice(3) : null); const tv = useTogether()
  const mems = useMemories(scope); const [sp, setSp] = useState<Space>(); const [add, setAdd] = useState(false)
  useEffect(() => { void memSpace(scope).then((s) => { setSp(s); return scan() }).catch((e) => toast((e as Error).message)) }, [scope])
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
                  {m.photos.length > 0 && <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1">{m.photos.map((ph, i) => <div key={i} className="h-40 shrink-0 overflow-hidden rounded-2xl [&_button]:!h-40 [&_button]:!w-auto"><MediaView sp={sp} m={ph} onOpen={(url, media, origin) => openViewer(m.photos.map((p) => ({ full: p === media ? url : undefined, thumb: p.thumb, name: m.byName, at: m.date, resolve: () => sp ? spaceBlobUrl(sp, p.chunks, p.mime) : Promise.resolve(undefined) })), i, origin)} /></div>)}</div>}
                </motion.div>))}
            </div>
          </div>))}
      </div>
      <AddMemory open={add} onClose={() => setAdd(false)} scope={scope} />
    </div>
  )
}

function AddMemory({ open, onClose, scope }: { open: boolean; onClose: () => void; scope: string }) {
  const [date, setDate] = useState(today()); const [title, setTitle] = useState(''); const [text, setText] = useState(''); const [files, setFiles] = useState<File[]>([]); const [busy, setBusy] = useState<string | null>(null)
  const reset = () => { setTitle(''); setText(''); setFiles([]); setDate(today()) }
  const save = async () => {
    if (!title.trim()) { toast('Give it a title'); return }
    setBusy('Saving…')
    try {
      const sp = await memSpace(scope); const photos = []
      for (const [i, f] of files.entries()) { setBusy(`Uploading photo ${i + 1} of ${files.length}…`); const im = await prepImage(f); photos.push(await uploadMedia(sp, { kind: 'image', ...im })) }
      await addMemory(scope, { date, title: title.trim(), text: text.trim() || undefined, photos }); toast('Memory saved 💛'); reset(); onClose()
    } catch (e) { toast((e as Error).message) } finally { setBusy(null) }
  }
  return (
    <Sheet open={open} onClose={onClose} tall title={<span className="flex items-center gap-2"><Fx name="photo" size={26} />New memory</span>}>
      <div data-memory-form>
        <Label>Date</Label><Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} data-mem-date />
        <Label>What happened?</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. First 10 km walk together" maxLength={80} data-mem-title dir="auto" />
        <Label hint="optional">The story</Label><textarea value={text} onChange={(e) => setText(e.target.value)} dir="auto" maxLength={1200} className="min-h-24 w-full rounded-2xl bg-secondary px-4 py-3 text-[15px] outline-none" placeholder="Where you were, how it felt…" data-mem-text />
        <Label hint="up to 6">Photos</Label>
        <div className="flex flex-wrap gap-2">
          {files.map((f, i) => <div key={i} className="relative h-20 w-20 overflow-hidden rounded-2xl"><img src={URL.createObjectURL(f)} className="h-full w-full object-cover" alt="" /><button aria-label="Remove" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white"><X size={13} /></button></div>)}
          {files.length < 6 && <label className="grid h-20 w-20 cursor-pointer place-items-center rounded-2xl bg-secondary text-muted-foreground ring-1 ring-dashed ring-border"><ImagePlus /><input type="file" accept="image/*" multiple className="hidden" data-mem-photos onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 6)); e.target.value = '' }} /></label>}
        </div>
        <Button className="mt-5 w-full" size="lg" variant="move" disabled={!!busy} onClick={save} data-mem-save>{busy ? <><Loader2 className="animate-spin" size={18} />{busy}</> : 'Save memory'}</Button>
      </div>
    </Sheet>
  )
}
