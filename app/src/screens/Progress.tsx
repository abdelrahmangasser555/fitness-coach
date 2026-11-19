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
import { openViewer } from '@/lib/viewer'
import { Pts, Xp, XpIcon } from '@/components/currency'
import { BRAND } from '@/config/branding'
import { useBoards, placeIn } from '@/lib/boards'
import { RankingDrawer } from '@/components/sharing'
import type { XpPart } from '@/lib/game'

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
      <XpLevel game={game} />
      <StreakCalendar game={game} />
      <WeightGoal game={game} />
      <Quests game={game} />
      <Badges game={game} />
      <PeopleBoards />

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

const PARTS: { k: XpPart; label: string; fx: string; color: string }[] = [
  { k: 'training', label: 'Training', fx: 'workout', color: '#8b5cff' },
  { k: 'food', label: 'Food', fx: 'food', color: '#33d17a' },
  { k: 'snaps', label: 'Snaps', fx: 'photo', color: '#3db8ff' },
  { k: 'weight', label: 'Weight', fx: 'progress', color: '#ff7a45' },
  { k: 'quests', label: 'Quests', fx: 'medal', color: '#f5b81e' },
  { k: 'records', label: 'Records', fx: 'crown', color: '#ff4f84' },
]
/** Top of Progress: XP (what you earned) next to Level (what it made you). XP is yours alone, never compared. */
function XpLevel({ game }: { game: ReturnType<typeof useGame> }) {
  const lv = game.level; const r = 30, c = 2 * Math.PI * r; const rt = game.rates
  const total = Math.max(1, Object.values(game.xpParts).reduce((a, b) => a + b, 0))
  return (
    <div className="mt-3" data-xp-top>
      <div className="grid grid-cols-2 gap-2">
        <Card className="relative overflow-hidden p-3.5" data-xp-card data-xp={lv.xp}>
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-40 blur-2xl" style={{ background: BRAND.xp.color }} />
          <div className="relative flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wider text-muted-foreground"><XpIcon size={18} />XP</div>
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="num relative mt-1.5 text-[30px] font-black leading-none" style={{ color: BRAND.xp.color }}>{lv.xp.toLocaleString('en-US')}</motion.div>
          <div className="relative mt-1 text-[12px] font-semibold"><span className="text-[var(--fuel)]">+{game.xpWeek}</span> <span className="text-muted-foreground">this week</span></div>
          <div className="relative mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-secondary" data-xp-split>
            {PARTS.map((p) => game.xpParts[p.k] > 0 && <motion.div key={p.k} initial={{ width: 0 }} animate={{ width: `${(game.xpParts[p.k] / total) * 100}%` }} transition={{ duration: 0.7 }} style={{ background: p.color }} />)}
          </div>
        </Card>
        <Card className="relative overflow-hidden p-3.5" data-level={lv.level}>
          <div className="flex items-center justify-between">
            <div className="text-[11.5px] font-bold uppercase tracking-wider text-muted-foreground">Level</div>
            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold text-white" style={{ background: BRAND.xp.gradient }} data-level-title>{game.title}</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2.5">
            <div className="relative grid h-[68px] w-[68px] shrink-0 place-items-center">
              <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90"><defs><linearGradient id="lvg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c6b2ff" /><stop offset="1" stopColor={BRAND.xp.color} /></linearGradient></defs><circle cx="36" cy="36" r={r} fill="none" stroke="var(--secondary)" strokeWidth="7" /><motion.circle cx="36" cy="36" r={r} fill="none" stroke="url(#lvg)" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - lv.pct) }} transition={{ duration: 0.9 }} /></svg>
              <span className="num text-[24px] font-black">{lv.level}</span>
              <XpIcon size={20} className="absolute -bottom-0.5 -right-0.5" />
            </div>
            <div className="min-w-0 text-[11.5px] leading-snug text-muted-foreground"><b className="num text-[13px] text-foreground">{(lv.span - lv.into).toLocaleString('en-US')}</b> XP to level {lv.level + 1}</div>
          </div>
        </Card>
      </div>
      <Card className="mt-2 p-3" data-xp-breakdown>
        <div className="grid grid-cols-3 gap-x-2 gap-y-2">
          {PARTS.map((p) => (
            <div key={p.k} className="flex min-w-0 items-center gap-1.5" data-xp-part={p.k}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${p.color} 16%, transparent)` }}><Fx name={p.fx as Parameters<typeof Fx>[0]['name']} size={22} /></span>
              <div className="min-w-0"><div className="num text-[13px] font-bold leading-none">{game.xpParts[p.k].toLocaleString('en-US')}</div><div className="truncate text-[10.5px] text-muted-foreground">{p.label}</div></div>
            </div>
          ))}
        </div>
        <div className="mt-2.5 flex items-start gap-1.5 rounded-2xl bg-secondary/60 px-2.5 py-2 text-[11.5px] leading-snug text-muted-foreground" data-xp-rates>
          <XpIcon size={15} className="mt-px" />
          <span>Tuned to your goals: <b className="text-foreground">{rt.session} XP</b> per verified session (goal {rt.goalDays}×/week), <b className="text-foreground">{rt.kg} XP</b> per kg toward your target, {rt.food} per day on target, {rt.snap} per snap. <Flame size={11} className="inline text-[var(--move)]" /> {game.streakDays ? `${game.streakDays}-day streak` : 'No streak yet'} · best {game.streakBest || 0}</span>
        </div>
      </Card>
    </div>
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
            <div className="mt-1 flex items-center justify-between text-[11.5px] text-muted-foreground"><span>{q.progress}/{q.goal}</span><Xp value={q.xp} size={13} numClass={q.progress >= q.goal ? 'text-[var(--fuel)]' : ''} /></div>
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
/** Where you stand this week in Points: against your partner, your family and every group you compete in. */
function PeopleBoards() {
  const boards = useBoards().filter((b) => b.competing && b.rows.length > 1)
  const [rank, setRank] = useState<string | null>(null)
  if (!boards.length) return (
    <>
      <SectionTitle sub="Points this week, Saturday to today">With your people</SectionTitle>
      <Card className="flex items-center gap-3" onClick={() => go('together')}><Fx name="crown" size={46} /><div className="flex-1"><div className="font-semibold">Compete with someone</div><div className="text-[12.5px] text-muted-foreground">Add a partner, family or group to see who leads the week.</div></div></Card>
    </>
  )
  return (
    <>
      <SectionTitle sub="Points this week, Saturday to today">With your people</SectionTitle>
      <div className="space-y-2" data-rank-board>
        {boards.map((b) => {
          const rows = b.rows; const meRow = rows.find((r) => r.me); const me = meRow?.pts ?? 0
          const pos = meRow ? placeIn(rows, meRow.code) : rows.length
          const top = rows[0]?.pts ?? 0
          const lead = rows.find((r) => !r.me && (r.pts ?? 0) >= top) ?? rows[0]
          const max = Math.max(1, top)
          const gap = pos === 1 ? me - Math.max(0, ...rows.filter((r) => !r.me).map((r) => r.pts ?? 0)) : top - me
          const kind = b.kind === 'couple' ? 'Partner' : b.kind === 'family' ? 'Family' : 'Group'
          return (
            <Card key={b.id} className="p-3" data-board={kind.toLowerCase()} onClick={() => setRank(b.id)}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{kind}</div><div className="truncate text-[14px] font-bold">{b.title}</div></div>
                <span className={cn('num shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold', pos === 1 ? 'bg-[var(--gold)] text-black' : 'bg-secondary')}>{pos === 1 ? '1st' : `#${pos} of ${rows.length}`}</span>
              </div>
              {rows.slice(0, 5).map((r, i) => (
                <div key={r.code + i} className="flex items-center gap-2 py-0.5">
                  <span className="num w-4 text-[12px] font-bold text-muted-foreground">{i + 1}</span>
                  <div className="min-w-0 flex-1"><div className={cn('truncate text-[13px]', r.me ? 'font-bold' : 'font-medium')}>{r.name}</div><div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-secondary"><motion.div initial={{ width: 0 }} animate={{ width: `${((r.pts ?? 0) / max) * 100}%` }} transition={{ duration: 0.6, delay: i * 0.05 }} className="h-full rounded-full" style={{ background: r.me ? 'var(--move)' : 'var(--violet)' }} /></div></div>
                  <Pts value={r.pts} size={13} unit={false} numClass="text-[12.5px]" />
                </div>
              ))}
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-muted-foreground"><span>{pos === 1 ? (gap > 0 ? `You lead by ${gap} pts. Hold it.` : 'Tied at the top. One workout breaks it.') : `${gap} pts behind ${lead?.name}. A verified session is worth it.`}</span><span className="shrink-0 font-semibold text-[var(--violet)]">Rankings ›</span></div>
            </Card>
          )
        })}
      </div>
      <RankingDrawer open={!!rank} onClose={() => setRank(null)} boardId={rank ?? ''} onOpen={(r, kind, code) => { setRank(null); openSheet({ kind: 'person', code: r.code, ctx: { kind, code } }) }} />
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
