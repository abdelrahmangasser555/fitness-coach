import { openSheet } from '@/lib/sheets'
import { coachLabel } from '@/lib/utils'
// Couples & family settings: partner code, link / accept / unlink, family create / join / leave,
// per-mode privacy toggles, and naming your own AI coach.
import { useEffect, useState } from 'react'
import { ArrowLeft, Copy, LogOut, QrCode, Users } from 'lucide-react'
import { JoinForm } from '@/components/groups'
import { openCtx } from '@/lib/ctx'
import { store } from '@/lib/store'
import { K, type Profile } from '@/lib/model'
import { Button, Card, Input, SectionTitle, Segmented } from '@/components/ui'
import { Fx, type FxName } from '@/components/fx'
import { Char } from '@/components/char'
import { ShareAvatar, Toggle, RequestBanner } from '@/components/together'
import { go, toast, updateProfile, useProfile } from '@/lib/app'
import { createFamily, leaveFamily, linkPartner, privacyOf, setPrivacy, tick, unlinkPartner, useTogether, warmCode } from '@/lib/together'
import type { Privacy } from '@/lib/model'

const ROWS: [keyof Privacy, FxName, string, string][] = [
  ['streaks', 'flame', 'Streaks & weekly points', 'Gym, snap and food streaks, head-to-head'],
  ['gym', 'workout', 'Gym check-ins', 'Which days you trained'],
  ['food', 'food', 'Food', 'Today’s calories and meal names'],
  ['location', 'home', 'Live location status', 'Home / office / out, never GPS'],
  ['snaps', 'photo', 'Daily snaps', 'Your latest snap thumbnail'],
  ['weight', 'progress', 'Weight', 'Current weight and change since start'],
]

export default function Together() {
  const p = useProfile()!
  const tv = useTogether()
  const [code, setCode] = useState('')
  const [famName, setFamName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [coach, setCoach] = useState(p.coachName ?? '')
  useEffect(() => { void warmCode(); void tick() }, [])
  const copy = (s: string, what: string) => { navigator.clipboard?.writeText(s); toast(`${what} copied`) }
  const c = tv.couple
  return (
    <div>
      <div className="mt-2 flex items-center gap-2"><button onClick={() => go('today')} className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><ArrowLeft size={18} /></button><Fx name="link" size={40} /><h1 className="text-[26px] font-bold tracking-tight">Together</h1></div>
      <Card className="mt-3 flex items-center gap-2 overflow-hidden bg-gradient-to-br from-[var(--move)]/12 via-transparent to-[var(--violet)]/15">
        <Char name="couple" size={118} />
        <div className="min-w-0 flex-1">
          <div className="text-[16px] font-bold leading-tight">Train with your partner or your family</div>
          <div className="mt-1 text-[12.5px] text-muted-foreground">Share only what you choose. Your Sync ID is never shared.</div>
        </div>
      </Card>

      <SectionTitle sub="For your husband or wife only. It can’t open your data. Families and groups use invite links.">Your partner code</SectionTitle>
      <Card className="flex items-center gap-3">
        <div className="num flex-1 text-[22px] font-bold tracking-wider">{tv.code ?? '…'}</div>
        <Button size="sm" variant="secondary" onClick={() => tv.code && copy(tv.code, 'Partner code')}><Copy size={14} /> Copy</Button>
      </Card>

      <RequestBanner requests={tv.requests} />

      {!p.sex && (
        <Card className="mt-3" data-sex-needed>
          <div className="text-[14px] font-semibold">First, are you a man or a woman?</div>
          <div className="mt-0.5 text-[12.5px] text-muted-foreground">Couples mode links a husband and wife, and your partner sees the right figure for you.</div>
          <div className="mt-2.5"><Segmented value={p.sex} onChange={(v) => { updateProfile((x) => ({ ...x, sex: v as 'male' | 'female' })); setMsg(null) }} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} /></div>
        </Card>
      )}

      <SectionTitle sub="A husband and wife: one man and one woman">Couples mode</SectionTitle>
      {!c ? (
        <Card>
          <div className="flex items-center gap-3"><Fx name="vs" size={46} /><div className="text-[13px] text-muted-foreground">Enter your partner’s code (or their Sync ID). Today turns into a side-by-side board with a head-to-head for every streak.</div></div>
          <Input className="mt-3" value={code} onChange={(e) => { setCode(e.target.value); setMsg(null) }} placeholder="FC-XXXXX-XXXXX" autoCapitalize="characters" />
          {msg && <p className="mt-2 rounded-xl bg-secondary px-3 py-2 text-[12.5px]">{msg}</p>}
          <Button className="mt-3 w-full" variant="move" disabled={busy || !code.trim()} onClick={async () => { setBusy(true); try { const r = await linkPartner(code); setMsg(r.msg); if (r.ok) { toast(r.msg); setCode('') } } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) } }}><Fx name="link" size={22} className="-my-1" /> {busy ? 'Linking…' : 'Link partner'}</Button>
        </Card>
      ) : (
        <Card className="flex items-center gap-3">
          {c.status === 'active' ? <button onClick={() => openSheet({ kind: 'person', code: c.code })} aria-label={`Open ${c.name ?? 'partner'}`} data-open-person={c.name}><ShareAvatar s={c.partner ?? c.card ?? { sex: c.sex as 'male' | 'female' }} size={56} ring="var(--violet)" /></button>
            : <ShareAvatar s={c.partner ?? c.card ?? { sex: c.sex as 'male' | 'female' }} size={56} />}
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{c.name ?? 'Partner'}</div>
            <div className="text-[12.5px] text-muted-foreground">{c.status === 'active' ? 'Linked 💞 Today shows you side by side' : c.status === 'left' ? 'Your partner unlinked' : 'Waiting for them to accept…'}</div>
          </div>
          <Button size="sm" variant="secondary" onClick={async () => { if (confirm(`Unlink ${c.name ?? 'partner'}? They stop seeing your data right away.`)) { await unlinkPartner(); toast('Unlinked') } }}>{c.status === 'pending' ? 'Cancel' : 'Unlink'}</Button>
        </Card>
      )}
      <SectionTitle sub="What your partner can see">Partner privacy</SectionTitle>
      <Card className="divide-y divide-border py-1">
        {ROWS.map(([k, fx, l, h]) => <Toggle key={k} on={privacyOf(p, 'couple')[k]} onChange={(v) => setPrivacy('couple', k, v)} label={l} fx={fx} hint={h} />)}
      </Card>

      <SectionTitle sub="Several members, one avatar wheel on Today">Family mode</SectionTitle>
      {!tv.family ? (
        <Card>
          <div className="flex items-center gap-3"><Char name="family" size={96} still /><div className="text-[13px] text-muted-foreground">Create a family and share its code, or join one. Everyone keeps their own coach and their own privacy.</div></div>
          <div className="mt-3 flex gap-2"><Input value={famName} onChange={(e) => setFamName(e.target.value)} placeholder={`${p.name || 'Our'} family`} /><Button variant="train" onClick={async () => { setBusy(true); try { await createFamily(famName); toast('Family created 🎉'); const c = store.get<Profile>(K.profile)?.family?.code; if (c) openCtx({ kind: 'invite', type: 'f', code: c }) } catch (e) { toast((e as Error).message) } finally { setBusy(false) } }} disabled={busy}><Users size={16} /> Create</Button></div>
          <div className="mt-3"><JoinForm type="f" compact /></div>
        </Card>
      ) : (
        <Card>
          <div className="flex items-center justify-between"><div><div className="text-[16px] font-bold">{tv.family.name}</div><div className="text-[12px] text-muted-foreground">{tv.family.members.length} member{tv.family.members.length === 1 ? '' : 's'}</div></div>
            <Button size="sm" variant="secondary" onClick={() => openCtx({ kind: 'invite', type: 'f', code: tv.family!.code })} data-family-invite><QrCode size={14} /> Invite link</Button></div>
          <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto">
            {tv.family.members.map((m) => <div key={m.code} className="flex w-16 shrink-0 flex-col items-center"><ShareAvatar s={m} size={52} /><span className="mt-1 max-w-full truncate text-[11.5px]">{m.code === tv.code ? 'You' : m.name.split(' ')[0]}</span><span className="max-w-full truncate text-[10px] text-muted-foreground">{m.coachName ? coachLabel(m.coachName) : 'Coach —'}</span></div>)}
          </div>
          <Button size="sm" variant="ghost" className="mt-2" onClick={async () => { if (confirm(`Leave ${tv.family!.name}?`)) { await leaveFamily(); toast('You left the family') } }}><LogOut size={14} /> Leave family</Button>
        </Card>
      )}
      <SectionTitle sub="What your family can see">Family privacy</SectionTitle>
      <Card className="divide-y divide-border py-1">
        {ROWS.map(([k, fx, l, h]) => <Toggle key={k} on={privacyOf(p, 'family')[k]} onChange={(v) => setPrivacy('family', k, v)} label={l} fx={fx} hint={h} />)}
      </Card>

      <SectionTitle sub="Groups are bigger and looser: share less by default">Group privacy</SectionTitle>
      <Card className="divide-y divide-border py-1" data-group-privacy>
        {ROWS.map(([k, fx, l, h]) => <Toggle key={k} on={privacyOf(p, 'group')[k]} onChange={(v) => setPrivacy('group', k, v)} label={l} fx={fx} hint={h} />)}
      </Card>

      <SectionTitle sub="Shown on your coach’s notes and to your family">Name your AI coach</SectionTitle>
      <Card className="flex items-center gap-3">
        <Fx name="app" size={44} />
        <Input value={coach} onChange={(e) => setCoach(e.target.value)} placeholder="e.g. Captain Nour" maxLength={24} />
        <Button size="sm" variant="move" onClick={async () => { await updateProfile((x) => ({ ...x, coachName: coach.trim() || undefined })); void tick(true); toast(coach.trim() ? `Your coach is now ${coach.trim()}` : 'Coach name cleared') }}>Save</Button>
      </Card>
      <p className="mt-3 px-1 text-[11.5px] text-muted-foreground">Shared data is encrypted end to end with a key only you and the people you link can derive. Turning a toggle off removes that data from your next update (within a minute).</p>
    </div>
  )
}
