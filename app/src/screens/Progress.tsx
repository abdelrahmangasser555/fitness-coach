import { useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowDown, ArrowUp, ChevronsLeftRight, Flame, Lock, Plus, Play } from 'lucide-react'
import { VBadge } from '@/components/badges'
import { reviewV } from '@/lib/logic'
import { Button, Card, Chip, Empty, SectionTitle, Segmented } from '@/components/ui'
import { Fx } from '@/components/fx'
import { Char } from '@/components/char'
import { Thumb } from '@/components/sheets'
import { TrendLine } from '@/components/charts'
import { useImage, useStoreVersion } from '@/lib/hooks'
import { go, useProfile, useToday } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { store } from '@/lib/store'
import { K, fmtDate, type BlobMeta, type BodyDay, type BodyScan } from '@/lib/model'
import { cn } from '@/lib/utils'
import { useGame } from '@/lib/use-game'
import { useTogether } from '@/lib/together'
import { openViewer } from '@/lib/viewer'
import { useGroups } from '@/lib/groups'
import { canonCode } from '@/lib/crypto'

type Metric = 'weightKg' | 'bodyFatPct' | 'muscleKg' | 'waistCm'
const METRICS: { key: Metric; label: string; unit: string; tone: 'violet' | 'move' | 'fuel' | 'train'; goodDown: boolean }[] = [
  { key: 'weightKg', label: 'Weight', unit: 'kg', tone: 'violet', goodDown: true },
  { key: 'bodyFatPct', label: 'Body fat', unit: '%', tone: 'move', goodDown: true },
  { key: 'muscleKg', label: 'Muscle', unit: 'kg', tone: 'fuel', goodDown: false },
  { key: 'waistCm', label: 'Waist', unit: 'cm', tone: 'train', goodDown: true },
]

export default function Progress() {
  useStoreVersion()
  const p = useProfile()
  const game = useGame()
  const tv = useTogether()
  const groups = useGroups()
  const t = useToday()
  const bodyKeys = store.keysWithPrefix('body:')
  const days = bodyKeys.map((k) => store.get<BodyDay>(k)!).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date))
  const scans = store.get<BodyScan[]>(K.scans) ?? []
  const photoDays = days.filter((d) => d.photos?.length)
  const [pose, setPose] = useState('front')
  const [metric, setMetric] = useState<Metric>('weightKg')

  const series = useMemo(() => {
    const out: Record<Metric, { date: string; value: number }[]> = { weightKg: [], bodyFatPct: [], muscleKg: [], waistCm: [] }
    const put = (m: Metric, date: string, v?: number) => { if (v == null) return; const ex = out[m].find((x) => x.date === date); if (ex) ex.value = v; else out[m].push({ date, value: v }) }
    if (p?.weightKg) put('weightKg', p.startDate, p.weightKg)
    for (const d of days) { put('weightKg', d.date, d.weightKg); put('waistCm', d.date, d.waistCm) }
    for (const s of scans) { put('weightKg', s.date, s.weightKg); put('bodyFatPct', s.date, s.bodyFatPct); put('muscleKg', s.date, s.muscleKg); put('waistCm', s.date, s.waistCm) }
    for (const m of Object.keys(out) as Metric[]) out[m].sort((a, b) => a.date.localeCompare(b.date))
    return out
  }, [days.length, scans.length, store.getVersion()])

  const photosFor = (d: BodyDay) => d.photos.filter((id) => { const m = store.get<BlobMeta>(K.blob(id)); return !m?.pose || m.pose === pose })
  const posed = photoDays.filter((d) => photosFor(d).length)
  const [a, setA] = useState<string | null>(null)
  const [b, setB] = useState<string | null>(null)
  const A = posed.find((d) => d.date === a) ?? posed[0]
  const B = posed.find((d) => d.date === b) ?? posed[posed.length - 1]
  const todayDone = days.find((d) => d.date === t)?.photos?.length
  if (!p) return <div className="mt-4 space-y-3" data-progress-skeleton>{[1, 2, 3].map((i) => <div key={i} className="shimmer h-24 rounded-[22px] bg-secondary" />)}</div>

  return (
    <div data-progress>
      <div className="mt-3 flex items-center justify-between">
        <h1 className="text-[30px] font-bold tracking-tight">Progress</h1>
        <Button size="sm" variant="secondary" onClick={() => openSheet({ kind: 'scan' })}><Plus size={15} /> Scan</Button>
      </div>
      <p className="text-[13px] text-muted-foreground">Since {fmtDate(p.startDate, { day: 'numeric', month: 'long' })} · {p.goal}</p>
      <LevelCard game={game} />
      <StreakCalendar game={game} />
      <WeightGoal game={game} />
      <Quests game={game} />
      <Badges game={game} />
      <PeopleBoards me={game.week.score} myCode={tv.code} partner={tv.couple?.status === 'active' ? tv.couple?.partner : undefined} family={tv.family} groups={groups} />

      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        {METRICS.map((m) => { const s = series[m.key]; const first = s[0]; const last = s[s.length - 1]; const delta = first && last && s.length > 1 ? last.value - first.value : null; const good = delta != null && (m.goodDown ? delta < 0 : delta > 0); return (
          <Card key={m.key} onClick={() => setMetric(m.key)} className={cn('p-3', metric === m.key && 'ring-2 ring-[var(--violet)]/60')}>
            <div className="text-[11.5px] text-muted-foreground">{m.label}</div>
            <div className="num text-[22px] font-bold leading-tight">{last ? last.value : '—'}<span className="text-[12px] font-medium text-muted-foreground">{last ? m.unit : ''}</span></div>
            {delta != null && delta !== 0 ? <div className={cn('mt-0.5 flex items-center gap-0.5 text-[11.5px] font-semibold', good ? 'text-[color-mix(in_oklab,var(--fuel)_70%,var(--foreground))]' : 'text-[var(--gold)]')}>{delta < 0 ? <ArrowDown size={12} /> : <ArrowUp size={12} />}{Math.abs(Math.round(delta * 10) / 10)}{m.unit} since {fmtDate(first.date)}</div> : <div className="mt-0.5 text-[11.5px] text-muted-foreground">{last ? 'baseline' : 'add a scan'}</div>}
          </Card>) })}
      </div>

      {!todayDone && (
        <Card className="mt-3 flex items-center gap-3" onClick={() => openSheet({ kind: 'photo' })}>
          <Fx name="photo" size={52} />
          <div className="flex-1"><div className="font-semibold">Today’s check-in</div><div className="text-[13px] text-muted-foreground">Front, side or back. Same spot, same light.</div></div>
          <Button size="sm" variant="train">Snap</Button>
        </Card>
      )}

      <SectionTitle sub="Drag the handle to compare" action={<Segmented className="w-48" value={pose} onChange={setPose} options={[{ value: 'front', label: 'Front' }, { value: 'side', label: 'Side' }, { value: 'back', label: 'Back' }]} />}>Before / after</SectionTitle>
      {posed.length >= 2 && A && B ? (
        <Card className="p-3">
          <Compare a={photosFor(A)[0]} b={photosFor(B)[photosFor(B).length - 1]} la={fmtDate(A.date)} lb={fmtDate(B.date)} onOpen={() => openViewer([{ id: photosFor(A)[0], name: fmtDate(A.date) }, { id: photosFor(B)[photosFor(B).length - 1], name: fmtDate(B.date) }], 0, undefined, { compare: true })} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <select value={A.date} onChange={(e) => setA(e.target.value)} className="h-10 rounded-xl bg-secondary px-3 text-[14px]">{posed.map((d) => <option key={d.date} value={d.date}>Before · {fmtDate(d.date, { day: 'numeric', month: 'short', year: 'numeric' })}</option>)}</select>
            <select value={B.date} onChange={(e) => setB(e.target.value)} className="h-10 rounded-xl bg-secondary px-3 text-[14px]">{posed.map((d) => <option key={d.date} value={d.date}>After · {fmtDate(d.date, { day: 'numeric', month: 'short', year: 'numeric' })}</option>)}</select>
          </div>
          <DeltaLine a={A.date} b={B.date} series={series} />
        </Card>
      ) : (
        <Card><div className="flex flex-col items-center py-3 text-center"><Char name="scale" size={130} /><div className="mt-3 font-semibold">{posed.length ? 'One more day to compare' : 'Start your visual timeline'}</div><div className="mt-1 max-w-xs text-[13px] text-muted-foreground">Take a {pose} photo daily. After two days you can slide between any two dates.</div><Button className="mt-4" variant="train" onClick={() => openSheet({ kind: 'photo' })}>Take today’s photo</Button></div></Card>
      )}

      <SectionTitle sub={`${METRICS.find((m) => m.key === metric)!.label} over time`}>Trend</SectionTitle>
      <Card className="px-2 pb-2">
        {series[metric].length >= 2 ? <TrendLine data={series[metric].map((x) => ({ day: fmtDate(x.date), value: x.value }))} label={METRICS.find((m) => m.key === metric)!.label} tone={METRICS.find((m) => m.key === metric)!.tone} target={metric === 'weightKg' ? p.targetWeightKg : undefined} /> : <Empty icon={<Fx name="bodyscan" size={44} />} title="Not enough data yet" body="Log weight in a check-in or add a gym body scan to see the trend." />}
      </Card>

      <SectionTitle sub={`${photoDays.length} day${photoDays.length === 1 ? '' : 's'} captured`} action={photoDays.length > 0 && <button onClick={() => go('snaps')} className="flex items-center gap-1 text-[13px] font-semibold text-[var(--violet)]"><Play size={13} fill="currentColor" /> Play</button>}>Timeline</SectionTitle>
      <motion.button whileTap={{ scale: 0.98 }} onClick={() => go('snaps')} className="mb-2 flex w-full items-center gap-3 rounded-[22px] bg-card p-3 text-left ring-1 ring-border">
        <Fx name="flipbook" size={50} /><div className="min-w-0 flex-1"><div className="font-semibold">Snap review</div><div className="text-[12.5px] text-muted-foreground">Play your daily snaps as a timelapse</div></div><Play size={18} className="text-[var(--violet)]" />
      </motion.button>
      {photoDays.length ? (
        <div className="grid grid-cols-3 gap-2 md:grid-cols-5">
          {photoDays.slice().reverse().map((d, i) => (
            <motion.div key={d.date} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.03 }} className="relative overflow-hidden rounded-2xl ring-1 ring-border">
              <Thumb id={d.photos[0]} view={{ name: p.name, at: d.date, items: d.photos.map((id) => ({ id, name: p.name, at: d.date })) }} className="aspect-[3/4] w-full" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-6 text-left text-white"><div className="text-[12px] font-semibold">{fmtDate(d.date)}</div>{d.weightKg && <div className="num text-[10.5px] opacity-80">{d.weightKg} kg</div>}</div>
              <span className="absolute left-1.5 top-1.5"><VBadge state={reviewV(d)} compact className="bg-black/45 !text-white" /></span>
              {d.photos.length > 1 && <span className="absolute right-1.5 top-1.5 rounded-full bg-black/60 px-1.5 text-[10px] font-semibold text-white">{d.photos.length}</span>}
            </motion.div>
          ))}
        </div>
      ) : <Card><Empty icon={<Fx name="photo" size={44} />} title="No photos yet" body="Your daily photos appear here as a timeline." /></Card>}

      <SectionTitle sub="InBody / gym scans" action={<button onClick={() => openSheet({ kind: 'scan' })} className="text-[13px] font-medium text-[var(--violet)]">Add</button>}>Body scans</SectionTitle>
      {scans.length ? (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[420px] text-[13px]">
            <thead><tr className="text-left text-[11.5px] text-muted-foreground"><th className="px-4 py-2.5 font-medium">Date</th><th className="font-medium">Weight</th><th className="font-medium">Fat %</th><th className="font-medium">Muscle</th><th className="font-medium">Waist</th><th className="pr-4 font-medium">Visceral</th></tr></thead>
            <tbody className="divide-y divide-border">{scans.slice().reverse().map((s) => <tr key={s.id} className="num"><td className="px-4 py-2.5 font-sans font-medium">{fmtDate(s.date, { day: 'numeric', month: 'short', year: '2-digit' })}</td><td>{s.weightKg ?? '–'}</td><td>{s.bodyFatPct ?? '–'}</td><td>{s.muscleKg ?? '–'}</td><td>{s.waistCm ?? '–'}</td><td className="pr-4">{s.visceral ?? '–'}</td></tr>)}</tbody>
          </table>
        </Card>
      ) : <Card className="flex items-center gap-3" onClick={() => openSheet({ kind: 'scan' })}><Fx name="bodyscan" size={52} /><div className="flex-1"><div className="font-semibold">Add your first body scan</div><div className="text-[13px] text-muted-foreground">Body fat %, muscle mass, waist. Your coach tracks the deltas.</div></div></Card>}

      {game.prs.length > 0 && <>
        <SectionTitle sub="Heaviest set or most reps so far">Personal records</SectionTitle>
        <Card className="space-y-2 p-3">{game.prs.map((r) => <div key={r.id} className="flex items-center justify-between gap-2"><div className="min-w-0 truncate font-semibold">{r.name}</div><div className="num shrink-0 text-[13px] font-bold">{[r.kg && `${r.kg} kg`, r.reps && `${r.reps} reps`].filter(Boolean).join(' · ')}</div></div>)}</Card>
      </>}
    </div>
  )
}

function LevelCard({ game }: { game: ReturnType<typeof useGame> }) {
  const lv = game.level
  const r = 28, c = 2 * Math.PI * r
  return (
    <Card className="mt-3 flex items-center gap-3" data-level={lv.level}>
      <div className="relative grid h-16 w-16 place-items-center">
        <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90"><circle cx="36" cy="36" r={r} fill="none" stroke="var(--secondary)" strokeWidth="6" /><circle cx="36" cy="36" r={r} fill="none" stroke="var(--violet)" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - lv.pct)} /></svg>
        <span className="num text-[18px] font-black">{lv.level}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 font-bold"><Flame size={16} className="text-[var(--move)]" />{game.streakDays ? `${game.streakDays}-day streak` : 'Start a streak'}</div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-[var(--violet)]" style={{ width: `${Math.round(lv.pct * 100)}%` }} /></div>
        <div className="mt-1 text-[12px] text-muted-foreground">{lv.into} / {lv.span} XP to level {lv.level + 1} · {lv.xp} XP total · best streak {game.streakBest || 0}</div>
      </div>
    </Card>
  )
}
function Quests({ game }: { game: ReturnType<typeof useGame> }) {
  return (
    <>
      <SectionTitle sub={`${game.questDone} of ${game.quests.length} this week`}>Weekly quests</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {game.quests.map((q) => (
          <Card key={q.id} className="p-3" data-quest={q.id}>
            <div className="text-[13px] font-semibold">{q.title}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-[var(--fuel)]" style={{ width: `${(q.progress / q.goal) * 100}%` }} /></div>
            <div className="mt-1 text-[11.5px] text-muted-foreground">{q.progress}/{q.goal} · {q.xp} XP</div>
          </Card>
        ))}
      </div>
    </>
  )
}
function Badges({ game }: { game: ReturnType<typeof useGame> }) {
  return (
    <>
      <SectionTitle sub="Locked until you earn them">Achievements</SectionTitle>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {game.achievements.map((a) => (
          <motion.div key={a.id} data-badge={a.id} data-unlocked={a.unlocked ? '1' : '0'} layout className={cn('w-36 shrink-0 rounded-[20px] p-3 ring-1 ring-border', a.unlocked ? 'bg-card' : 'bg-secondary/70 text-muted-foreground')} initial={false} animate={a.unlocked ? { scale: [0.96, 1.04, 1] } : {}}>
            <div className="flex items-center justify-between">{a.unlocked ? <Fx name="medal" size={28} /> : <Lock size={16} />}<span className="num text-[11px]">{Math.min(a.goal, Math.round(a.progress * 10) / 10)}/{a.goal}</span></div>
            <div className="mt-2 text-[13px] font-bold leading-tight">{a.title}</div>
            <div className="mt-0.5 text-[11px] leading-snug">{a.detail}</div>
          </motion.div>
        ))}
      </div>
    </>
  )
}
type Board = { id: string; title: string; kind: 'Partner' | 'Family' | 'Group'; rows: { name: string; score: number; me: boolean }[] }
/** Where you stand this week: against your partner, your family and every group you compete in. */
function PeopleBoards({ me, myCode, partner, family, groups }: { me: number; myCode: string | null; partner?: { name: string; streaks?: { week: { score: number } } }; family: { name: string; members: { code: string; name: string; streaks?: { week: { score: number } } }[] } | null; groups: { code: string; name: string; me?: { code: string }; ranked: { code: string; name: string; share?: { streaks?: { week: { score: number } } } }[] }[] }) {
  const mine = (c?: string) => !!c && !!myCode && canonCode(c) === canonCode(myCode)
  const boards: Board[] = []
  if (partner) boards.push({ id: 'couple', title: partner.name, kind: 'Partner', rows: [{ name: 'You', score: me, me: true }, { name: partner.name, score: partner.streaks?.week.score || 0, me: false }] })
  if (family && family.members.length > 1) boards.push({ id: 'family', title: family.name || 'Family', kind: 'Family', rows: family.members.map((m) => (mine(m.code) ? { name: 'You', score: me, me: true } : { name: m.name, score: m.streaks?.week.score || 0, me: false })) })
  for (const g of groups) if (g.me && g.ranked.length > 1) boards.push({ id: g.code, title: g.name || 'Group', kind: 'Group', rows: g.ranked.map((m) => (mine(m.code) ? { name: 'You', score: me, me: true } : { name: m.name, score: m.share?.streaks?.week.score || 0, me: false })) })
  if (!boards.length) return (
    <>
      <SectionTitle sub="This week, Saturday to today">With your people</SectionTitle>
      <Card className="flex items-center gap-3" onClick={() => go('together')}><Fx name="crown" size={46} /><div className="flex-1"><div className="font-semibold">Compete with someone</div><div className="text-[12.5px] text-muted-foreground">Add a partner, family or group to see who leads the week.</div></div></Card>
    </>
  )
  return (
    <>
      <SectionTitle sub="This week, Saturday to today">With your people</SectionTitle>
      <div className="space-y-2" data-rank-board>
        {boards.map((b) => {
          const rows = [...b.rows].sort((x, y) => y.score - x.score || Number(y.me) - Number(x.me))
          // ties share a place, so 0 vs 0 reads the same on every board
          const pos = 1 + rows.filter((r) => !r.me && r.score > me).length
          const lead = rows.find((r) => !r.me && r.score >= rows[0].score) ?? rows[0]
          const max = Math.max(1, rows[0].score)
          const others = rows.filter((r) => !r.me)
          const gap = pos === 1 ? me - Math.max(0, ...others.map((r) => r.score)) : rows[0].score - me
          return (
            <Card key={b.id} className="p-3" data-board={b.kind.toLowerCase()}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{b.kind}</div><div className="truncate text-[14px] font-bold">{b.title}</div></div>
                <span className={cn('num shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold', pos === 1 ? 'bg-[var(--gold)] text-black' : 'bg-secondary')}>{pos === 1 ? '1st' : `#${pos} of ${rows.length}`}</span>
              </div>
              {rows.slice(0, 5).map((r, i) => (
                <div key={r.name + i} className="flex items-center gap-2 py-0.5">
                  <span className="num w-4 text-[12px] font-bold text-muted-foreground">{i + 1}</span>
                  <div className="min-w-0 flex-1"><div className={cn('truncate text-[13px]', r.me ? 'font-bold' : 'font-medium')}>{r.name}</div><div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-secondary"><motion.div initial={{ width: 0 }} animate={{ width: `${(r.score / max) * 100}%` }} transition={{ duration: 0.6, delay: i * 0.05 }} className="h-full rounded-full" style={{ background: r.me ? 'var(--move)' : 'var(--violet)' }} /></div></div>
                  <span className="num text-[12.5px] font-bold">{r.score}</span>
                </div>
              ))}
              <div className="mt-1.5 text-[12px] text-muted-foreground">{pos === 1 ? (gap > 0 ? `You lead by ${gap} pts. Hold it.` : 'Tied at the top. One workout breaks it.') : `${gap} pts behind ${lead.name}. A verified session is worth it.`}</div>
            </Card>
          )
        })}
      </div>
    </>
  )
}

function StreakCalendar({ game }: { game: ReturnType<typeof useGame> }) {
  const cal = game.calendar.slice(-28)
  if (!cal.length) return null
  const tone = (st: string) => (st === 'verified' ? 'var(--move)' : st === 'pending' ? 'var(--gold)' : st === 'rest' ? 'color-mix(in oklab, var(--train) 45%, transparent)' : 'var(--secondary)')
  return (
    <Card className="mt-2 p-3" data-streak-calendar>
      <div className="mb-2 flex items-center justify-between"><div className="flex items-center gap-1.5 text-[13px] font-bold"><motion.span animate={game.streakDays ? { scale: [1, 1.18, 1] } : {}} transition={{ repeat: Infinity, duration: 1.6 }}><Flame size={18} className={game.streakDays ? 'fill-[var(--move)] text-[var(--move)]' : 'text-muted-foreground'} /></motion.span>Gym streak</div><span className="text-[11.5px] text-muted-foreground">Last 4 weeks</span></div>
      <div className="grid grid-cols-7 gap-1.5">
        {cal.map((d) => <div key={d.date} title={d.date} data-cal-state={d.state} className="grid aspect-square place-items-center rounded-lg text-[10px] font-semibold" style={{ background: tone(d.state), color: d.state === 'verified' ? 'white' : undefined }}>{Number(d.date.slice(8))}</div>)}
      </div>
      <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground"><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[var(--move)]" />Verified</span><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[var(--gold)]" />Waiting</span><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: tone('rest') }} />Rest</span></div>
    </Card>
  )
}

function WeightGoal({ game }: { game: ReturnType<typeof useGame> }) {
  const w = game.weight
  if (!w?.now || !w.target || !w.start) return null
  const total = Math.abs(w.start - w.target) || 1
  const done = Math.max(0, Math.min(total, w.start > w.target ? w.start - w.now : w.now - w.start))
  const left = Math.round(Math.abs(w.now - w.target) * 10) / 10
  const pct = done / total
  return (
    <Card className="mt-2 p-3" data-weight-goal>
      <div className="flex items-end justify-between"><div><div className="text-[11.5px] text-muted-foreground">Toward your target</div><div className="num text-[22px] font-bold leading-tight">{w.now}<span className="text-[12px] font-medium text-muted-foreground"> kg</span></div></div><div className="text-right text-[12px] text-muted-foreground"><div className="num font-semibold text-foreground">{w.target} kg</div>target</div></div>
      <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-secondary"><motion.div initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full bg-[var(--fuel)]" /></div>
      <div className="mt-1.5 flex justify-between text-[12px] text-muted-foreground"><span>Started {w.start} kg</span><span className="font-semibold text-foreground">{left <= 0 ? 'Target reached' : `${Math.round(done * 10) / 10} kg down · ${left} to go`}</span></div>
    </Card>
  )
}

function DeltaLine({ a, b, series }: { a: string; b: string; series: Record<Metric, { date: string; value: number }[]> }) {
  const at = (m: Metric, d: string) => { const s = series[m].filter((x) => x.date <= d); return s[s.length - 1]?.value }
  const items = METRICS.map((m) => { const va = at(m.key, a); const vb = at(m.key, b); return va != null && vb != null && va !== vb ? { m, d: Math.round((vb - va) * 10) / 10 } : null }).filter(Boolean) as { m: (typeof METRICS)[number]; d: number }[]
  if (!items.length) return <p className="mt-2 px-1 text-[12px] text-muted-foreground">Add weight or a scan on these days to see the numbers change too.</p>
  return <div className="mt-3 flex flex-wrap gap-1.5">{items.map(({ m, d }) => <Chip key={m.key} tone={(m.goodDown ? d < 0 : d > 0) ? 'fuel' : 'gold'}>{d > 0 ? '+' : '−'}{Math.abs(d)}{m.unit} {m.label.toLowerCase()}</Chip>)}</div>
}

function Compare({ a, b, la, lb, onOpen }: { a: string; b: string; la: string; lb: string; onOpen?: () => void }) {
  const { url: ua } = useImage(a, 'full'); const { url: ub } = useImage(b, 'full')
  const [x, setX] = useState(50)
  const ref = useRef<HTMLDivElement>(null)
  const move = (cx: number) => { const r = ref.current!.getBoundingClientRect(); setX(Math.max(0, Math.min(100, ((cx - r.left) / r.width) * 100))) }
  return (
    <div ref={ref} data-compare className="relative mx-auto aspect-[3/4] w-full max-w-md touch-none select-none overflow-hidden rounded-2xl bg-secondary"
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); move(e.clientX) }} onPointerMove={(e) => e.buttons && move(e.clientX)}>
      {ub && <img src={ub} className="absolute inset-0 h-full w-full object-cover" draggable={false} />}
      {ua && <img src={ua} className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} draggable={false} />}
      <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,.6)]" style={{ left: `${x}%` }}>
        <div className="absolute left-1/2 top-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black shadow-xl"><ChevronsLeftRight size={18} /></div>
      </div>
      <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11.5px] font-semibold text-white">{la}</span>
      <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11.5px] font-semibold text-white">{lb}</span>
      {onOpen && <button onClick={(e) => { e.stopPropagation(); onOpen() }} className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-[12px] font-semibold text-white">Open viewer</button>}
    </div>
  )
}
