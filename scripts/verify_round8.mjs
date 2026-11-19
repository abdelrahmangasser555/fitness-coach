// Round 8: Today mini rings + rings drawer, quick tiles, alone-user Today, Food week pager, Progress quests,
// location off by default, points viewable by every member, chat mute / disappearing / delete / reactions / reply, kiss icon.
// Runs against the local emulator stack (vite --mode emulator + dev-api + auth/firestore emulators):
//   APP=http://127.0.0.1:5288 API=http://127.0.0.1:8888 node scripts/verify_round8.mjs
// Runs against the local emulator stack (vite --mode emulator + dev-api + auth/firestore emulators):
//   APP=http://127.0.0.1:5288 node scripts/verify_round7.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.env.APP || 'http://127.0.0.1:5173'
const OUT = new URL('../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctxOpts = { viewport: { width: 390, height: 844 }, timezoneId: 'Africa/Cairo', deviceScaleFactor: 2, colorScheme: 'dark' }
const fails = []
const pages = []
const check = async (name, fn) => { try { await fn(); console.log('ok', name) } catch (e) { fails.push(name + ': ' + e.message.split('\n')[0]); console.error('FAIL', name, e.message.split('\n')[0]); if (process.env.DEBUG) for (const [i, p] of pages.entries()) await p.screenshot({ path: `/tmp/r8/fail-${name.slice(0, 12).replace(/\W/g, '_')}-${i}.png` }).catch(() => {}) } }
const shot = async (page, name, opts = {}) => { await page.waitForTimeout(450); await page.screenshot({ path: `${OUT}r8-${name}.png`, ...opts }); console.log('shot', name) }
const ev = (page, fn, arg) => page.evaluate(fn, arg)

async function signup(name, sex = 'Male') {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage(); pages.push(page)
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message))
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-auth]', { timeout: 30000 })
  await page.fill('[data-email]', `r8.${name.toLowerCase()}.${Date.now()}@example.com`)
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

/** Verified sessions, two verified meals with photos per day, verified snaps. Start date moved back a week. */
async function seed(page, { gymDays, homeDays, foodDays, snapDays }) {
  await ev(page, async (o) => {
    const { store } = await import('/src/lib/store.ts'); const { saveImage } = await import('/src/lib/hooks.ts')
    const pic = async (hue) => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d')
      const g = x.createLinearGradient(0, 0, 480, 360); g.addColorStop(0, `hsl(${hue},70%,55%)`); g.addColorStop(1, `hsl(${hue + 50},70%,30%)`); x.fillStyle = g; x.fillRect(0, 0, 480, 360)
      x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(240, 190, 110, 0, 7); x.fill(); x.fillStyle = `hsl(${hue + 20},80%,45%)`; x.beginPath(); x.arc(220, 170, 50, 0, 7); x.fill(); x.fillStyle = '#3a7d2c'; x.beginPath(); x.arc(290, 220, 38, 0, 7); x.fill()
      return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)) }
    const p = store.get('profile'); await store.put('profile', { ...p, startDate: '2026-11-12', gymDaysPerWeek: 3 })
    const kcal = (p.targets?.kcal || 2200)
    for (const d of o.gymDays) await store.put(`session:g${d}`, { id: `g${d}`, date: d, startedAt: d + 'T08:00:00Z', endedAt: d + 'T09:00:00Z', verified: true, place: 'gym', title: 'Upper', exercises: [] })
    for (const d of o.homeDays) await store.put(`session:h${d}`, { id: `h${d}`, date: d, startedAt: d + 'T08:00:00Z', endedAt: d + 'T09:00:00Z', verified: true, place: 'inside', title: 'Home', exercises: [] })
    let hue = 10
    for (const d of o.foodDays) {
      const meals = []
      for (const [t, f] of [['Chicken rice bowl', 0.45], ['Salmon salad', 0.42]]) { const m = await saveImage(await pic(hue += 47), 'meal', { date: d }); meals.push({ id: crypto.randomUUID(), title: t, kcal: Math.round(kcal * f), protein: 40, photo: m.id, verified: true, status: 'analysed', at: d + 'T12:00:00Z', time: d + (meals.length ? 'T19:00:00Z' : 'T12:00:00Z'), slot: meals.length ? 'dinner' : 'lunch', source: 'home' }) }
      await store.put(`day:${d}`, { meals })
    }
    for (const d of o.snapDays) { const m = await saveImage(await pic(hue += 33), 'body', { date: d, pose: 'front' }); await store.put(`body:${d}`, { date: d, photos: [m.id], verified: true }) }
    await store.sync()
  }, { gymDays, homeDays, foodDays, snapDays })
}
const tick = (page) => ev(page, async () => { const t = await import('/src/lib/together.ts'); await t.tick(true) })
const openCtx = (page, s) => ev(page, async (s) => (await import('/src/lib/ctx.ts')).openCtx(s), s)
const closeAll = async (page) => { for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120) } await openCtx(page, null); await ev(page, async () => (await import('/src/lib/sheets.ts')).openSheet(null)) }


const API = process.env.API || 'http://127.0.0.1:8888'
const T = '2026-11-19'
const A = await signup('Nour')
const B = await signup('Mariam', 'Female')
const C = await signup('Solo')
console.log('codes', A.code, B.code, C.code)

await check('seed', async () => {
  await seed(A.page, { gymDays: ['2026-11-15', '2026-11-17'], homeDays: [], foodDays: ['2026-11-08', '2026-11-11', '2026-11-13', '2026-11-16', '2026-11-18', T], snapDays: ['2026-11-18', T] })
  await seed(B.page, { gymDays: ['2026-11-16'], homeDays: [], foodDays: ['2026-11-18'], snapDays: [T] })
  await seed(C.page, { gymDays: ['2026-11-16', '2026-11-18'], homeDays: [], foodDays: ['2026-11-17', T], snapDays: ['2026-11-18'] })
  await ev(A.page, async () => { const { store } = await import('/src/lib/store.ts'); const p = store.get('profile'); await store.put('profile', { ...p, startDate: '2026-11-03' }); await store.sync() })
})

await check('partner link', async () => {
  let r = await ev(A.page, async (c) => (await import('/src/lib/together.ts')).linkPartner(c), B.code); if (!r.ok) throw new Error(r.msg)
  r = await ev(B.page, async (c) => (await import('/src/lib/together.ts')).linkPartner(c), A.code); if (!r.ok) throw new Error(r.msg)
  for (let i = 0; i < 3; i++) { await tick(B.page); await tick(A.page); await A.page.waitForTimeout(800) }
  await A.page.waitForFunction(async () => (await import('/src/lib/store.ts')).store.get('profile')?.couple?.status === 'active', null, { timeout: 20000 })
})

await check('location status is off by default (no LocationCard, no settings on)', async () => {
  const p = A.page; await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-primary-actions]')
  const on = await ev(p, async () => (await import('/src/lib/store.ts')).store.get('profile')?.locationOn)
  if (on) throw new Error('locationOn defaulted on')
  if (await p.getByText('Live status').count()) throw new Error('LocationCard visible')
  await p.goto(BASE + '/#/settings'); await p.waitForSelector('[data-location-setting=off]')
})

await check('Today: mini rings beside the avatar, no talk-coach, quick tiles under the primary actions', async () => {
  const p = A.page; await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-ctx-wheel] [data-mini-rings]')
  if (await p.locator('[data-action=talk-coach]').count()) throw new Error('talk to coach still on Today')
  if (await p.locator('text=This week’s fuel budget').count()) throw new Error('week budget still at the end of Today')
  const order = await ev(p, () => [...document.querySelectorAll('[data-quick]')].map((e) => e.getAttribute('data-quick')).join(','))
  if (order !== 'food,records,progress,streaks') throw new Error('tiles ' + order)
  // the tiles sit directly under Start training / Snap
  const next = await ev(p, () => document.querySelector('[data-primary-actions]').nextElementSibling?.hasAttribute('data-quick-actions'))
  if (!next) throw new Error('quick tiles not right under the primary actions')
  const lvl = await p.getAttribute('[data-level-tile]', 'data-level-tile'); if (!lvl) throw new Error('no level on the progress tile')
  await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, 'today-top', { clip: { x: 0, y: 0, width: 390, height: 520 } })
  await p.click('[data-quick=records]'); await p.waitForFunction(() => location.hash.startsWith('#/calendar'))
  await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-quick=progress]'); await p.click('[data-quick=progress]'); await p.waitForFunction(() => location.hash.startsWith('#/progress'))
})

await check('rings drawer: big rings, notes, week fuel budget, Add food log + Open Food', async () => {
  const p = A.page; await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-ctx-wheel] [data-mini-rings]')
  await p.locator('[data-mini-rings]').first().click(); await p.waitForSelector('[data-rings-drawer] [data-week-fuel]')
  if (!(await p.locator('[data-rings-drawer] [data-fuel-day]').count())) throw new Error('no week days')
  await p.locator('[data-rings-drawer]').evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await shot(p, 'rings-drawer')
  await p.click('[data-rings-add-food]'); await p.waitForTimeout(500)
  if (await p.locator('[data-rings-drawer]').count()) throw new Error('drawer stayed open')
  await closeAll(p)
  await p.locator('[data-mini-rings]').first().click(); await p.waitForSelector('[data-rings-open-food]'); await p.click('[data-rings-open-food]')
  await p.waitForFunction(() => location.hash.startsWith('#/food'))
})

await check('alone user: XP, targets and quests on Today', async () => {
  const p = C.page; await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-alone-today] [data-quests]')
  await p.waitForSelector('[data-alone-header] [data-mini-rings]')
  if (!(await p.locator('[data-alone-today] [data-xp-mini]').count())) throw new Error('no XP card')
  if ((await p.locator('[data-alone-today] [data-target]').count()) < 3) throw new Error('no targets')
  if ((await p.locator('[data-alone-today] [data-quest]').count()) !== 4) throw new Error('quests')
  await shot(p, 'today-alone')
})

await check('Food: week fill bars, swipe back a week, tap a day', async () => {
  const p = A.page; await p.goto(BASE + '/#/food'); await p.waitForSelector('[data-week-pager]')
  const cur = await p.getAttribute('[data-week-pager]', 'data-week-pager'); if (cur !== '2026-11-14') throw new Error('starts on ' + cur)
  await shot(p, 'food-week', { clip: { x: 0, y: 0, width: 390, height: 640 } })
  // swipe back (scroll the strip one page left)
  await p.locator('[data-week-pager] > div').first().evaluate((el) => el.scrollBy({ left: -el.clientWidth }))
  await p.waitForFunction(() => document.querySelector('[data-week-pager]').getAttribute('data-week-pager') === '2026-11-07', null, { timeout: 5000 })
  await p.locator('[data-fuel-day="2026-11-11"]').click()
  await p.waitForFunction(() => document.querySelector('[data-fuel-day="2026-11-11"]')?.hasAttribute('data-selected'))
  await p.waitForSelector('text=Chicken rice bowl')
  await shot(p, 'food-week-back', { clip: { x: 0, y: 0, width: 390, height: 640 } })
  await p.click('[data-week-next]'); await p.waitForFunction(() => document.querySelector('[data-week-pager]').getAttribute('data-week-pager') === '2026-11-14', null, { timeout: 5000 })
})

await check('Progress: Snap + Scan, quest rings with details, no "With your people"', async () => {
  const p = A.page; await p.goto(BASE + '/#/progress'); await p.waitForSelector('[data-progress-snap]'); await p.waitForSelector('[data-progress-scan]')
  if (await p.locator('text=With your people').count()) throw new Error('people boards still on Progress')
  await p.locator('[data-quests]').scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -260))
  await shot(p, 'progress-quests')
  await p.locator('[data-quests] [data-quest=snap]').click(); await p.waitForSelector('[data-quest-info=snap]')
  await shot(p, 'quest-info')
  await closeAll(p)
  await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, 'progress-top', { clip: { x: 0, y: 0, width: 390, height: 300 } })
})

await check('points system viewable from rankings and the person drawer', async () => {
  const p = B.page; await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-space-tool=rank]')
  await p.locator('[data-space-tool=rank]').last().click(); await p.waitForSelector('[data-ranking-drawer] [data-points-link]')
  await p.click('[data-ranking-drawer] [data-points-link]'); await p.waitForSelector('[data-points-drawer]')
  await closeAll(p)
  await ev(p, async (c) => (await import('/src/lib/sheets.ts')).openSheet({ kind: 'person', code: c }), A.code)
  await p.waitForSelector('[data-points-link]'); await closeAll(p)
})

// ---------- chat ----------
const dm = (P, code) => P.page.goto(BASE + '/#/dm?c=' + encodeURIComponent(code))
const send = async (P, text) => { await P.page.fill('[data-composer]', text); await P.page.click('[data-send]') }
const bubble = (page, text) => page.locator('[data-msg-id]', { hasText: text }).last()
const longPress = async (page, loc) => { await page.bringToFront(); const b = await loc.locator('[data-bubble], [data-kiss-msg], [data-nudge-msg]').first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up() }

await check('chat: kiss uses the kiss icon (menu, bubble)', async () => {
  await dm(A, B.code); await A.page.waitForSelector('[data-composer]')
  await A.page.click('[data-chat-menu]'); await A.page.waitForSelector('[data-menu-item="Send a kiss"] [data-currency-icon=kiss]')
  await A.page.click('[data-menu-item="Send a kiss"]'); await A.page.waitForSelector('[data-kiss-msg] [data-currency-icon=kiss]', { timeout: 15000 })
})

await check('chat: reactions by long-press, swipe to reply', async () => {
  await dm(B, A.code); await B.page.waitForSelector('[data-composer]')
  await send(B, 'Gym at 7 tomorrow?')
  await A.page.waitForSelector('text=Gym at 7 tomorrow?', { timeout: 20000 })
  await longPress(A.page, bubble(A.page, 'Gym at 7 tomorrow?'))
  await A.page.waitForSelector('[data-emoji-bar]')
  await shot(A.page, 'chat-actions')
  await A.page.click('[data-emoji="💪"]')
  await A.page.waitForSelector('[data-reaction="💪"]', { timeout: 15000 })
  await B.page.waitForSelector('[data-reaction="💪"]', { timeout: 20000 })
  // swipe right on the bubble to reply
  const bb = await bubble(A.page, 'Gym at 7 tomorrow?').locator('[data-bubble]').boundingBox()
  await A.page.mouse.move(bb.x + 20, bb.y + bb.height / 2); await A.page.mouse.down()
  for (let i = 1; i <= 8; i++) { await A.page.mouse.move(bb.x + 20 + i * 14, bb.y + bb.height / 2); await A.page.waitForTimeout(16) }
  await A.page.mouse.up()
  await A.page.waitForSelector('[data-reply-bar]')
  await send(A, 'Deal, 7 sharp 💪')
  await A.page.waitForSelector('[data-msg-id] [data-quote]', { timeout: 15000 })
  await B.page.waitForSelector('[data-msg-id] [data-quote]', { timeout: 20000 })
})

await check('chat: delete my own photo → the other sees "Deleted (time)", media removed', async () => {
  await ev(A.page, async (c) => {
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 240; const x = cv.getContext('2d'); x.fillStyle = '#e85d75'; x.fillRect(0, 0, 320, 240); x.fillStyle = '#fff'; x.font = 'bold 40px sans-serif'; x.fillText('PR day', 70, 135)
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9)); const bytes = new Uint8Array(await blob.arrayBuffer())
    await (await import('/src/lib/peers.ts')).sendMedia(c, { kind: 'image', bytes, mime: 'image/jpeg', w: 320, h: 240 }, 'New PR!')
  }, B.code)
  await A.page.waitForSelector('text=New PR!', { timeout: 15000 }); await B.page.waitForSelector('text=New PR!', { timeout: 20000 })
  // B cannot delete A's photo (no Delete in B's menu)
  await longPress(B.page, bubble(B.page, 'New PR!')); await B.page.waitForSelector('[data-emoji-bar]')
  if (await B.page.locator('[data-act=delete]').count()) throw new Error('delete offered on someone else’s message')
  await B.page.keyboard.press('Escape'); await B.page.waitForTimeout(300)
  await longPress(A.page, bubble(A.page, 'New PR!')); await A.page.click('[data-act=delete]')
  const resp = A.page.waitForResponse((r) => r.url().includes('/api/chat'))
  await A.page.click('[data-act=delete-confirm]')
  const r = await resp; const j = await r.json(); if (!r.ok() || !j.ok || j.media < 1) throw new Error('api/chat ' + r.status() + ' ' + JSON.stringify(j))
  await A.page.waitForSelector('text=You deleted this message', { timeout: 15000 })
  await B.page.waitForSelector('[data-deleted-msg]', { timeout: 20000 })
  const t = await B.page.locator('[data-deleted-msg]').last().innerText(); if (!/^Deleted \(\d\d:\d\d\)$/.test(t.trim())) throw new Error('placeholder text: ' + t)
  if (await B.page.locator('text=New PR!').count()) throw new Error('caption survived')
  await B.page.bringToFront(); await B.page.waitForTimeout(600); await B.page.waitForSelector('[data-kiss-overlay]', { state: 'detached', timeout: 10000 }).catch(() => {})
  await shot(B.page, 'chat')
})

await check('chat: mute stops push (server) and in-app notifications', async () => {
  await A.page.bringToFront()
  await A.page.click('[data-chat-menu]'); await A.page.waitForSelector('[data-menu-item="Mute"]')
  await shot(A.page, 'chat-settings')
  await A.page.click('[data-menu-item="Mute"]')
  await A.page.waitForFunction(async () => ((await import('/src/lib/store.ts')).store.get('profile')?.mutedThreads ?? []).length === 1, null, { timeout: 10000 })
  await ev(A.page, async () => (await import('/src/lib/store.ts')).store.sync())
  await A.page.waitForSelector('[data-muted-badge]')
  await send(B, 'Are you up?')
  await A.page.waitForSelector('text=Are you up?', { timeout: 20000 })
  // the push sender skips a muted recipient
  const res = await ev(B.page, async ({ api, c }) => {
    const { idToken } = await import('/src/lib/firebase.ts'); const { threadIdOf } = await import('/src/lib/peers.ts')
    const r = await fetch('/api/notify', { method: 'POST', headers: { authorization: `Bearer ${await idToken()}`, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'message', threadId: threadIdOf(c), title: 'x', body: 'y' }) })
    return r.json()
  }, { api: API, c: A.code })
  if (res.muted !== 1) throw new Error('notify ' + JSON.stringify(res))
  await A.page.goto(BASE + '/#/notifications'); await A.page.waitForTimeout(1500)
  if (await A.page.locator('text=Are you up?').count()) throw new Error('muted chat in notifications')
  await dm(A, B.code); await A.page.waitForSelector('[data-composer]')
})

await check('chat: disappearing messages (1 hour), expired ones vanish, memories stay', async () => {
  await A.page.bringToFront()
  await A.page.click('[data-chat-menu]'); await A.page.click('[data-menu-item="Disappearing messages"]'); await A.page.waitForSelector('[data-disappear-sheet]')
  await shot(A.page, 'disappear-sheet')
  await A.page.click('[data-disappear="3600"]')
  await A.page.waitForSelector('[data-event-msg]', { timeout: 15000 }); await A.page.waitForSelector('[data-disappear-note]')
  await B.page.waitForSelector('[data-disappear-note]', { timeout: 20000 })
  await ev(A.page, async (c) => (await import('/src/lib/peers.ts')).addMemory('dm:' + c, { date: '2026-11-19', title: 'First PR together', photos: [] }), B.code)
  await send(B, 'This one disappears')
  await A.page.waitForSelector('text=This one disappears', { timeout: 20000 })
  const exp = await ev(B.page, async (c) => { const { threadView } = await import('/src/lib/peers.ts'); return threadView(c).msgs.find((m) => m.text === 'This one disappears')?.exp }, A.code)
  if (!exp) throw new Error('no exp on a new message')
  // a message that already ran out: hidden right away, then the cron removes it
  await ev(B.page, async (c) => { const p = await import('/src/lib/peers.ts'); const t = await import('/src/lib/together.ts'); const sp = await p.dmSpace(c); const me = await t.getMyCode()
    const at = new Date(Date.now() - 7200_000).toISOString(); await t.putSpace(sp, 'm:zz-old', { id: 'zz-old', from: me, name: 'Mariam', kind: 'text', text: 'Old secret', at, exp: new Date(Date.now() - 3600_000).toISOString() }) }, A.code)
  await A.page.waitForTimeout(2500)
  if (await A.page.locator('text=Old secret').count()) throw new Error('expired message shown')
  const cron = await (await fetch(API + '/api/cron/remind?secret=dev-cron')).json()
  if (!(cron.expired?.removed >= 1)) throw new Error('cron ' + JSON.stringify(cron.expired))
  const mems = await ev(A.page, async (c) => (await import('/src/lib/peers.ts')).memoriesOf('dm:' + c).length, B.code)
  if (mems < 1) throw new Error('memory removed')
  await shot(A.page, 'chat-disappear')
})

await check('person sheet + notifications use the kiss icon', async () => {
  await ev(A.page, async (c) => (await import('/src/lib/sheets.ts')).openSheet({ kind: 'person', code: c }), B.code)
  await A.page.waitForSelector('[data-person-kiss] [data-currency-icon=kiss]'); await closeAll(A.page)
})

await browser.close()
if (fails.length) { console.error('\n' + fails.length + ' failed:\n' + fails.join('\n')); process.exit(1) }
console.log('\nall round 8 checks passed')
