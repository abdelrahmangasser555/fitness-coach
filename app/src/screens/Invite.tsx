// Invite links: #/g/<GRP-code> (group) and #/f/<FAM-code> (family). Opened by tapping a link or scanning its QR.
// New or not-yet-onboarded people get a 3-field setup (name, sex, athletic background) and then confirm the group.
// People who are already set up just confirm.
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, X } from 'lucide-react'
import { Button, Input, Label, Segmented, Sheet } from '@/components/ui'
import { Char, charSrc } from '@/components/char'
import { GroupPic, TierEmblem } from '@/components/groups'
import { store } from '@/lib/store'
import { newSyncId } from '@/lib/crypto'
import { DEFAULT_PROFILE, K, type Profile } from '@/lib/model'
import { joinFamily, peekFamily } from '@/lib/together'
import { joinGroup, peekGroup, type GroupView } from '@/lib/groups'
import { setCtx } from '@/lib/ctx'
import { go, toast } from '@/lib/app'

export interface Invite { t: 'g' | 'f'; code: string }
export const INVITE_KEY = 'fc.invite'
export function readInvite(): Invite | null { try { return JSON.parse(localStorage.getItem(INVITE_KEY) || 'null') } catch { return null } }
export function clearInvite() { localStorage.removeItem(INVITE_KEY) }
/** Catch #/g/… and #/f/… links, park the invite until the person confirms, and move on to Today. */
export function captureInvite(): Invite | null {
  const m = location.hash.match(/^#\/(g|f)\/([A-Za-z0-9-]+)/); if (!m) return null
  const inv: Invite = { t: m[1] as 'g' | 'f', code: decodeURIComponent(m[2]) }
  localStorage.setItem(INVITE_KEY, JSON.stringify(inv))
  history.replaceState(null, '', location.pathname + '#/today'); window.dispatchEvent(new HashChangeEvent('hashchange'))
  return inv
}

type Peek = { name: string; count: number; g?: GroupView } | null | 'missing'
function usePeek(inv: Invite): Peek {
  const [p, setP] = useState<Peek>(null)
  useEffect(() => { let live = true
    ;(inv.t === 'g' ? peekGroup(inv.code).then((g) => (g ? { name: g.name, count: g.members.length, g } : 'missing' as const)) : peekFamily(inv.code).then((f) => (f ? { name: f.name, count: f.members.length } : 'missing' as const)))
      .then((x) => live && setP(x)).catch(() => live && setP('missing'))
    return () => { live = false } }, [inv.code, inv.t])
  return p
}
function PreviewCard({ inv, peek }: { inv: Invite; peek: Peek }) {
  if (peek === 'missing') return <div className="rounded-3xl bg-secondary/60 p-4 text-center text-[13.5px]" data-invite-missing>This invite doesn’t work anymore. Ask for a fresh link.</div>
  return (
    <div className="flex flex-col items-center rounded-[28px] bg-secondary/50 p-5 text-center" data-invite-preview={peek?.name ?? ''}>
      {!peek ? <div className="h-20 w-20 animate-pulse rounded-full bg-secondary" /> : peek.g ? <GroupPic g={peek.g} size={92} /> : <img src={charSrc('family')} className="h-24 w-24 object-contain" alt="" />}
      <div className="mt-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{inv.t === 'g' ? 'You’re invited to a group' : 'You’re invited to a family'}</div>
      <div className="mt-0.5 flex items-center gap-1.5 text-[22px] font-extrabold">{peek ? peek.name : 'Loading…'}{peek?.g && <TierEmblem tier={peek.g.tier} size={28} showLabel />}</div>
      {peek?.g?.desc && <p className="mt-1 max-w-xs text-[13px] text-muted-foreground">{peek.g.desc}</p>}
      {peek && <div className="mt-1 text-[12px] text-muted-foreground">{peek.count} member{peek.count === 1 ? '' : 's'} · ranked on verified streaks</div>}
    </div>
  )
}
async function doJoin(inv: Invite) {
  const r = inv.t === 'g' ? await joinGroup(inv.code) : await joinFamily(inv.code)
  if (r.ok) { setCtx(inv.t === 'g' ? 'g:' + ((r as { code?: string }).code ?? inv.code) : 'family'); clearInvite() }
  return r
}

/** Not set up yet: name, sex, background, then join. Creates the private Sync ID if there is none. */
export function InviteOnboarding({ inv, sid, onSid, onDone, onFull }: { inv: Invite; sid: string | null; onSid: (s: string) => Promise<void>; onDone: () => void; onFull: () => void }) {
  const peek = usePeek(inv); const existing = store.get<Profile>(K.profile)
  const [name, setName] = useState(existing?.name ?? ''); const [sex, setSex] = useState<'male' | 'female' | undefined>(existing?.sex); const [ath, setAth] = useState(existing?.athletic ?? '')
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null)
  const go2 = async () => {
    if (!name.trim()) { setMsg('Add your name first'); return } if (!sex) { setMsg('Pick male or female'); return }
    setBusy(true); setMsg(null)
    try {
      if (!sid) await onSid(newSyncId())
      const cur = store.get<Profile>(K.profile)
      await store.put(K.profile, { ...DEFAULT_PROFILE(), ...(cur || {}), name: name.trim(), sex, athletic: ath.trim() || undefined, onboarded: true, quick: true })
      const r = await doJoin(inv)
      if (!r.ok) { setMsg(r.msg); return }
      toast(r.msg); onDone(); go('today')
    } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(20px,env(safe-area-inset-top))]" data-invite-onboarding={inv.t}>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><PreviewCard inv={inv} peek={peek} /></motion.div>
      <div className="mt-4 flex items-end justify-between"><div><h1 className="text-[24px] font-bold leading-tight">Quick setup</h1><p className="text-[13px] text-muted-foreground">Three things and you’re in. The rest can wait.</p></div><Char name="wave" sex={sex} size={86} /></div>
      <Label>Your name</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Boody" data-quick-name />
      <Label>Sex</Label><Segmented value={sex} onChange={(v) => setSex(v)} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
      <Label hint="optional">Athletic background</Label><Input value={ath} onChange={(e) => setAth(e.target.value)} placeholder="e.g. Football until 18" data-quick-athletic />
      {msg && <p className="mt-3 rounded-xl bg-secondary px-3 py-2 text-[12.5px]" data-quick-msg>{msg}</p>}
      <div className="mt-auto pt-5">
        <Button size="lg" variant="move" className="w-full" disabled={busy || peek === 'missing' || !peek} onClick={go2} data-quick-join>{busy ? 'Joining…' : <>Join {peek && peek !== 'missing' ? peek.name : ''} <ArrowRight size={18} /></>}</Button>
        <p className="mt-2 text-center text-[11.5px] text-muted-foreground">You get a private Sync ID (Settings). Your coach fills in the rest of your plan later.</p>
        <Button size="sm" variant="ghost" className="mt-1 w-full" onClick={onFull} data-quick-full>I already have a Sync ID / full setup</Button>
      </div>
    </div>
  )
}
/** Already set up: confirm joining (sheet over the app). */
export function InviteConfirm({ inv, onClose }: { inv: Invite; onClose: () => void }) {
  const peek = usePeek(inv); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null)
  return (
    <Sheet open onClose={() => { clearInvite(); onClose() }} title={inv.t === 'g' ? 'Join group' : 'Join family'}>
      <div className="pb-2" data-invite-confirm={inv.t}>
        <PreviewCard inv={inv} peek={peek} />
        {msg && <p className="mt-3 rounded-xl bg-secondary px-3 py-2 text-[12.5px]" data-invite-msg>{msg}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => { clearInvite(); onClose() }}><X size={16} /> Not now</Button>
          <Button variant="move" disabled={busy || !peek || peek === 'missing'} data-invite-accept onClick={async () => { setBusy(true); try { const r = await doJoin(inv); if (r.ok) { toast(r.msg); onClose(); go('today') } else setMsg(r.msg) } finally { setBusy(false) } }}>{busy ? 'Joining…' : 'Join'}</Button>
        </div>
      </div>
    </Sheet>
  )
}
