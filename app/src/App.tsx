import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Moon, Sun, RefreshCw, CloudOff, AlertCircle } from 'lucide-react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import { auth } from '@/lib/firebase'
import { store } from '@/lib/store'
import { useStoreVersion } from '@/lib/hooks'
import { toast, applyTheme, bindToast, getTheme, go, useProfile, useRoute } from '@/lib/app'
import AuthScreen from '@/screens/Auth'
import ClaimScreen from '@/screens/Claim'
import { bindSheets, type SheetState } from '@/lib/sheets'
import { checkLocalReminders, ensurePush } from '@/lib/push'
import { prettySyncId, validSyncId } from '@/lib/crypto'
import { Toast } from '@/components/ui'
import { Fx } from '@/components/fx'
import { IcToday, IcFood, IcTrain, IcProgress, IcMore } from '@/components/icons'
import { FoodSheet, BodyPhotoSheet, ScanSheet, WorkoutSheet } from '@/components/sheets'
import { ViewerHost } from '@/components/viewer'
import { Celebrate } from '@/components/celebrate'
import { StartTrainingSheet } from '@/components/training'
import Onboarding from '@/screens/Onboarding'
import Today from '@/screens/Today'
import Food from '@/screens/Food'
import Train from '@/screens/Train'
import Progress from '@/screens/Progress'
import More from '@/screens/More'
import Training from '@/screens/Training'
import SnapReview from '@/screens/SnapReview'
import Streaks from '@/screens/Streaks'
import Together from '@/screens/Together'
import Calendar from '@/screens/Calendar'
import Chat from '@/screens/Chat'
import Talk from '@/screens/Talk'
import Memories from '@/screens/Memories'
import Notifications from '@/screens/Notifications'
import { CoachNameSheet } from '@/components/coach-name'
import { Mascot } from '@/components/mascot'
import { bindTapHaptics, feedback } from '@/lib/feedback'
import { coachThread, coachReactions, coachMood, useCoachUnread } from '@/lib/coachchat'
import { PersonSheet } from '@/components/person-sheet'
import { CtxSheets } from '@/components/groups'
import { InviteConfirm, InviteOnboarding, captureInvite, readInvite, type Invite } from '@/screens/Invite'
import { PeerLive } from '@/components/peer-live'
import { sayHello } from '@/lib/account'
import { PENDING, importShared } from '@/lib/workouts'
import { startTogether } from '@/lib/together'
import { ensureMorning, refreshPatterns } from '@/lib/live'
import { signOut, deleting } from '@/lib/account'
import { cn } from '@/lib/utils'
import { K, today } from '@/lib/model'
import type { ActiveTraining } from '@/lib/training'

const NAV = [
  { path: 'today', label: 'Today', Icon: IcToday, color: 'var(--move)' },
  { path: 'food', label: 'Food', Icon: IcFood, color: 'var(--fuel)' },
  { path: 'train', label: 'Train', Icon: IcTrain, color: 'var(--train)' },
  { path: 'progress', label: 'Progress', Icon: IcProgress, color: 'var(--violet)' },
  { path: 'more', label: 'More', Icon: IcMore, color: 'var(--gold)' },
]
const MORE_PATHS = ['more', 'settings', 'together', 'calendar', 'talk', 'notifications']
/** Full-screen pages without the bottom nav (chat-style). */
const FULL: Record<string, React.ComponentType> = { dm: Chat, talk: Talk, memories: Memories }

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [ready, setReady] = useState(false)
  const [claimTick, setClaimTick] = useState(0)
  const [theme, setTheme] = useState(getTheme())
  const [toastMsg, setToast] = useState<string | null>(null)
  const [sheet, setSheet] = useState<SheetState>(null)
  const [forceOnboard, setForceOnboard] = useState(false)
  const [pendingW, setPendingW] = useState<string | null>(() => localStorage.getItem(PENDING))
  const [invite, setInvite] = useState<Invite | null>(() => readInvite())
  const [fullSetup, setFullSetup] = useState(false)
  const route = useRoute()
  useStoreVersion()
  const profile = useProfile()
  useEffect(() => { bindToast(setToast); bindSheets(setSheet); bindTapHaptics() }, [])
  // leaving a screen closes the person drawer (it is not tied to a route)
  useEffect(() => { const f = () => setSheet((s) => (s?.kind === 'person' ? null : s)); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => applyTheme(theme), [theme])

  // #/join/FIT-XXXX-XXXX-XXXX deep link (works on first load and while open)
  useEffect(() => {
    const handle = () => {
      const m = location.hash.match(/join\/([A-Za-z0-9-]+)/)
      if (m && validSyncId(m[1])) { localStorage.setItem('fc.pendingClaim', prettySyncId(m[1])); localStorage.setItem('fc.wantClaim', '1'); history.replaceState(null, '', location.pathname + '#/today'); window.dispatchEvent(new HashChangeEvent('hashchange')); setClaimTick((n) => n + 1) }
      if (location.hash.startsWith('#/claim')) { localStorage.setItem('fc.wantClaim', '1'); history.replaceState(null, '', location.pathname + '#/today'); setClaimTick((n) => n + 1) }
      // #/w/<recordId>~<secret>: a shared workout. Kept until the account is ready (after onboarding if needed), then imported.
      const w = location.hash.match(/^#\/w\/([^?&#]+)/)
      // #/g/<GRP-code> and #/f/<FAM-code>: group / family invites (link or QR). Kept until confirmed.
      const inv = captureInvite(); if (inv) { setInvite(inv); setFullSetup(false) }
      if (w) { localStorage.setItem(PENDING, decodeURIComponent(w[1])); history.replaceState(null, '', location.pathname + '#/train'); window.dispatchEvent(new HashChangeEvent('hashchange')); setPendingW(decodeURIComponent(w[1])) }
    }
    handle(); window.addEventListener('hashchange', handle); return () => window.removeEventListener('hashchange', handle)
  }, [])

  useEffect(() => onAuthStateChanged(auth, (u) => { setUser(u); document.documentElement.dataset.uid = u?.uid || ''; if (!u) setReady(true) }), [])
  const openSid = useCallback(async (_s: string) => { /* identity is the Firebase user */ }, [])
  useEffect(() => {
    if (!user) return
    let live = true
    setReady(false)
    store.open(user.uid).then(() => { if (live) setReady(true) }).catch((e) => { if (live) { store.status.error = (e as Error).message; setReady(true) } })
    return () => { live = false }
  }, [user?.uid])
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'hidden') void checkLocalReminders(store.get('profile')) }, 60_000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [route.path])
  // account deleted from another device: drop everything here too
  const deleted = !!store.get('account:deleted')
  useEffect(() => { if (deleted && !deleting) { sessionStorage.setItem('fc.deleted', '1'); void signOut() } }, [deleted])
  useEffect(() => { if (sessionStorage.getItem('fc.deleted')) { sessionStorage.removeItem('fc.deleted'); setTimeout(() => toast('Account deleted. You’re signed out.'), 600) } }, [])
  // first open of the day starts at home; learned routine refreshes once a day
  const synced = store.status.lastSync !== null
  useEffect(() => {
    if (!user || !ready || !synced || !profile?.onboarded) return
    const run = () => { void ensureMorning().then(() => refreshPatterns(store.get('profile'))) }
    run(); startTogether(); void sayHello(); const t = setInterval(run, 5 * 60_000); return () => clearInterval(t)
  }, [user, ready, synced, profile?.onboarded])
  // handle action query params from notifications / shortcuts
  useEffect(() => {
    if (route.q.get('add') === '1') setSheet({ kind: 'food' })
    if (route.q.get('photo') === '1') setSheet({ kind: 'photo' })
    if (route.q.get('train') === '1') setSheet({ kind: 'train' })
    if (route.path === 'gym') go('train')
    // notification engagement: the coach adds &n=<id> to every push url; log the open once per id on this device
    const n = route.q.get('n')
    if (n && store.has()) {
      const k = K.nack(today(), store.device); const cur = store.get<{ id: string; at: string; url: string }[]>(k) ?? []
      if (!cur.some((x) => x.id === n)) void store.put(k, [...cur, { id: n, at: new Date().toISOString(), url: route.path }].slice(-40))
    }
  }, [route.path, route.q.toString()])
  useEffect(() => { if (user && ready) void ensurePush() }, [user, ready])
  // the old Coach notes page lives inside the chat now
  useEffect(() => { if (route.path === 'coach') { history.replaceState(null, '', location.pathname + '#/talk'); window.dispatchEvent(new HashChangeEvent('hashchange')) } }, [route.path])
  // import a shared workout once the account exists and has finished onboarding
  useEffect(() => {
    if (!pendingW || !user || !ready || !synced || !profile?.onboarded) return
    let live = true
    importShared(pendingW).then(({ template, existed }) => { if (!live) return; localStorage.removeItem(PENDING); setPendingW(null); toast(existed ? `“${template.name}” is already in your workouts` : `“${template.name}” saved to your workouts`); go('train') })
      .catch((e) => { if (!live) return; localStorage.removeItem(PENDING); setPendingW(null); toast((e as Error).message) })
    return () => { live = false }
  }, [pendingW, user, ready, synced, profile?.onboarded])
  useEffect(() => { if (pendingW && (!user || !profile?.onboarded)) setTimeout(() => toast('Someone shared a workout with you. Sign in first and it’s saved to your account.'), 1200) }, [pendingW && !user])

  if (user === undefined || !ready) return <Splash />
  if (!user) return (<><AuthScreen onClaim={() => { localStorage.setItem('fc.wantClaim', '1'); setClaimTick((n) => n + 1) }} /><Toast msg={toastMsg} /><ViewerHost /><Celebrate /></>)
  if (user && !store.status.hydrated && store.status.lastSync === null) return <Splash />
  const claimSkip = localStorage.getItem(`fc.claimSkip.${user.uid}`)
  const wantClaim = !!localStorage.getItem('fc.wantClaim') || !!localStorage.getItem('fc.pendingClaim')
  void claimTick
  const needsOnboarding = forceOnboard || !profile?.onboarded
  if (!forceOnboard && (wantClaim || (needsOnboarding && !invite && !claimSkip))) return (<><ClaimScreen initial={localStorage.getItem('fc.pendingClaim') || ''} onDone={() => { localStorage.removeItem('fc.wantClaim'); localStorage.removeItem('fc.pendingClaim'); localStorage.setItem(`fc.claimSkip.${user.uid}`, '1'); setClaimTick((n) => n + 1) }} onSkip={() => { localStorage.removeItem('fc.wantClaim'); localStorage.removeItem('fc.pendingClaim'); localStorage.setItem(`fc.claimSkip.${user.uid}`, '1'); setClaimTick((n) => n + 1) }} /><Toast msg={toastMsg} /><ViewerHost /><Celebrate /></>)
  if (needsOnboarding && invite && !fullSetup) return (<><InviteOnboarding key={user.uid} inv={invite} sid={user.uid} onSid={openSid} onDone={() => setInvite(null)} onFull={() => setFullSetup(true)} /><Toast msg={toastMsg} /><ViewerHost /><Celebrate /></>)
  if (needsOnboarding) return (<><Onboarding key={user.uid} sid={user.uid} onSid={openSid} onDone={() => { setForceOnboard(false); go('today') }} /><Toast msg={toastMsg} /><ViewerHost /><Celebrate /></>)

  const training = store.get<ActiveTraining | null>(K.active)
  if (training?.id) return (<><Training key={training.id} /><Toast msg={toastMsg} /><ViewerHost /><Celebrate /></>)
  if (route.path === 'training') { go('train'); return <Splash /> }
  const active = MORE_PATHS.includes(route.path) ? 'more' : ({ gym: 'train', streaks: 'today', snaps: 'progress', pantry: 'food', budget: 'food' } as Record<string, string>)[route.path] ?? route.path
  const Screen = ({ today: Today, food: Food, train: Train, progress: Progress, snaps: SnapReview, streaks: Streaks, together: Together, calendar: Calendar, notifications: Notifications } as Record<string, unknown>)[route.path] as React.ComponentType<any> ?? More
  const st = store.status
  const Full = FULL[route.path]
  if (Full) return (<><Full /><PeerLive /><PersonSheet code={sheet?.kind === 'person' ? sheet.code : null} ctx={sheet?.kind === 'person' ? sheet.ctx : undefined} onClose={() => setSheet(null)} /><BodyPhotoSheet open={sheet?.kind === 'photo'} onClose={() => setSheet(null)} /><CoachNameSheet open={sheet?.kind === 'coachName'} onClose={() => setSheet(null)} /><FeedbackWatcher /><Toast msg={toastMsg} /><ViewerHost /><Celebrate /></>)

  return (
    <div className="min-h-dvh md:flex">
      {/* desktop side nav */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border px-4 py-6 md:flex">
        <div className="mb-8 flex items-center gap-3 px-2"><Fx name="app" size={38} /><div><div className="text-[15px] font-bold leading-tight">Fitness Coach</div><div className="text-[11.5px] text-muted-foreground">{profile?.name || 'Your plan'}</div></div></div>
        <nav className="space-y-1">
          {NAV.map(({ path, label, Icon, color }) => { const on = active === path; return (
            <button key={path} onClick={() => go(path)} className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] font-medium transition', on ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/60')}>
              <span style={{ color: on ? color : undefined }}><Icon size={22} active={on} /></span>{label}
            </button>) })}
        </nav>
        <div className="mt-auto space-y-2 px-2 text-[12px] text-muted-foreground">
          <SyncDot />
          <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="flex items-center gap-2 hover:text-foreground">{theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />} {theme === 'dark' ? 'Light' : 'Dark'} mode</button>
        </div>
      </aside>

      <main className="relative min-w-0 flex-1">
        {(!st.online || st.failedCount > 0 || store.outbox.length > 0) && (<div className="mx-auto flex max-w-xl justify-end px-4 pt-[max(10px,env(safe-area-inset-top))] md:hidden"><div className="glass rounded-full px-1.5 py-0.5 ring-1 ring-border"><SyncDot /></div></div>)}
        {st.error && st.error !== 'Offline, will retry' && <div className="pointer-events-none fixed inset-x-0 top-[max(8px,env(safe-area-inset-top))] z-30 flex justify-center md:hidden"><span className="rounded-full bg-[var(--gold)]/20 px-3 py-1 text-[11.5px] text-[var(--gold)] backdrop-blur">{st.error}</span></div>}
        <AnimatePresence mode="wait">
          <motion.div key={route.path} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="mx-auto max-w-3xl px-4 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))] md:px-8 md:pb-12 md:pt-6">
            <Screen path={route.path} onRerunSetup={() => setForceOnboard(true)} onSignOut={() => void signOut()} />
          </motion.div>
        </AnimatePresence>
      </main>

      {/* mobile bottom nav: a compact bar on the left, the coach (current mood, no label) as its own button on the right */}
      <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))] md:hidden">
        <div className="mx-auto flex max-w-md items-center gap-2.5">
        <div className="glass flex min-w-0 flex-1 items-stretch justify-between rounded-[26px] px-1 py-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.35)] ring-1 ring-border" data-nav>
          {NAV.map(({ path, label, Icon, color }) => { const on = active === path; return (
            <button key={path} onClick={() => go(path)} className="relative flex flex-1 flex-col items-center gap-0.5 rounded-[20px] py-1.5">
              {on && <motion.span layoutId="navpill" className="absolute inset-0 rounded-[20px] bg-foreground/[0.07]" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
              <span className="relative transition-transform" style={{ color: on ? color : 'var(--muted-foreground)', transform: on ? 'translateY(-1px) scale(1.08)' : undefined }}><Icon size={24} active={on} /></span>
              <span className={cn('relative text-[10px] font-semibold', on ? 'text-foreground' : 'text-muted-foreground')}>{label}</span>
            </button>) })}
        </div>
        <CoachFab />
        </div>
      </nav>
      <FeedbackWatcher />

      <FoodSheet open={sheet?.kind === 'food'} onClose={() => setSheet(null)} date={sheet?.kind === 'food' ? sheet.date : undefined} edit={sheet?.kind === 'food' ? sheet.edit : undefined} />
      <BodyPhotoSheet open={sheet?.kind === 'photo'} onClose={() => setSheet(null)} date={sheet?.kind === 'photo' ? sheet.date : undefined} />
      <ScanSheet open={sheet?.kind === 'scan'} onClose={() => setSheet(null)} />
      <WorkoutSheet open={sheet?.kind === 'workout'} onClose={() => setSheet(null)} session={sheet?.kind === 'workout' ? sheet.session : null} date={sheet?.kind === 'workout' ? sheet.date : undefined} />
      <StartTrainingSheet open={sheet?.kind === 'train'} today={sheet?.kind === 'train' && !!sheet.today} onClose={() => setSheet(null)} />
      <PersonSheet code={sheet?.kind === 'person' ? sheet.code : null} ctx={sheet?.kind === 'person' ? sheet.ctx : undefined} onClose={() => setSheet(null)} />
      <CoachNameSheet open={sheet?.kind === 'coachName'} onClose={() => setSheet(null)} />
      <CtxSheets />
      {invite && <InviteConfirm key={invite.t + invite.code} inv={invite} onClose={() => setInvite(null)} />}
      <PeerLive />
      <Toast msg={toastMsg} /><ViewerHost /><Celebrate />
    </div>
  )
}

/** Floating coach button beside the nav: the coach's current mood, nothing else. A small dot when he wrote. */
function CoachFab() {
  const unread = useCoachUnread(); const mood = coachMood()
  return (
    <motion.button whileTap={{ scale: 0.9 }} onClick={() => go('talk')} aria-label="Talk to your coach" data-coach-fab={mood}
      className="glass relative grid h-[62px] w-[62px] shrink-0 place-items-center rounded-full shadow-[0_10px_40px_rgba(0,0,0,0.35)] ring-1 ring-border">
      <motion.span key={mood} initial={{ scale: 0.6, rotate: -12 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 16 }} className="grid place-items-center"><Mascot mood={mood} size={52} className="mt-1" /></motion.span>
      {unread > 0 && <span className="absolute right-1 top-1 h-3.5 w-3.5 rounded-full bg-[var(--move)] ring-2 ring-background" data-coach-dot />}
    </motion.button>
  )
}
/** Sound + haptic when the coach writes or reacts while the app is open. */
function FeedbackWatcher() {
  useStoreVersion()
  const lastMsg = coachThread().filter((m) => m.from === 'coach').pop()?.at ?? ''; const lastReact = coachReactions().map((r) => r.at + r.r).sort().pop() ?? ''
  const [seen] = useState(() => ({ msg: lastMsg, react: lastReact, t0: Date.now() })); const warm = () => Date.now() - seen.t0 > 8000 // ignore the first sync after opening
  useEffect(() => { if (lastMsg > seen.msg) { seen.msg = lastMsg; if (warm()) feedback('receive') } }, [lastMsg])
  useEffect(() => { if (lastReact > seen.react) { seen.react = lastReact; if (warm()) feedback(lastReact.endsWith('dislike') ? 'dislike' : 'like') } }, [lastReact])
  return null
}
function SyncDot({ compact }: { compact?: boolean }) {
  useStoreVersion()
  const s = store.status
  const pending = store.outbox.length
  const failed = s.failedCount
  const label = failed > 0
    ? `${failed} failed`
    : !s.online
      ? (pending ? `Offline · ${pending}` : 'Offline')
      : s.syncing
        ? 'Syncing…'
        : pending
          ? `${pending} to sync`
          : s.lastSync
            ? 'Synced'
            : 'Connecting…'
  const onTap = () => {
    if (failed > 0) {
      toast(`Retrying ${failed} failed save${failed === 1 ? '' : 's'}…`)
      void store.retryFailed()
      return
    }
    if (!s.online) {
      toast(pending ? `Offline — ${pending} change${pending === 1 ? '' : 's'} saved on this device and queued to sync` : 'Offline — showing saved data')
      return
    }
    void store.sync()
  }
  return (
    <button onClick={onTap} data-sync-status={failed > 0 ? 'failed' : !s.online ? 'offline' : s.syncing ? 'syncing' : pending ? 'pending' : 'synced'}
      className={cn('flex items-center gap-1.5 rounded-full px-2 py-1 text-[12px] hover:bg-secondary', failed > 0 ? 'text-[var(--move)]' : 'text-muted-foreground')}>
      {failed > 0 ? <AlertCircle size={14} /> : !s.online ? <CloudOff size={14} /> : <RefreshCw size={13} className={cn(s.syncing && 'animate-spin')} />}
      {!compact && label}
      {compact && (failed > 0 || pending > 0) && <span className="num text-[11px]">{failed > 0 ? failed : pending}</span>}
    </button>
  )
}
function Splash() {
  return <div className="grid min-h-dvh place-items-center"><motion.div animate={{ scale: [1, 1.06, 1] }} transition={{ repeat: Infinity, duration: 1.6 }}><Fx name="app" size={84} /></motion.div></div>
}
