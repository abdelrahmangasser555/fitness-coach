// Talk to coach (#/talk): chat with the coach in the user's own store. The coach answers from the box on its next check.
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { NotebookPen, Images, PenLine, Bell } from 'lucide-react'
import { openSheet } from '@/lib/sheets'
import { feedback } from '@/lib/feedback'
import { store } from '@/lib/store'
import { ChatShell, MessageList, Bubble, DayDivider, Lightbox, Composer, isRtl } from '@/components/chat'
import { Mascot } from '@/components/mascot'
import { nextCoachRun } from '@/components/coach-timer'
import { Thumb } from '@/components/sheets'
import { Sheet } from '@/components/ui'
import { useKey, loadImage } from '@/lib/hooks'
import { go, toast, useProfile } from '@/lib/app'
import { K } from '@/lib/model'
import { coachLabel } from '@/lib/utils'
import { MOODS, markCoachRead, sendToCoach, useCoachChat, coachMood, type CMsg } from '@/lib/coachchat'

export function useCoachEta() {
  const lr = useKey<{ at: string }>(K.lastRun); const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t) }, [])
  return Math.max(1, Math.ceil((nextCoachRun(lr?.at, now) - now) / 60_000))
}
const MOOD_LABEL: Record<string, string> = { happy: 'Happy', proud: 'Proud', thinking: 'Thinking', lazy: 'Lazy day', fedup: 'Fed up', mad: 'Mad', sad: 'Sad' }

export default function Talk() {
  const p = useProfile(); const { msgs, unread } = useCoachChat(); const eta = useCoachEta()
  const name = coachLabel(p?.coachName); const [busy, setBusy] = useState<string | null>(null); const [box, setBox] = useState<string | null>(null); const [media, setMedia] = useState(false); const [notesOpen, setNotesOpen] = useState(false)
  useEffect(() => { if (unread) void markCoachRead() }, [unread])
  const last = msgs[msgs.length - 1]; const waiting = last?.from === 'me'
  const run = async (l: string, f: () => Promise<unknown>) => { setBusy(l); try { await f(); feedback('send') } catch (e) { feedback('error'); toast((e as Error).message) } finally { setBusy(null) } }
  const notes = msgs.filter((m) => m.kind === 'note')
  const reactionOf = (id: string) => store.get<{ r: 'like' | 'dislike' } | null>(`creact:${id}`)?.r ?? null
  const back = () => (history.length > 1 ? history.back() : go('today'))
  const mine = msgs.filter((m) => m.image)
  return (
    <ChatShell onBack={back} onPillClick={() => openSheet({ kind: 'coachName' })} avatar={<span className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#5fe0c0] to-[#2bb59a]"><Mascot mood={coachMood()} size={34} className="mt-1 drop-shadow-none" /></span>} title={name}
      subtitle={<span data-coach-eta>{waiting ? `Replies within ${eta} min` : `Available within ${eta} min`}</span>}
      menu={[
        { icon: <NotebookPen size={22} />, label: 'Notes', sub: `${notes.length} note${notes.length === 1 ? '' : 's'}, by day`, onClick: () => setNotesOpen(true) },
        { icon: <Images size={22} />, label: 'Photos you sent', sub: `${mine.length} photos`, onClick: () => setMedia(true) },
        { icon: <PenLine size={22} />, label: 'Rename your coach', sub: name, onClick: () => openSheet({ kind: 'coachName' }) },
        { icon: <Bell size={22} />, label: 'Notifications', sub: 'Everything from your coach and people', onClick: () => go('notifications') },
      ]}
      menuExtra={<div className="mt-4 px-2"><div className="px-1 text-[12.5px] font-semibold text-muted-foreground">Meet {name}</div><div className="mt-2 grid grid-cols-4 gap-1.5">{MOODS.map((m) => <div key={m} className="flex flex-col items-center rounded-2xl bg-secondary/60 py-2"><Mascot mood={m} size={52} /><span className="mt-0.5 text-[10.5px] text-muted-foreground">{MOOD_LABEL[m]}</span></div>)}</div></div>}
      composer={<Composer busy={busy} placeholder={`Message ${name}`} allowVideo={false} allowVoice={false} onSend={(t) => run('', () => sendToCoach(t))} onFile={(f) => run('Sending photo…', () => sendToCoach('', f))} />}>
      <MessageList dep={msgs.length + (waiting ? 1 : 0)}>
        {!msgs.length && <div className="mt-10 flex flex-col items-center text-center"><Mascot mood="happy" size={150} bob /><div className="mt-2 text-[18px] font-bold">Hi, I’m {name}</div><div className="mt-1 max-w-[270px] text-[13.5px] text-muted-foreground">Ask me anything about food, training or your plan. Write in English, Arabic or Franco, I’ll answer the same way.</div></div>}
        {msgs.map((m, i) => { const prev = msgs[i - 1]; const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString(); const tail = !prev || prev.from !== m.from || newDay
          return <div key={m.id}>{newDay && <DayDivider at={m.at} />}
            {m.from === 'coach' ? (
              <div className={`flex items-end gap-1.5 ${tail ? 'mt-2' : 'mt-0.5'}`} data-coach-msg={m.kind}>
                <span className="w-9 shrink-0">{(msgs[i + 1]?.from !== 'coach') && <Mascot mood={m.mood || 'happy'} size={36} />}</span>
                <div className="min-w-0 flex-1"><Bubble mine={false} at={m.at}>{m.kind === 'note' && <div className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[var(--train)]" data-note-label><NotebookPen size={12} />Note</div>}{m.title && <div className="mb-0.5 text-[13px] font-bold" dir="auto">{m.title}</div>}<div dir={isRtl(m.text) ? 'rtl' : 'auto'} className="whitespace-pre-wrap break-words">{m.text}</div></Bubble></div>
              </div>
            ) : (
              <Bubble mine at={m.at} tail={tail} wide={!!m.image} reaction={reactionOf(m.id)}>
                {m.image && <button onClick={async () => setBox((await loadImage(m.image!, 'full')) ?? null)} className="block w-[230px] overflow-hidden rounded-[18px]"><Thumb id={m.image} className="h-auto max-h-80 w-full" /></button>}
                {m.text && <div dir={isRtl(m.text) ? 'rtl' : 'auto'} className={m.image ? 'px-2 pt-1' : 'whitespace-pre-wrap break-words'}>{m.text}</div>}
              </Bubble>)}
          </div> })}
        {waiting && <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} data-respond-notice className="my-3 flex items-center justify-center gap-2 text-[12.5px] text-muted-foreground"><Mascot mood="thinking" size={28} />{name} will respond within {eta} minute{eta === 1 ? '' : 's'}</motion.div>}
      </MessageList>
      <Lightbox url={box} onClose={() => setBox(null)} />
      <Sheet open={notesOpen} onClose={() => setNotesOpen(false)} tall title={<span className="flex items-center gap-2"><NotebookPen size={20} />Notes from {name}</span>}>
        <NotesByDay notes={notes} />
      </Sheet>
      <Sheet open={media} onClose={() => setMedia(false)} tall title="Photos you sent">
        <div className="grid grid-cols-3 gap-1.5 pb-4">{mine.map((m) => <button key={m.id} onClick={async () => setBox((await loadImage(m.image!, 'full')) ?? null)} className="aspect-square overflow-hidden rounded-xl"><Thumb id={m.image} className="h-full w-full" /></button>)}</div>
      </Sheet>
    </ChatShell>
  )
}

/** Coach notes grouped by day (they also sit in the chat itself, in order). */
function NotesByDay({ notes }: { notes: CMsg[] }) {
  if (!notes.length) return <div className="flex flex-col items-center py-8 text-center text-muted-foreground"><Mascot mood="thinking" size={110} /><div className="mt-2 font-semibold text-foreground">No notes yet</div><div className="mt-1 max-w-[260px] text-[13px]">Plans, tips and wins from your coach appear here and in the chat.</div></div>
  const days: [string, CMsg[]][] = []
  for (const n of [...notes].reverse()) { const d = n.at.slice(0, 10); const last = days[days.length - 1]; if (last && last[0] === d) last[1].push(n); else days.push([d, [n]]) }
  return (
    <div className="space-y-5 pb-6" data-notes-sheet>
      {days.map(([d, list]) => { const dt = new Date(d + 'T12:00:00'); return (
        <section key={d} data-notes-day={d} className="flex gap-3">
          <div className="flex w-12 shrink-0 flex-col items-center rounded-2xl bg-secondary py-2"><span className="text-[11px] font-semibold uppercase text-muted-foreground">{dt.toLocaleDateString('en-GB', { weekday: 'short' })}</span><span className="num text-[22px] font-extrabold leading-none">{dt.getDate()}</span><span className="text-[10.5px] text-muted-foreground">{dt.toLocaleDateString('en-GB', { month: 'short' })}</span></div>
          <div className="min-w-0 flex-1 space-y-2">{list.map((n) => (
            <div key={n.id} className="rounded-2xl bg-card p-3 ring-1 ring-border" data-note-item>
              <div className="flex items-center gap-2"><Mascot mood={n.mood || 'happy'} size={26} className="drop-shadow-none" />{n.title && <span className="min-w-0 flex-1 truncate text-[14px] font-bold" dir="auto">{n.title}</span>}<span className="text-[11px] text-muted-foreground">{new Date(n.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span></div>
              <div className="mt-1 whitespace-pre-line text-[13.5px] text-muted-foreground" dir="auto">{n.text}</div>
            </div>))}
          </div>
        </section>) })}
    </div>
  )
}
