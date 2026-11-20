// Groups & rankings UI: group pictures, tier emblems (C/B/A visual, S lettered), podium + leaderboard with position badges,
// invite (link + QR), and every sheet the Home "+" button and the context wheel open.
import { usePhotoSource } from '@/components/photo-pick'
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Camera, Check, ChevronRight, Copy, Crown, ImagePlus, LogOut, QrCode, Share2, Shield, ShieldOff, Swords, Trash2, UserMinus, Users, X } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { Button, Card, Input, Label, Segmented, Sheet, Textarea } from './ui'
import { Fx } from './fx'
import { charSrc } from './char'
import { ShareAvatar } from './together'
import { PeerAvatar } from './peer-avatar'
import { cn } from '@/lib/utils'
import { go, toast, useProfile } from '@/lib/app'
import { openSheet } from '@/lib/sheets'
import { openViewer } from '@/lib/viewer'
import { closeCtx, openCtx, setCtx, useCtxSheet, type CtxSheet } from '@/lib/ctx'
import { createFamily, familyInviteLink, joinFamily, leaveFamily, linkPartner, peekFamily, setFamilyImage, unlinkPartner, useTogether, type Share } from '@/lib/together'
import { GROUP_ICONS, TIERS, TIER_LABEL, createGroup, groupImage, groupInviteLink, joinGroup, leaveGroup, peekGroup, rank, removeMember, setRole, updateGroup, useGroup, type GroupIcon, type GroupView, type Member, type Tier } from '@/lib/groups'
import { canonCode, findCode } from '@/lib/crypto'
import { Pts } from './currency'
import { PeriodMeta, PointsDrawer, PointsPreview } from './points-system'
import { SpaceTools } from './space-tools'
import { useBoards, type Board } from '@/lib/boards'
import { defaultPoints, sharePoints, type PointsConfig } from '@/lib/points'
import { store } from '@/lib/store'
import { K, today, type Profile } from '@/lib/model'

const files = import.meta.glob('../assets/groups/*.webp', { eager: true, import: 'default' }) as Record<string, string>
export const groupIconSrc = (n: string, size = 96) => files[`../assets/groups/g-${n}-${size > 64 ? 192 : 96}.webp`] ?? files['../assets/groups/g-squad-192.webp']
export const tierSrc = (t: Tier, size = 40) => files[`../assets/groups/tier-${t.toLowerCase()}-${size > 48 ? 192 : 96}.webp`]
const first = (n?: string) => (n || '').split(' ')[0] || 'Member'

export function GroupPic({ g, size = 56, gray, className, view = true }: { g: { image?: string; icon: GroupIcon; name?: string }; size?: number; gray?: boolean; className?: string; view?: boolean }) {
  const src = g.image || groupIconSrc(g.icon, size)
  const open = (e: React.MouseEvent) => { if (!g.image) return; e.stopPropagation(); openViewer([{ full: g.image, name: g.name || 'Group', at: 'Group photo' }], 0, (e.currentTarget as HTMLElement).getBoundingClientRect()) }
  return <img src={src} alt="" draggable={false} onClick={g.image && view ? open : undefined} data-view-group={g.image && view ? '1' : undefined} className={cn('shrink-0 select-none rounded-full object-cover', g.image && view && 'cursor-zoom-in', className)} style={{ width: size, height: size, filter: gray ? 'grayscale(1)' : undefined }} />
}
/** C/B/A tiers are pictures only (bronze, silver, gold); S shows its letter. */
export function TierEmblem({ tier, size = 34, showLabel }: { tier: Tier; size?: number; showLabel?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1" data-tier={tier} title={TIER_LABEL[tier]}>
      <img src={tierSrc(tier, size)} alt={TIER_LABEL[tier]} width={size} height={size} className="shrink-0 drop-shadow-[0_3px_5px_rgba(0,0,0,.3)]" style={{ width: size, height: size }} />
      {showLabel && tier === 'S' && <b className="text-[12px] text-[#b07cff]">S tier</b>}
    </span>
  )
}
const MEDAL = ['#f5c542', '#c9d1db', '#d58a4f']
/** A position badge pinned to an avatar: gold / silver / bronze for the podium, plain after that. */
export function RankBadge({ n, size = 22, className }: { n: number; size?: number; className?: string }) {
  const c = MEDAL[n - 1]
  return <span data-rank={n} className={cn('num grid place-items-center rounded-full font-extrabold ring-2 ring-background', className)} style={{ width: size, height: size, fontSize: size * 0.52, background: c ?? 'var(--secondary)', color: c ? '#1b1b1f' : 'var(--foreground)' }}>{n}</span>
}

// ---------------- leaderboard ----------------
export interface Row { code: string; name: string; share?: Share; me?: boolean; tag?: string; pts?: number | null }
function RowAvatar({ r, size, myAvatar, ring }: { r: Row; size: number; myAvatar?: string; ring?: string }) {
  return r.me ? <ShareAvatar s={r.share} local={{ id: myAvatar, sex: r.share?.sex }} size={size} ring={ring} /> : r.share ? <PeerAvatar s={r.share} size={size} ring={ring} showTimer={false} /> : <ShareAvatar size={size} ring={ring} />
}
const pts = (r: Row) => <Pts value={r.pts !== undefined ? r.pts : sharePoints(r.share, today())} size={12} numClass="text-[12px]" />
export function Leaderboard({ rows, myAvatar, onOpen, empty }: { rows: Row[]; myAvatar?: string; onOpen?: (r: Row) => void; empty?: string }) {
  if (!rows.length) return <div className="py-4 text-center text-[13px] text-muted-foreground">{empty ?? 'No competitors yet'}</div>
  const top = rows.slice(0, 3); const order = top.length === 3 ? [1, 0, 2] : top.length === 2 ? [1, 0] : [0]
  const H = [92, 66, 48]
  return (
    <div data-leaderboard>
      <div className="flex items-end justify-center gap-2 pt-6" data-podium>
        {order.map((i) => { const r = top[i]; const n = i + 1; return (
          <button key={r.code} onClick={() => onOpen?.(r)} className="flex w-[30%] max-w-[118px] flex-col items-center" data-podium-pos={n} data-me={r.me || undefined}>
            <div className="relative">
              {n === 1 && <motion.div initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="absolute -top-6 left-1/2 z-10 -translate-x-1/2"><Fx name="crown" size={30} /></motion.div>}
              <RowAvatar r={r} size={n === 1 ? 70 : 56} myAvatar={myAvatar} ring={MEDAL[i]} />
              <RankBadge n={n} size={n === 1 ? 26 : 22} className="absolute -bottom-1 -right-1" />
            </div>
            <div className={cn('mt-1.5 max-w-full truncate text-[13px]', r.me ? 'font-extrabold' : 'font-semibold')}>{r.me ? 'You' : first(r.name)}</div>
            <div className="num text-[11px] text-muted-foreground">{pts(r)}</div>
            <motion.div initial={{ height: 0 }} animate={{ height: H[i] }} transition={{ type: 'spring', stiffness: 120, damping: 16, delay: 0.05 * i }} className="mt-1.5 grid w-full place-items-start justify-center rounded-t-2xl pt-1.5" style={{ background: `color-mix(in oklab, ${MEDAL[i]} 30%, var(--secondary))` }}>
              <span className="num text-[20px] font-black opacity-70">{n}</span>
            </motion.div>
          </button>) })}
      </div>
      {rows.length > 3 && (
        <div className="mt-2 divide-y divide-border rounded-2xl bg-secondary/50">
          {rows.slice(3).map((r, i) => (
            <button key={r.code} onClick={() => onOpen?.(r)} className="flex w-full items-center gap-3 px-3 py-2 text-left" data-rank-row={i + 4}>
              <span className="num w-5 text-center text-[13px] font-bold text-muted-foreground">{i + 4}</span>
              <div className="relative"><RowAvatar r={r} size={36} myAvatar={myAvatar} /><RankBadge n={i + 4} size={16} className="absolute -bottom-1 -right-1" /></div>
              <span className={cn('min-w-0 flex-1 truncate text-[14px]', r.me && 'font-bold')}>{r.me ? 'You' : r.name}{r.tag && <span className="ml-1.5 text-[11px] text-muted-foreground">{r.tag}</span>}</span>
              <span className="num text-[12.5px] font-semibold">{pts(r)}</span>
            </button>))}
        </div>
      )}
    </div>
  )
}
export const memberRows = (list: Member[], me: string | null): Row[] => list.map((m) => ({ code: m.code, name: m.name, share: m.share, me: m.code === me, tag: m.admin ? 'admin' : undefined }))
const boardRows = (b?: Board): Row[] => (b?.rows ?? []).map((r) => ({ code: r.code, name: r.name, share: r.share, me: r.me, pts: r.pts, tag: r.admin ? 'admin' : undefined }))
export const shareRows = (list: Share[], me: string | null): Row[] => rank(list.map((s) => ({ code: s.code, name: s.name, share: s, me: s.code === me })))

// ---------------- boards (Home) ----------------
export function FamilyBoard() {
  const tv = useTogether(); const p = useProfile(); const board = useBoards().find((b) => b.kind === 'family')
  if (!tv.family) return null
  const rows = boardRows(board)
  return (
    <Card className="mt-2" data-family-board>
      <div className="flex items-center gap-2">
        <FamilyPic image={tv.family.image} name={tv.family.name} size={44} owner={!!tv.family.owner} />
        <div className="min-w-0 flex-1"><div className="truncate text-[16px] font-bold">{tv.family.name}</div><div className="text-[11.5px] text-muted-foreground">{rows.length} member{rows.length === 1 ? '' : 's'} · {board ? <PeriodMeta cfg={board.cfg} /> : 'ranking'}</div></div>
        <Button size="sm" variant="secondary" onClick={() => openCtx({ kind: 'invite', type: 'f', code: tv.family!.code })} data-invite-family><QrCode size={14} /> Invite</Button>
      </div>
      <Leaderboard rows={rows} myAvatar={p?.avatar} onOpen={(r) => (r.me ? go('progress') : openSheet({ kind: 'person', code: r.code, ctx: { kind: 'family', code: tv.family!.code } }))} empty="Invite your family to start ranking" />
      {rows.length < 2 && <p className="mt-2 text-center text-[12px] text-muted-foreground">Send the invite link or QR to your family. Rankings start with two.</p>}
      {board && <SpaceTools board={board} compact className="mt-3" />}
    </Card>
  )
}
export function GroupBoard({ code }: { code: string }) {
  const g = useGroup(code); const p = useProfile(); const tv = useTogether(); const board = useBoards().find((b) => b.kind === 'group' && canonCode(b.code) === canonCode(code))
  if (!g) return null
  const rows = boardRows(board); const staff = g.members.filter((m) => !m.plays)
  return (
    <Card className="mt-2" data-group-board={g.name}>
      <div className="flex items-start gap-3">
        <GroupPic g={g} size={54} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5"><span className="truncate text-[17px] font-bold">{g.name}</span><TierEmblem tier={g.tier} size={26} /></div>
          {g.desc && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{g.desc}</p>}
          <div className="mt-0.5 text-[11.5px] text-muted-foreground">{g.members.length} member{g.members.length === 1 ? '' : 's'}{g.me ? ` · you’re ${g.me.plays ? 'competing' : 'the admin'}` : ''}{board ? <> · <PeriodMeta cfg={board.cfg} /></> : null}</div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => openCtx({ kind: 'invite', type: 'g', code: g.code })} data-invite-group><QrCode size={14} /></Button>
      </div>
      <Leaderboard rows={rows} myAvatar={p?.avatar} onOpen={(r) => (r.me ? go('progress') : openSheet({ kind: 'person', code: r.code, ctx: { kind: 'group', code: g.code } }))} empty="No competitors yet. Share the invite to start." />
      {board && <SpaceTools board={board} compact className="mt-3" />}
      {staff.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground"><Shield size={13} /> Running the group: {staff.map((m) => (m.code === tv.code ? 'You' : first(m.name))).join(', ')}</div>}
      {g.isAdmin && <button onClick={() => openCtx({ kind: 'group', code: g.code })} className="mt-2 flex w-full items-center justify-center gap-1 text-[12px] font-semibold text-[var(--gold)]" data-manage-group>Manage group<ChevronRight size={14} /></button>}
    </Card>
  )
}

// ---------------- QR + invite ----------------
export function QR({ text, size = 220 }: { text: string; size?: number }) {
  const cells = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); const out: string[] = []
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) out.push(`M${c} ${r}h1v1h-1z`); return { n, d: out.join('') } }, [text])
  return (
    <svg viewBox={`-3 -3 ${cells.n + 6} ${cells.n + 6}`} width={size} height={size} className="rounded-2xl bg-white" data-qr={text} shapeRendering="crispEdges"><path d={cells.d} fill="#111" /></svg>
  )
}
function InviteSheetBody({ type, code }: { type: 'g' | 'f'; code: string }) {
  const g = useGroup(type === 'g' ? code : null); const tv = useTogether()
  const link = type === 'g' ? groupInviteLink(code) : familyInviteLink(code)
  const name = type === 'g' ? g?.name ?? 'the group' : tv.family?.name ?? 'our family'
  const text = `Join ${name} on Fitness Coach: ${link}`
  return (
    <div className="flex flex-col items-center pb-2 text-center" data-invite-sheet={type}>
      {type === 'g' && g ? <div className="flex items-center gap-2"><GroupPic g={g} size={40} /><b className="text-[16px]">{g.name}</b><TierEmblem tier={g.tier} size={24} /></div> : <div className="flex items-center gap-2"><FamilyPic image={tv.family?.image} name={name} size={40} /> <b className="text-[16px]">{name}</b></div>}
      <div className="mt-3 rounded-3xl bg-white p-2 shadow-lg"><QR text={link} size={216} /></div>
      <p className="mt-2 max-w-[18rem] text-[12.5px] text-muted-foreground">Scan with a phone camera, or send the link. It opens the app and asks them to confirm.</p>
      <div className="num mt-2 max-w-full truncate rounded-xl bg-secondary px-3 py-1.5 text-[12px]" data-invite-link>{link}</div>
      <div className="mt-3 grid w-full grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => { navigator.clipboard?.writeText(link).catch(() => {}); toast('Invite link copied') }} data-copy-invite><Copy size={15} /> Copy link</Button>
        <Button variant="move" onClick={async () => { if (navigator.share) { try { await navigator.share({ title: `Join ${name}`, text, url: link }) } catch { /* cancelled */ } } else { navigator.clipboard?.writeText(text).catch(() => {}); toast('Invite copied') } }}><Share2 size={15} /> Share</Button>
      </div>
    </div>
  )
}

// ---------------- create / join forms (also used by onboarding and the invite page) ----------------
export function ImagePick({ value, icon, onImage, onIcon }: { value?: string | null; icon: GroupIcon; onImage: (d: string | null) => void; onIcon: (i: GroupIcon) => void }) {
  const [busy, setBusy] = useState(false)
  const src = usePhotoSource(async (f) => { setBusy(true); try { onImage(await groupImage(f)) } catch (x) { toast((x as Error).message) } finally { setBusy(false) } }, 'Group picture')
  return (
    <div>
      <div className="flex items-center gap-3">
        <button onClick={src.open} className="relative" data-group-image-pick aria-label="Upload group picture">
          <GroupPic g={{ image: value ?? undefined, icon }} size={76} view={false} />
          <span className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-[var(--move)] text-white ring-2 ring-popover">{busy ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Camera size={14} />}</span>
        </button>
        <div className="text-[12.5px] text-muted-foreground">Upload a picture, or pick one of ours.{value && <button className="ml-1 font-semibold text-[var(--move)]" onClick={() => onImage(null)}>Remove picture</button>}</div>
        {src.node}
      </div>
      <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {GROUP_ICONS.map((n) => <button key={n} onClick={() => { onIcon(n); onImage(null) }} data-group-icon={n} className={cn('shrink-0 rounded-full p-0.5', !value && icon === n ? 'ring-2 ring-[var(--move)]' : 'opacity-80')}><img src={groupIconSrc(n, 48)} alt={n} className="h-12 w-12 rounded-full" /></button>)}
      </div>
    </div>
  )
}
export function TierPick({ value, onChange }: { value: Tier; onChange: (t: Tier) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2" data-tier-pick>
      {TIERS.map((t) => (
        <button key={t} onClick={() => onChange(t)} data-tier-option={t} className={cn('flex flex-col items-center rounded-2xl py-2 transition', value === t ? 'bg-secondary ring-2 ring-[var(--gold)]' : 'bg-secondary/40 opacity-70')}>
          <TierEmblem tier={t} size={42} /><span className="mt-0.5 text-[11px] font-semibold">{TIER_LABEL[t]}</span>
        </button>))}
    </div>
  )
}
function CreateGroupBody() {
  const p = useProfile()
  const [name, setName] = useState(''); const [desc, setDesc] = useState(''); const [tier, setTier] = useState<Tier>('C'); const [icon, setIcon] = useState<GroupIcon>('squad'); const [image, setImage] = useState<string | null>(null)
  const [role, setRoleV] = useState<'admin' | 'competitor'>('competitor'); const [busy, setBusy] = useState(false)
  const [points, setPoints] = useState<PointsConfig>(defaultPoints()); const [pOpen, setPOpen] = useState(false)
  return (
    <div className="pb-2" data-create-group>
      <ImagePick value={image} icon={icon} onImage={setImage} onIcon={setIcon} />
      <Label>Group name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${first(p?.name)}’s squad`} maxLength={40} data-group-name />
      <Label hint="optional">Description</Label><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Gym 4× a week, snaps every day. Loser buys shawarma." rows={2} maxLength={280} data-group-desc />
      <Label>Tier</Label><TierPick value={tier} onChange={setTier} />
      <Label>Your role</Label>
      <Segmented value={role} onChange={setRoleV} options={[{ value: 'competitor', label: <span className="flex items-center gap-1.5"><Swords size={14} />Competitor</span> }, { value: 'admin', label: <span className="flex items-center gap-1.5"><Shield size={14} />Admin only</span> }]} />
      <p className="mt-1.5 text-[11.5px] text-muted-foreground">{role === 'competitor' ? 'You manage the group and compete on the leaderboard.' : 'You manage the group and coach from the side, off the leaderboard.'}</p>
      <PointsPreview cfg={points} onOpen={() => setPOpen(true)} sub="Set what each win is worth · admins can change it later" />
      <PointsDrawer open={pOpen} onClose={() => setPOpen(false)} initial={points} title={name.trim() || 'New group'} saveLabel="Use these points" onSave={(c) => setPoints(c)} />
      <Button className="mt-4 w-full" size="lg" variant="move" disabled={busy} data-create-group-submit onClick={async () => {
        setBusy(true)
        try { const code = await createGroup({ name, desc, tier, icon, image, role, points }); setCtx('g:' + code); toast('Group created 🎉'); openCtx({ kind: 'invite', type: 'g', code }) } catch (e) { toast((e as Error).message) } finally { setBusy(false) }
      }}><Users size={18} /> {busy ? 'Creating…' : 'Create group'}</Button>
    </div>
  )
}
/** Paste-a-link form with a live preview of the group/family before joining. */
export function JoinForm({ type, initial, onJoined, compact }: { type: 'g' | 'f'; initial?: string; onJoined?: (code: string) => void; compact?: boolean }) {
  const [text, setText] = useState(initial ?? ''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null)
  const [prev, setPrev] = useState<null | { name: string; count: number; g?: GroupView }>(null)
  const code = findCode(text, type === 'g' ? 'GRP' : 'FAM')
  useEffect(() => { let live = true; setPrev(null); if (!code) return
    ;(type === 'g' ? peekGroup(code).then((g) => g && { name: g.name, count: g.members.length, g }) : peekFamily(code).then((f) => f && { name: f.name, count: f.members.length })).then((x) => { if (live) setPrev(x ?? null) }).catch(() => {})
    return () => { live = false } }, [code])
  const join = async () => {
    setBusy(true); setMsg(null)
    try { const r = type === 'g' ? await joinGroup(text) : await joinFamily(text); setMsg(r.ok ? null : r.msg); if (r.ok) { toast(r.msg); const c = type === 'g' ? (r as { code?: string }).code ?? code! : code!; setCtx(type === 'g' ? 'g:' + c : 'family'); onJoined?.(c) } } finally { setBusy(false) }
  }
  return (
    <div data-join-form={type}>
      <Input value={text} onChange={(e) => { setText(e.target.value); setMsg(null) }} placeholder={type === 'g' ? 'Paste the group link or GRP-XXXX-XXXX-XXXX' : 'Paste the family link or FAM-XXXX-XXXX-XXXX'} autoCapitalize="characters" autoCorrect="off" spellCheck={false} data-join-input />
      {prev && (
        <div className="mt-2 flex items-center gap-2.5 rounded-2xl bg-secondary/60 px-3 py-2" data-join-preview>
          {prev.g ? <GroupPic g={prev.g} size={38} /> : <img src={charSrc('family')} className="h-9 w-9 object-contain" alt="" />}
          <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-semibold">{prev.name}</div><div className="text-[11.5px] text-muted-foreground">{prev.count} member{prev.count === 1 ? '' : 's'}</div></div>
          {prev.g && <TierEmblem tier={prev.g.tier} size={26} />}
        </div>
      )}
      {code && !prev && !msg && <p className="mt-2 text-[12px] text-muted-foreground">Looking it up…</p>}
      {msg && <p className="mt-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px]" data-join-msg>{msg}</p>}
      <Button className={cn('w-full', compact ? 'mt-2' : 'mt-3')} variant="move" disabled={busy || !text.trim()} onClick={join} data-join-submit>{busy ? 'Joining…' : prev ? `Join ${prev.name}` : type === 'g' ? 'Join group' : 'Join family'}</Button>
    </div>
  )
}
export function PartnerForm({ onDone }: { onDone?: () => void }) {
  const tv = useTogether(); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null)
  const [points, setPoints] = useState<PointsConfig>(defaultPoints()); const [pOpen, setPOpen] = useState(false)
  return (
    <div data-partner-form>
      <div className="flex items-center gap-2 rounded-2xl bg-secondary/60 px-3 py-2"><span className="text-[12px] text-muted-foreground">Your code</span><b className="num flex-1 text-[15px] tracking-wider" data-my-code={tv.code || ''}>{tv.code ?? '…'}</b><button onClick={() => { if (tv.code) { navigator.clipboard?.writeText(tv.code).catch(() => {}); toast('Partner code copied') } }} className="grid h-8 w-8 place-items-center rounded-full bg-card"><Copy size={14} /></button></div>
      <Input className="mt-2" value={code} onChange={(e) => { setCode(e.target.value); setMsg(null) }} placeholder="Partner’s code FC-XXXXX-XXXXX" autoCapitalize="characters" autoCorrect="off" spellCheck={false} data-partner-input />
      {msg && <p className="mt-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px]">{msg}</p>}
      <PointsPreview cfg={points} onOpen={() => setPOpen(true)} sub="What you two compete on · either of you can change it" />
      <PointsDrawer open={pOpen} onClose={() => setPOpen(false)} initial={points} title="You two" saveLabel="Use these points" onSave={(c) => setPoints(c)} />
      <Button className="mt-2 w-full" variant="move" disabled={busy || !code.trim()} onClick={async () => { setBusy(true); try { const r = await linkPartner(code, points); setMsg(r.msg); if (r.ok) { toast(r.msg); setCtx('partner'); onDone?.() } } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) } }}><Fx name="link" size={22} className="-my-1" /> {busy ? 'Linking…' : 'Link partner'}</Button>
      <p className="mt-1.5 text-[11.5px] text-muted-foreground">Couples mode links a husband and wife. For friends, create a group.</p>
    </div>
  )
}

// ---------------- the "+" menu ----------------
function AddMenu() {
  const tv = useTogether()
  const item = (icon: React.ReactNode, label: string, sub: string, onClick: () => void, key: string, danger?: boolean) => (
    <button key={key} onClick={onClick} data-add-item={key} className="flex w-full items-center gap-3 py-3 text-left">
      <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', danger ? 'bg-[#e8423f]/12 text-[#e8423f]' : 'bg-secondary')}>{icon}</span>
      <span className="min-w-0 flex-1"><span className={cn('block text-[15px] font-semibold', danger && 'text-[#e8423f]')}>{label}</span><span className="block text-[12px] text-muted-foreground">{sub}</span></span>
      <ChevronRight size={16} className="text-muted-foreground" />
    </button>
  )
  return (
    <div className="divide-y divide-border pb-2" data-add-menu>
      {item(<img src={groupIconSrc('squad', 48)} className="h-9 w-9 rounded-full" alt="" />, 'Add group', 'Name, picture, tier. Invite by link or QR.', () => openCtx({ kind: 'create' }), 'create-group')}
      {item(<QrCode size={20} />, 'Join group', 'Paste an invite link or code', () => openCtx({ kind: 'joinGroup' }), 'join-group')}
      {!tv.family && item(<img src={charSrc('family')} className="h-9 w-9 object-contain" alt="" />, 'Join family', 'Paste the family link or FAM-… code', () => openCtx({ kind: 'joinFamily' }), 'join-family')}
      {!tv.family && item(<Users size={20} />, 'Create family', 'One family, everyone ranked', () => openCtx({ kind: 'createFamily' }), 'create-family')}
      {tv.family && item(<QrCode size={20} />, 'Invite to family', tv.family.name, () => openCtx({ kind: 'invite', type: 'f', code: tv.family!.code }), 'invite-family')}
      {!tv.couple && item(<img src={charSrc('couple')} className="h-9 w-9 object-contain" alt="" />, 'Add partner', 'Link with your husband or wife', () => openCtx({ kind: 'partner' }), 'add-partner')}
      {tv.couple && item(<UserMinus size={20} />, 'Remove partner', tv.couple.name ?? 'Partner', async () => { if (confirm(`Unlink ${tv.couple?.name ?? 'your partner'}? They stop seeing your data right away.`)) { await unlinkPartner(); toast('Partner removed'); closeCtx() } }, 'remove-partner', true)}
      {tv.family && item(<LogOut size={20} />, 'Leave family', tv.family.name, async () => { if (confirm(`Leave ${tv.family?.name}?`)) { await leaveFamily(); toast('You left the family'); closeCtx() } }, 'leave-family', true)}
    </div>
  )
}
function CreateFamilyBody() {
  const p = useProfile(); const [name, setName] = useState(''); const [image, setImage] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const [points, setPoints] = useState<PointsConfig>(defaultPoints()); const [pOpen, setPOpen] = useState(false)
  const famSrc = usePhotoSource(async (f) => { try { setImage(await groupImage(f)) } catch (x) { toast((x as Error).message) } }, 'Family photo')
  return (
    <div className="pb-2">
      <div className="flex items-center gap-3">{image ? <img src={image} alt="" className="h-20 w-20 rounded-full object-cover" /> : <img src={charSrc('family')} className="h-20 w-20 object-contain" alt="" />}<p className="text-[13px] text-muted-foreground">Everyone keeps their own coach and privacy. You’ll get a link and QR to invite them.</p></div>
      <Label>Family name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${first(p?.name)} family`} />
      <button type="button" onClick={famSrc.open} data-family-create-photo className="mt-2 flex items-center gap-2 rounded-full bg-secondary px-3.5 py-2 text-[13px] font-semibold ring-1 ring-border"><Camera size={15} className="text-[var(--move)]" /> {image ? 'Change family photo' : 'Add family photo'}</button>{famSrc.node}
      <PointsPreview cfg={points} onOpen={() => setPOpen(true)} sub="What the family competes on · anyone in it can change it" />
      <PointsDrawer open={pOpen} onClose={() => setPOpen(false)} initial={points} title={name.trim() || 'Your family'} saveLabel="Use these points" onSave={(c) => setPoints(c)} />
      <Button className="mt-3 w-full" variant="move" disabled={busy} onClick={async () => { setBusy(true); try { await createFamily(name, image, points); setCtx('family'); const code = familyCodeNow(); toast('Family created 🎉'); if (code) openCtx({ kind: 'invite', type: 'f', code }); else closeCtx() } catch (e) { toast((e as Error).message) } finally { setBusy(false) } }}><Users size={16} /> Create family</Button>
    </div>
  )
}
const familyCodeNow = () => store.get<Profile>(K.profile)?.family?.code

// ---------------- options (tap the selected wheel item again) ----------------
function GroupOptions({ code }: { code: string }) {
  const g = useGroup(code); const tv = useTogether(); const board = useBoards().find((b) => b.kind === 'group' && canonCode(b.code) === canonCode(code))
  const [edit, setEdit] = useState(false)
  if (!g) return <p className="py-6 text-center text-[13px] text-muted-foreground">This group is gone.</p>
  const act = async (f: () => Promise<unknown>, ok: string) => { try { await f(); toast(ok) } catch (e) { toast((e as Error).message) } }
  return (
    <div className="pb-2" data-group-options={g.isAdmin ? 'admin' : 'member'}>
      <div className="flex items-center gap-3">
        <GroupPic g={g} size={60} />
        <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5"><b className="truncate text-[18px]">{g.name}</b><TierEmblem tier={g.tier} size={26} showLabel /></div>{g.desc && <p className="text-[12.5px] text-muted-foreground">{g.desc}</p>}</div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => openCtx({ kind: 'invite', type: 'g', code })}><QrCode size={15} /> Invite</Button>
        {g.isAdmin ? <Button variant="secondary" onClick={() => setEdit((x) => !x)} data-edit-group>{edit ? <X size={15} /> : <ImagePlus size={15} />} {edit ? 'Close edit' : 'Edit group'}</Button>
          : <Button variant="secondary" onClick={async () => { if (confirm(`Leave ${g.name}?`)) { await leaveGroup(code); toast('You left the group'); closeCtx() } }}><LogOut size={15} /> Leave</Button>}
      </div>
      {g.isAdmin && edit && <EditGroup g={g} onDone={() => setEdit(false)} />}
      {board && <SpaceTools board={board} className="mt-2" />}
      {g.me && (
        <div className="mt-4">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Your role</div>
          {g.isAdmin ? <Segmented className="mt-1.5" value={g.me.plays ? 'competitor' : 'admin'} onChange={(v) => act(() => setRole(code, g.me!.code, { plays: v === 'competitor' }), v === 'competitor' ? 'You’re competing' : 'You’re admin only')} options={[{ value: 'competitor', label: 'Admin + competitor' }, { value: 'admin', label: 'Admin only' }]} />
            : <p className="mt-1 text-[13px]">Competitor{g.me.admin ? ' · admin' : ''}</p>}
        </div>
      )}
      <div className="mt-4 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Members · {g.members.length}</div>
      <div className="mt-1 divide-y divide-border" data-members>
        {g.members.map((m) => { const isMe = m.code === tv.code; const pos = g.ranked.findIndex((x) => x.code === m.code) + 1; return (
          <div key={m.code} className="flex items-center gap-3 py-2.5" data-member={m.name}>
            <button type="button" className="relative" disabled={isMe} onClick={() => { if (!isMe) openSheet({ kind: 'person', code: m.code, ctx: { kind: 'group', code } }) }} aria-label={isMe ? 'You' : `Open ${m.name}`}>{m.share ? <PeerAvatar s={m.share} size={40} showTimer={false} /> : <ShareAvatar size={40} />}{pos > 0 && <RankBadge n={pos} size={17} className="absolute -bottom-1 -right-1" />}</button>
            <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-semibold">{isMe ? 'You' : m.name}</div><div className="text-[11.5px] text-muted-foreground">{m.creator ? 'Creator · ' : ''}{m.admin ? 'Admin' : 'Member'}{m.plays ? ' · competing' : ' · not competing'}</div></div>
            {g.isAdmin && !isMe && !m.creator && (<div className="flex gap-1.5">
              <button aria-label={m.admin ? 'Remove admin' : 'Make admin'} data-make-admin={m.name} onClick={() => act(() => setRole(code, m.code, { admin: !m.admin }), m.admin ? `${first(m.name)} is a member now` : `${first(m.name)} is an admin now`)} className="grid h-9 w-9 place-items-center rounded-full bg-secondary">{m.admin ? <ShieldOff size={15} /> : <Crown size={15} />}</button>
              <button aria-label="Remove from group" data-remove-member={m.name} onClick={() => { if (confirm(`Remove ${m.name} from ${g.name}?`)) void act(() => removeMember(code, m.code), `${first(m.name)} removed`) }} className="grid h-9 w-9 place-items-center rounded-full bg-[#e8423f]/12 text-[#e8423f]"><Trash2 size={15} /></button>
            </div>)}
          </div>) })}
      </div>
      {g.isAdmin && <Button variant="ghost" className="mt-2 w-full text-[#e8423f]" onClick={async () => { if (confirm(`Leave ${g.name}? Others keep the group.`)) { await leaveGroup(code); toast('You left the group'); closeCtx() } }}><LogOut size={15} /> Leave group</Button>}
    </div>
  )
}
function EditGroup({ g, onDone }: { g: GroupView; onDone: () => void }) {
  const [name, setName] = useState(g.name); const [desc, setDesc] = useState(g.desc); const [tier, setTier] = useState<Tier>(g.tier); const [icon, setIcon] = useState<GroupIcon>(g.icon); const [image, setImage] = useState<string | null>(g.image ?? null); const [busy, setBusy] = useState(false)
  return (
    <div className="mt-3 rounded-3xl bg-secondary/40 p-3" data-edit-form>
      <ImagePick value={image} icon={icon} onImage={setImage} onIcon={setIcon} />
      <Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} data-edit-name />
      <Label>Description</Label><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} maxLength={280} data-edit-desc />
      <Label>Tier</Label><TierPick value={tier} onChange={setTier} />
      <Button className="mt-3 w-full" variant="move" disabled={busy} data-edit-save onClick={async () => { setBusy(true); try { await updateGroup(g.code, { name, desc, tier, icon }, image !== (g.image ?? null) ? image : undefined); toast('Group updated'); onDone() } catch (e) { toast((e as Error).message) } finally { setBusy(false) } }}><Check size={16} /> Save</Button>
    </div>
  )
}
function FamilyPic({ image, name, size, owner }: { image?: string; name: string; size: number; owner?: boolean }) {
  const src = usePhotoSource(async (f) => { try { await setFamilyImage(await groupImage(f)); toast('Family photo updated') } catch (err) { toast((err as Error).message) } }, 'Family photo')
  const open = (e: React.MouseEvent) => { if (!image) return; e.stopPropagation(); openViewer([{ full: image, name, at: 'Family' }], 0, (e.currentTarget as HTMLElement).getBoundingClientRect()) }
  return (
    <span className="relative inline-flex shrink-0">
      {image ? <button type="button" data-family-image onClick={open} aria-label="Family photo"><img src={image} alt="" className="rounded-full object-cover" style={{ width: size, height: size }} /></button> : <img src={charSrc('family')} alt="" className="object-contain" style={{ width: size, height: size }} />}
      {owner && <button type="button" aria-label="Change family photo" data-family-image-pick onClick={(e) => { e.stopPropagation(); src.open() }} className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-secondary ring-1 ring-border"><Camera size={12} /></button>}
      {src.node}
    </span>
  )
}
function FamilyOptions() {
  const tv = useTogether(); const board = useBoards().find((b) => b.kind === 'family'); if (!tv.family) return null
  return (
    <div className="pb-2" data-family-options>
      <div className="mb-3 flex items-center gap-3"><FamilyPic image={tv.family.image} name={tv.family.name} size={64} owner={!!tv.family.owner} /><div><div className="text-[16px] font-bold">{tv.family.name}</div><div className="text-[12px] text-muted-foreground">{tv.family.owner ? 'You can change the family photo' : 'Family photo'}</div></div></div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => openCtx({ kind: 'invite', type: 'f', code: tv.family!.code })}><QrCode size={15} /> Invite</Button>
        <Button variant="secondary" onClick={() => { closeCtx(); go('together') }}><Shield size={15} /> Privacy</Button>
      </div>
      {board && <SpaceTools board={board} className="mt-2" />}
      <div className="mt-3 divide-y divide-border">{boardRows(board).map((r, i) => (
        <button key={r.code} onClick={() => { if (!r.me) { closeCtx(); openSheet({ kind: 'person', code: r.code, ctx: { kind: 'family', code: tv.family!.code } }) } }} className="flex w-full items-center gap-3 py-2.5 text-left">
          <div className="relative"><RowAvatar r={r} size={40} /><RankBadge n={i + 1} size={17} className="absolute -bottom-1 -right-1" /></div><span className="flex-1 text-[14px] font-semibold">{r.me ? 'You' : r.name}</span><span className="num text-[12px] text-muted-foreground">{pts(r)}</span></button>))}</div>
      <Button variant="ghost" className="mt-2 w-full text-[#e8423f]" onClick={async () => { if (confirm(`Leave ${tv.family?.name}?`)) { await leaveFamily(); toast('You left the family'); closeCtx() } }}><LogOut size={15} /> Leave family</Button>
    </div>
  )
}
function PartnerOptions() {
  const tv = useTogether(); const board = useBoards().find((b) => b.kind === 'couple'); const c = tv.couple; if (!c) return null
  return (
    <div className="pb-2" data-partner-options>
      <div className="flex items-center gap-3"><ShareAvatar s={c.partner ?? c.card} size={56} ring="var(--violet)" /><div className="flex-1"><b className="text-[16px]">{c.name ?? 'Partner'}</b><div className="text-[12px] text-muted-foreground">{c.status === 'active' ? 'Linked 💞' : c.status === 'left' ? 'Unlinked' : 'Waiting for them to accept…'}</div></div></div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {c.status === 'active' && <Button variant="secondary" onClick={() => { closeCtx(); openSheet({ kind: 'person', code: c.code, ctx: { kind: 'couple', code: c.code } }) }}>Profile & nudge</Button>}
        <Button variant="secondary" onClick={() => { closeCtx(); go('together') }}><Shield size={15} /> Privacy</Button>
      </div>
      {board && <SpaceTools board={board} className="mt-2" />}
      <Button variant="ghost" className="mt-2 w-full text-[#e8423f]" onClick={async () => { if (confirm(`Unlink ${c.name ?? 'your partner'}?`)) { await unlinkPartner(); toast('Partner removed'); closeCtx() } }}><UserMinus size={15} /> Remove partner</Button>
    </div>
  )
}

const TITLES: Record<NonNullable<CtxSheet>['kind'], string> = { add: 'Train together', create: 'New group', joinGroup: 'Join a group', joinFamily: 'Join a family', createFamily: 'Create a family', partner: 'Add partner', invite: 'Invite', group: 'Group', family: 'Family', partnerOpts: 'Partner' }
/** Host for every context sheet (render once). */
export function CtxSheets() {
  const s = useCtxSheet(); const g = useGroup(s?.kind === 'group' ? s.code : null)
  return (
    <Sheet open={!!s} onClose={closeCtx} title={s?.kind === 'group' ? (g?.isAdmin ? 'Manage group' : 'Group') : s ? TITLES[s.kind] : ''} tall={s?.kind === 'group' || s?.kind === 'create'}>
      {s?.kind === 'add' && <AddMenu />}
      {s?.kind === 'create' && <CreateGroupBody />}
      {s?.kind === 'joinGroup' && <div className="pb-2"><JoinForm type="g" initial={s.code} onJoined={() => closeCtx()} /></div>}
      {s?.kind === 'joinFamily' && <div className="pb-2"><JoinForm type="f" initial={s.code} onJoined={() => closeCtx()} /></div>}
      {s?.kind === 'createFamily' && <CreateFamilyBody />}
      {s?.kind === 'partner' && <div className="pb-2"><PartnerForm onDone={closeCtx} /></div>}
      {s?.kind === 'invite' && <InviteSheetBody type={s.type} code={s.code} />}
      {s?.kind === 'group' && <GroupOptions code={s.code} />}
      {s?.kind === 'family' && <FamilyOptions />}
      {s?.kind === 'partnerOpts' && <PartnerOptions />}
    </Sheet>
  )
}
