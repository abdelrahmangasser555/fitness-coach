// "Enable notifications" prompt for the Today screen. Shows only while this device has no push subscription.
import { motion, AnimatePresence } from 'framer-motion'
import { Share } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card } from '@/components/ui'
import { Fx } from '@/components/fx'
import { enablePush, pushSupport } from '@/lib/push'
import { toast } from '@/lib/app'

type State = 'checking' | 'on' | 'off' | 'ios-install' | 'blocked' | 'unsupported'

async function detect(): Promise<State> {
  const s = pushSupport()
  if (s.ios && !s.standalone) return 'ios-install'
  if (!s.supported) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted') return 'off'
  try {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))])
    if (!reg) return 'off'
    return (await reg.pushManager.getSubscription()) ? 'on' : 'off'
  } catch { return 'off' }
}

export function NotifyCard() {
  const [st, setSt] = useState<State>('checking')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    const run = () => detect().then((v) => live && setSt(v))
    run()
    const onVis = () => document.visibilityState === 'visible' && run()
    document.addEventListener('visibilitychange', onVis)
    return () => { live = false; document.removeEventListener('visibilitychange', onVis) }
  }, [])
  const show = st === 'off' || st === 'ios-install' || st === 'blocked'
  const enable = async () => {
    setBusy(true)
    try {
      const r = await enablePush()
      if (r === 'ok') { toast('Notifications on ✓'); setSt('on') } else { toast(r); setSt(await detect()) }
    } finally { setBusy(false) }
  }
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div key="notify" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden">
          <Card className="mt-3 flex items-center gap-3 bg-gradient-to-br from-[var(--gold)]/14 to-transparent">
            <motion.div animate={{ rotate: [0, -12, 10, -6, 0] }} transition={{ duration: 1.1, repeat: Infinity, repeatDelay: 3.5 }} style={{ originY: 0.15 }}>
              <Fx name="bell" size={52} />
            </motion.div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{st === 'blocked' ? 'Notifications are blocked' : 'Enable notifications'}</div>
              <div className="text-[12.5px] text-muted-foreground">
                {st === 'ios-install' ? <>On iPhone, add the app to your Home Screen first: tap <Share size={12} className="inline -mt-0.5" /> Share → Add to Home Screen, then open it from there.</>
                  : st === 'blocked' ? 'Allow notifications for this site in your browser or phone settings, then come back.'
                  : 'Get your body-photo, meal and workout reminders.'}
              </div>
            </div>
            {st === 'off' && <Button size="sm" variant="train" disabled={busy} onClick={enable}>{busy ? 'Enabling…' : 'Enable'}</Button>}
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
