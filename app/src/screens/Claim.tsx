// After the first sign-in, an old here.now account can be claimed with its Sync ID.
// The server checks the ID and copies the legacy data onto this login. here.now is left untouched.
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Button, Input } from '@/components/ui'
import { Char } from '@/components/char'
import { prettySyncId, validSyncId } from '@/lib/crypto'
import { idToken } from '@/lib/firebase'
import { store } from '@/lib/store'

export default function ClaimScreen({ initial, onDone, onSkip }: { initial?: string; onDone: () => void; onSkip?: () => void }) {
  const [code, setCode] = useState(initial || '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const submit = async () => {
    if (!validSyncId(code)) { setMsg('That Sync ID doesn’t look right. It looks like FIT-XXXX-XXXX-XXXX.'); return }
    setBusy(true); setMsg(null)
    try {
      const token = await idToken()
      const res = await fetch('/api/account/claim', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ syncId: prettySyncId(code) }) })
      const data = await res.json() as { error?: string; name?: string }
      if (!res.ok) { setMsg(data.error || 'Couldn’t find that Sync ID.'); return }
      localStorage.setItem(`fc.claimSkip.${store.syncId}`, '1')
      setMsg(data.name ? `Welcome back, ${data.name}. Your old data is here.` : 'Your old data is on this account now.')
      onDone()
    } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-[max(28px,env(safe-area-inset-top))]" data-claim>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex items-end justify-between">
        <div>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">Bring your old data</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">If you used Fitness Coach before sign-in, enter the Sync ID from your old phone. Photos, streaks, your partner and your groups come with you.</p>
        </div>
        <Char name="wave" size={120} />
      </motion.div>
      <Input autoFocus data-claim-sid placeholder="FIT-XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="num mt-6 text-center tracking-widest" />
      {msg && <p className="mt-3 rounded-xl bg-secondary px-3 py-2 text-[13px]" data-claim-msg>{msg}</p>}
      <Button size="lg" variant="move" className="mt-4 w-full" data-claim-submit disabled={busy} onClick={submit}>{busy ? 'Bringing it over…' : 'Use this Sync ID'}</Button>
      {onSkip && <Button size="md" variant="ghost" className="mt-2 w-full" data-claim-skip onClick={() => { localStorage.setItem(`fc.claimSkip.${store.syncId}`, '1'); onSkip() }}>I’m new here</Button>}
    </div>
  )
}
