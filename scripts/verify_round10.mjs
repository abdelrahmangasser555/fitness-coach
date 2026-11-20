// Round 10: typing indicator, chat presence (no push / banners from the open chat), chat deep links (push,
// service worker, in-app banner), live coach updates, Today without the static meals section.
//   APP=http://127.0.0.1:5288 node scripts/verify_round10.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.env.APP || 'http://127.0.0.1:5173'
const OUT = new URL('../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctxOpts = { permissions: ['notifications'], viewport: { width: 390, height: 844 }, timezoneId: 'Africa/Cairo', deviceScaleFactor: 2, colorScheme: 'dark' }
const fails = []
const pages = []
const check = async (name, fn) => { try { await fn(); console.log('ok', name) } catch (e) { fails.push(name + ': ' + e.message.split('\n')[0]); console.error('FAIL', name, e.message.split('\n')[0]); if (process.env.DEBUG) for (const [i, p] of pages.entries()) await p.screenshot({ path: `/tmp/r10/fail-${name.slice(0, 12).replace(/\W/g, '_')}-${i}.png` }).catch(() => {}) } }
const shot = async (page, name, opts = {}) => { await page.waitForTimeout(450); await page.screenshot({ path: `${OUT}r10-${name}.png`, ...opts }); console.log('shot', name) }
const ev = (page, fn, arg) => page.evaluate(fn, arg)

async function signup(name, sex = 'Male') {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage(); pages.push(page)
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message))
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-auth]', { timeout: 30000 })
  await page.fill('[data-email]', `r10.${name.toLowerCase()}.${Date.now()}@example.com`)
  await page.fill('[data-password]', 'secret12')
  await page.click('[data-submit]')
  await page.waitForSelector('[data-claim]', { timeout: 30000 })
  await page.click('[data-claim-skip]')
  await page.getByPlaceholder('e.g. Gasser').fill(name)
  await page.getByRole('button', { name: sex, exact: true }).first().click()
  for (let i = 0; i < 9; i++) { await page.getByRole('button', { name: 'Continue' }).click(); await page.waitForTimeout(120) }
  await page.getByRole('button', { name: 'Start training' }).click()
  await page.waitForSelector('[data-nav]', { timeout: 30000 })
  // hold the celebration queue so streak / level-up moments don't cover the sheets under test
  await ev(page, async () => (await import('/src/lib/popup.ts')).enqueuePopup(() => {}))
  const code = await ev(page, async () => (await import('/src/lib/together.ts')).getMyCode())
  return { ctx, page, code, name }
}

const tick = (page) => ev(page, async () => { const t = await import('/src/lib/together.ts'); await t.tick(true) })
const openCtx = (page, s) => ev(page, async (s) => (await import('/src/lib/ctx.ts')).openCtx(s), s)
const closeAll = async (page) => { for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120) } await openCtx(page, null); await ev(page, async () => (await import('/src/lib/sheets.ts')).openSheet(null)) }




const API = process.env.API || 'http://127.0.0.1:8888'
const A = await signup('Nour')
const B = await signup('Mariam', 'Female')
await check('partner link', async () => {
  await tick(A.page); await tick(B.page); await A.page.waitForTimeout(1500)
  let r = await ev(A.page, async (c) => (await import('/src/lib/together.ts')).linkPartner(c), B.code); if (!r.ok) throw new Error(r.msg)
  r = await ev(B.page, async (c) => (await import('/src/lib/together.ts')).linkPartner(c), A.code); if (!r.ok) throw new Error(r.msg)
  for (let i = 0; i < 3; i++) { await tick(B.page); await tick(A.page); await A.page.waitForTimeout(800) }
})
const dm = (P, code) => P.page.goto(BASE + '/#/dm?c=' + encodeURIComponent(code))
const notifyCalls = []
A.page.on('request', (r) => { if (r.url().includes('/api/notify') && r.method() === 'POST') notifyCalls.push(JSON.parse(r.postData() || '{}')) })

await check('Today: no static meals section', async () => {
  const p = A.page; await p.bringToFront(); await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-primary-actions]')
  await p.waitForTimeout(800)
  if (await p.locator('text=Today’s meals').count()) throw new Error('meals section still on Today')
})

await check('typing: the other person sees "typing…" in the header and a typing bubble, gone after sending', async () => {
  await dm(A, B.code); await A.page.waitForSelector('[data-composer]')
  await dm(B, A.code); await B.page.waitForSelector('[data-composer]')
  await A.page.bringToFront(); await A.page.locator('[data-composer]').pressSequentially('On my way to the gym', { delay: 60 })
  await B.page.waitForTimeout(1500)
  await B.page.waitForSelector('[data-typing]', { timeout: 15000 }); await B.page.waitForSelector('[data-typing-bubble]')
  await B.page.bringToFront(); await shot(B.page, 'typing')
  await A.page.bringToFront(); await A.page.click('[data-send]')
  await B.page.waitForSelector('text=On my way to the gym', { timeout: 15000 })
  await B.page.waitForSelector('[data-typing]', { state: 'detached', timeout: 10000 })
  // typing stops on its own after a pause (no send)
  await A.page.locator('[data-composer]').pressSequentially('hmm', { delay: 50 })
  await B.page.waitForSelector('[data-typing]', { timeout: 15000 })
  await B.page.waitForSelector('[data-typing]', { state: 'detached', timeout: 15000 })
  await A.page.fill('[data-composer]', '')
})

await check('push deep link: a message push opens that chat', async () => {
  const last = notifyCalls.filter((b) => b.type === 'message').pop()
  if (!last) throw new Error('no /api/notify call seen')
  if (last.url !== '#/dm?c=' + encodeURIComponent(A.code)) throw new Error('push url ' + last.url)
})

await check('no push to someone who has the chat open; push again once they leave', async () => {
  const call = () => ev(A.page, async (c) => { const { idToken } = await import('/src/lib/firebase.ts'); const { threadIdOf } = await import('/src/lib/peers.ts')
    const r = await fetch('/api/notify', { method: 'POST', headers: { authorization: `Bearer ${await idToken()}`, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'message', threadId: threadIdOf(c), title: 'x', body: 'y', url: '#/dm?c=x' }) }); return r.json() }, B.code)
  let r = await call(); if (r.active !== 1) throw new Error('viewing not detected ' + JSON.stringify(r))
  await B.page.bringToFront(); await B.page.goto(BASE + '/#/today'); await B.page.waitForSelector('[data-nav]'); await B.page.waitForTimeout(2500)
  r = await call(); if (r.active !== 0) throw new Error('still counted as viewing after leaving ' + JSON.stringify(r))
})

await check('in-app: no banner inside the chat; a banner elsewhere opens the chat when tapped', async () => {
  // B inside the chat: A's message shows in the thread, no banner
  await dm(B, A.code); await B.page.waitForSelector('[data-composer]'); await B.page.waitForTimeout(1200)
  await A.page.bringToFront(); await A.page.fill('[data-composer]', 'Are you coming?'); await A.page.click('[data-send]')
  await B.page.bringToFront(); await B.page.waitForSelector('text=Are you coming?', { timeout: 15000 }); await B.page.waitForTimeout(1500)
  if (await B.page.locator('[data-toast]').count()) throw new Error('banner shown inside the chat')
  // B on Today: banner, tap → right inside the chat
  await B.page.goto(BASE + '/#/today'); await B.page.waitForSelector('[data-nav]'); await B.page.waitForTimeout(1500)
  await A.page.bringToFront(); await A.page.fill('[data-composer]', 'Leaving in 5'); await A.page.click('[data-send]')
  await B.page.bringToFront(); await B.page.waitForSelector('[data-toast][data-toast-action]', { timeout: 20000 })
  await shot(B.page, 'banner', { clip: { x: 0, y: 0, width: 390, height: 200 } })
  await B.page.click('[data-toast]')
  await B.page.waitForFunction((c) => location.hash === '#/dm?c=' + encodeURIComponent(c), A.code, { timeout: 5000 })
  await B.page.waitForSelector('text=Leaving in 5')
})

await check('service worker: tapping a message notification routes into the chat; no notification while that chat is on screen', async () => {
  const p = B.page; await p.bringToFront(); await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-nav]')
  await p.evaluate(() => navigator.serviceWorker.ready)
  const sw = B.ctx.serviceWorkers()[0] || await B.ctx.waitForEvent('serviceworker')
  const url = '#/dm?c=' + encodeURIComponent(A.code)
  // click → the open window goes to the chat
  await sw.evaluate(async (u) => { await self.registration.showNotification('Nour', { data: { url: u }, tag: 'r10-click' }); const [n] = await self.registration.getNotifications({ tag: 'r10-click' }); try { self.dispatchEvent(new NotificationEvent('notificationclick', { notification: n })) } catch (e) { /* synthetic event: waitUntil throws, the routing promise still runs */ } }, url)
  await p.waitForFunction((u) => location.hash === u, url, { timeout: 8000 }); await p.waitForSelector('[data-composer]')
  // a push for this chat while it is visible → nothing shown; for another chat → shown
  const pushed = await sw.evaluate(async ([u]) => {
    const fire = (url, tag) => { try { self.dispatchEvent(new PushEvent('push', { data: JSON.stringify({ data: { title: 'Nour', body: 'hi', url, tag } }) })) } catch (e) { /* see above */ } }
    for (const n of await self.registration.getNotifications()) n.close()
    fire(u, 'r10-same'); fire('#/dm?c=FC-OTHER-CODE', 'r10-other')
    await new Promise((r) => setTimeout(r, 1200))
    return (await self.registration.getNotifications()).map((n) => n.tag)
  }, [url])
  if (pushed.includes('r10-same')) throw new Error('notified while the chat is open ' + JSON.stringify(await sw.evaluate(async () => ({ cl: (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).map((c) => [c.url, c.visibilityState, c.focused]) }))))
  if (!pushed.includes('r10-other')) throw new Error('other chat not notified ' + JSON.stringify(pushed))
})

await check('coach updates land live: meal verified by the coach shows without a reload, and on the partner card', async () => {
  const p = A.page; await p.bringToFront(); await p.goto(BASE + '/#/food'); await p.waitForSelector('[data-week-fuel]')
  const T = await ev(p, async () => (await import('/src/lib/model.ts')).today())
  const id = 'r10meal'
  await ev(p, async ([T, id]) => { const { store } = await import('/src/lib/store.ts'); const d = store.get('day:' + T) ?? {}
    await store.put('day:' + T, { ...d, meals: [...(d.meals ?? []), { id, title: 'Koshary', kcal: 0, protein: 0, verified: false, status: 'pending', at: T + 'T11:00:00Z', time: T + 'T13:00:00', slot: 'lunch', source: 'out' }] }); await store.sync() }, [T, id])
  await p.waitForSelector('text=Koshary')
  await shot(p, 'coach-before', { clip: { x: 0, y: 0, width: 390, height: 844 } })
  const uid = await ev(p, async () => (await import('/src/lib/firebase.ts')).auth.currentUser.uid)
  const r = await fetch(API + '/api/coach/verify', { method: 'POST', headers: { authorization: 'Bearer dev-coach-token', 'content-type': 'application/json' }, body: JSON.stringify({ user: uid.slice(0, 8), args: [id, JSON.stringify({ kcal: 812, protein: 31, carbs: 120, fat: 20, coachNote: 'Solid lunch, add a salad next time' })] }) })
  const j = await r.json(); if (!j.ok) throw new Error('coach verify ' + JSON.stringify(j))
  await p.waitForFunction(([T, id]) => import('/src/lib/store.ts').then(({ store }) => store.get('day:' + T)?.meals?.find((m) => m.id === id)?.verified === true), [T, id], { timeout: 10000 })
  await p.waitForSelector('text=812', { timeout: 10000 })
  await shot(p, 'coach-live')
  // the partner card (B) reads A's share; the server refreshed it after the coach action
  await B.page.bringToFront(); await B.page.goto(BASE + '/#/today'); await B.page.waitForSelector('[data-nav]')
  await B.page.waitForFunction(() => /\b812\b/.test(document.body.innerText), null, { timeout: 20000 })
})

await check('a refused write no longer freezes a key or blocks later saves', async () => {
  const p = A.page; await p.bringToFront()
  const res = await ev(p, async () => {
    const { store } = await import('/src/lib/store.ts')
    const orig = store.write.bind(store)
    // the server refuses the first write of this key (as rules would); everything else goes through
    store.write = async (k, v) => { if (k === 'r10:refused') { store.write = orig; throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }) } return orig(k, v) }
    await store.put('r10:refused', { n: 1 })
    await store.put('r10:after', { n: 2 }); await store.sync()
    await new Promise((r) => setTimeout(r, 800))
    return { refused: store.get('r10:refused') ?? null, after: store.get('r10:after'), outbox: store.outbox.length }
  })
  if (res.outbox !== 0 || res.refused !== null || res.after?.n !== 2) throw new Error(JSON.stringify(res))
})

console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join('\n') : '\nall round 10 checks passed')
await browser.close(); process.exit(fails.length ? 1 : 0)
