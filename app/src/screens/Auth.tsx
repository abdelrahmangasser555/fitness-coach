// Sign in and sign up. Same clay welcome as the rest of the app — not a stock Firebase form.
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Button, Input, Label } from '@/components/ui'
import { Char } from '@/components/char'
import { Fx } from '@/components/fx'
import { resetPassword, sendVerify, signInEmail, signInGoogle, signUpEmail } from '@/lib/auth'

export default function AuthScreen({ onClaim }: { onClaim: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [verify, setVerify] = useState(false)

  const submit = async () => {
    setMsg(null)
    if (!email.includes('@')) { setMsg('Enter the email you want to use.'); return }
    if (password.length < 6) { setMsg('Use at least 6 characters.'); return }
    setBusy(true)
    try {
      if (mode === 'signup') { await signUpEmail(email, password); setVerify(true) }
      else await signInEmail(email, password)
    } catch (e) { setMsg(friendly(e)) } finally { setBusy(false) }
  }

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between overflow-hidden px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-[max(36px,env(safe-area-inset-top))]" data-auth={mode}>
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full opacity-40 blur-3xl" style={{ background: 'radial-gradient(circle, var(--move) 0%, transparent 60%)' }} />
      <div className="pointer-events-none absolute -bottom-48 -right-24 h-[420px] w-[420px] rounded-full opacity-25 blur-3xl" style={{ background: 'radial-gradient(circle, var(--train) 0%, transparent 60%)' }} />
      <div />
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="relative flex w-full max-w-sm flex-col items-center text-center">
        <div className="flex items-end">
          <Char name="wave" sex="male" size={150} />
          <div className="-ml-8"><Char name="wave" sex="female" size={140} /></div>
        </div>
        <h1 className="mt-2 text-[32px] font-bold leading-tight tracking-tight">Fitness Coach</h1>
        <p className="mt-1 max-w-xs text-[15px] text-muted-foreground">Sign in to keep your food, training and people with you. Your coach is still here, insha Allah.</p>
        <div className="mt-5 w-full space-y-3 text-left">
          <Button size="lg" variant="secondary" className="w-full" data-google disabled={busy} onClick={async () => { setBusy(true); setMsg(null); try { await signInGoogle() } catch (e) { setMsg(friendly(e)) } finally { setBusy(false) } }}>
            <Fx name="app" size={22} /> Continue with Google
          </Button>
          <div className="flex items-center gap-3 text-[12px] text-muted-foreground"><span className="h-px flex-1 bg-border" />or email<span className="h-px flex-1 bg-border" /></div>
          <Label>Email</Label>
          <Input type="email" autoComplete="email" data-email value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
          <Label>Password</Label>
          <Input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} data-password value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
          {msg && <p className="rounded-xl bg-secondary px-3 py-2 text-[13px] text-foreground" data-auth-error>{msg}</p>}
          <Button size="lg" variant="move" className="w-full" data-submit disabled={busy} onClick={submit}>{busy ? 'One moment…' : mode === 'signup' ? 'Create account' : 'Sign in'}</Button>
          <div className="flex items-center justify-between text-[13px]">
            <button className="font-semibold text-muted-foreground" data-toggle onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setMsg(null) }}>{mode === 'signup' ? 'I already have an account' : 'Create an account'}</button>
            <button className="font-semibold text-muted-foreground" data-forgot onClick={async () => { if (!email.includes('@')) { setMsg('Enter your email first.'); return } try { await resetPassword(email); setMsg('Password reset sent. Check your inbox.') } catch (e) { setMsg(friendly(e)) } }}>Forgot password</button>
          </div>
          {verify && <button className="w-full text-center text-[13px] font-semibold text-[var(--train)]" data-verify onClick={async () => { try { await sendVerify(); setMsg('Verification email sent.') } catch (e) { setMsg(friendly(e)) } }}>Send a verification email</button>}
        </div>
      </motion.div>
      <button className="relative mt-6 text-[13px] font-semibold text-muted-foreground" data-claim-open onClick={onClaim}>I have an old Sync ID</button>
    </div>
  )
}

function friendly(e: unknown) {
  const code = (e as { code?: string }).code || ''
  if (code.includes('email-already-in-use')) return 'That email already has an account. Sign in instead.'
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) return 'That email or password doesn’t match.'
  if (code.includes('invalid-email')) return 'That email doesn’t look right.'
  if (code.includes('weak-password')) return 'Use at least 6 characters.'
  if (code.includes('too-many-requests')) return 'Too many tries. Wait a minute and try again.'
  return (e as Error).message || 'Something went wrong. Try again.'
}
