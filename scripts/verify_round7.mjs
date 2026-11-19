// Round 7: points system drawer (wheels), admin-only group points, family points by a member, member drawer
// (nudge, chat, points log, privacy-gated pictures), ranking drawer, Progress XP + Level, the two logos.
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
const check = async (name, fn) => { try { await fn(); console.log('ok', name) } catch (e) { fails.push(name + ': ' + e.message.split('\n')[0]); console.error('FAIL', name, e.message.split('\n')[0]); if (process.env.DEBUG) for (const [i, p] of pages.entries()) await p.screenshot({ path: `/tmp/r7emu/fail-${name.slice(0, 12).replace(/\W/g, '_')}-${i}.png` }).catch(() => {}) } }
const shot = async (page, name, opts = {}) => { await page.waitForTimeout(450); await page.screenshot({ path: `${OUT}r7-${name}.png`, ...opts }); console.log('shot', name) }
const ev = (page, fn, arg) => page.evaluate(fn, arg)

async function signup(name) {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage(); pages.push(page)
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message))
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-auth]', { timeout: 30000 })
  await page.fill('[data-email]', `r7.${name.toLowerCase()}.${Date.now()}@example.com`)
  await page.fill('[data-password]', 'secret12')
  await page.click('[data-submit]')
  await page.waitForSelector('[data-claim]', { timeout: 30000 })
  await page.click('[data-claim-skip]')
  await page.getByPlaceholder('e.g. Gasser').fill(name)
  await page.getByRole('button', { name: 'Male', exact: true }).first().click()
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
      for (const [t, f] of [['Chicken rice bowl', 0.45], ['Salmon salad', 0.42]]) { const m = await saveImage(await pic(hue += 47), 'meal', { date: d }); meals.push({ id: crypto.randomUUID(), title: t, kcal: Math.round(kcal * f), protein: 40, photo: m.id, verified: true, status: 'analysed', at: d + 'T12:00:00Z' }) }
      await store.put(`day:${d}`, { meals })
    }
    for (const d of o.snapDays) { const m = await saveImage(await pic(hue += 33), 'body', { date: d, pose: 'front' }); await store.put(`body:${d}`, { date: d, photos: [m.id], verified: true }) }
    await store.sync()
  }, { gymDays, homeDays, foodDays, snapDays })
}
const tick = (page) => ev(page, async () => { const t = await import('/src/lib/together.ts'); await t.tick(true) })
const openCtx = (page, s) => ev(page, async (s) => (await import('/src/lib/ctx.ts')).openCtx(s), s)
const closeAll = async (page) => { for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120) } await openCtx(page, null); await ev(page, async () => (await import('/src/lib/sheets.ts')).openSheet(null)) }

const A = await signup('Nour')
const B = await signup('Omar')
console.log('codes', A.code, B.code)

await check('seed', async () => {
  await seed(B.page, { gymDays: ['2026-11-14', '2026-11-15', '2026-11-16', '2026-11-18'], homeDays: ['2026-11-17'], foodDays: ['2026-11-16', '2026-11-17', '2026-11-18'], snapDays: ['2026-11-17', '2026-11-18', '2026-11-19'] })
  await seed(A.page, { gymDays: ['2026-11-15', '2026-11-17'], homeDays: [], foodDays: ['2026-11-18'], snapDays: ['2026-11-19'] })
})

let G = ''
await check('create group with a custom points system (wheels)', async () => {
  const p = A.page
  await openCtx(p, { kind: 'create' })
  await p.waitForSelector('[data-create-group]')
  await p.fill('[data-group-name]', 'Iron Squad')
  await p.click('[data-points-preview]')
  await p.waitForSelector('[data-points-drawer=edit]')
  for (let i = 0; i < 3; i++) await p.click('[data-wheel-plus=trainOut]')
  await p.click('[data-wheel-minus=snapDay]')
  for (let i = 0; i < 2; i++) await p.click('[data-wheel-minus=snapDay]')
  const v = await p.getAttribute('[data-wheel=trainOut]', 'data-value'); if (v !== '8') throw new Error('trainOut ' + v)
  await p.locator('[data-points-drawer]').evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await shot(p, 'points-wheel-drawer')
  await p.locator('[data-point-item=streak3]').scrollIntoViewIfNeeded()
  await p.locator('[data-streak3-mode] button', { hasText: 'Outside only' }).click()
  await p.click('[data-wheel-info=streak3]'); await p.waitForSelector('[data-wheel-desc=streak3]')
  await shot(p, 'points-wheel-info')
  await p.click('[data-wheel-desc=streak3]')
  await p.click('[data-points-save]')
  await p.waitForSelector('[data-points-drawer]', { state: 'detached' })
  await p.click('[data-create-group-submit]')
  await p.waitForFunction(() => (localStorage.getItem('fc.ctx') || '').startsWith('g:'), null, { timeout: 20000 })
  G = (await ev(p, () => localStorage.getItem('fc.ctx'))).slice(2)
  await closeAll(p)
})
console.log('group', G)

await check('B joins; group points are admin-only (view mode for a member)', async () => {
  const r = await ev(B.page, async (c) => (await import('/src/lib/groups.ts')).joinGroup(c), G); if (!r.ok) throw new Error(r.msg)
  await tick(B.page); await tick(A.page)
  await B.page.waitForTimeout(1500)
  await openCtx(B.page, { kind: 'group', code: G })
  await B.page.locator('[data-space-tool=points]').last().click()
  await B.page.waitForSelector('[data-points-drawer=view]'); await B.page.waitForSelector('[data-points-locked]')
  const v = await B.page.getAttribute('[data-wheel=trainOut]', 'data-value'); if (v !== '8') throw new Error('B sees trainOut ' + v)
  if (await B.page.locator('[data-points-save]').count()) throw new Error('member has a save button')
  await shot(B.page, 'points-member-view')
  // a direct write is refused by the rules too
  const denied = await ev(B.page, async (c) => { try { await (await import('/src/lib/groups.ts')).setGroupPoints(c, { v: 1, values: { trainOut: 20 }, streak3Outside: false }); return false } catch { return true } }, G)
  if (!denied) throw new Error('member changed group points')
  await closeAll(B.page)
})

await check('member drawer: hidden pictures, points log, nudge, chat', async () => {
  await tick(B.page); await A.page.waitForTimeout(2500); await tick(A.page)
  await ev(A.page, async (o) => (await import('/src/lib/sheets.ts')).openSheet({ kind: 'person', code: o.c, ctx: { kind: 'group', code: o.g } }), { c: B.code, g: G })
  await A.page.waitForSelector('[data-person-points]')
  await A.page.waitForSelector('[data-points-log]', { timeout: 15000 })
  if (!(await A.page.locator('[data-log-hidden]').count())) throw new Error('expected hidden picture tiles')
  await A.page.locator('[data-person-points]').scrollIntoViewIfNeeded()
  await shot(A.page, 'member-drawer-private')
  await A.page.click('[data-person-nudge]')
  await A.page.getByText('got a nudge from you').waitFor({ timeout: 8000 })
  await closeAll(A.page)
})

await check('B shares food photos and snaps in this group only; A sees the pictures', async () => {
  await openCtx(B.page, { kind: 'group', code: G })
  await B.page.locator('[data-space-tool=share]').last().click()
  await B.page.waitForSelector('[data-sharing-drawer]')
  await B.page.locator('[data-share-row=foodPhotos] button').first().click()
  await B.page.locator('[data-share-row=snaps] button').first().click()
  await B.page.waitForSelector('[data-share-row=foodPhotos][data-on="1"]')
  await shot(B.page, 'sharing-drawer')
  await closeAll(B.page)
  await ev(A.page, async (o) => (await import('/src/lib/sheets.ts')).openSheet({ kind: 'person', code: o.c, ctx: { kind: 'group', code: o.g } }), { c: B.code, g: G })
  // the rules read B's synced profile, so B's share with pictures lands once the profile write is in
  let t0 = Date.now()
  for (let i = 0; i < 8 && !(await A.page.locator('[data-log-pic] img').count()); i++) { await tick(B.page); await A.page.waitForTimeout(4000) }
  console.log('pictures visible after', Math.round((Date.now() - t0) / 1000), 's')
  await A.page.waitForSelector('[data-log-pic] img', { timeout: 5000 })
  await A.page.waitForTimeout(1500)
  await shot(A.page, 'member-drawer')
  await A.page.locator('[data-points-log]').scrollIntoViewIfNeeded()
  await shot(A.page, 'member-drawer-log')
  await closeAll(A.page)
})

await check('ranking drawer', async () => {
  await openCtx(A.page, { kind: 'group', code: G })
  await A.page.locator('[data-space-tool=rank]').last().click()
  await A.page.waitForSelector('[data-rank-bar="2"]')
  await A.page.waitForTimeout(900)
  await shot(A.page, 'ranking-drawer')
  await closeAll(A.page)
})

await check('family: any member edits the points', async () => {
  await ev(A.page, async () => (await import('/src/lib/together.ts')).createFamily('Gasser family', null))
  await A.page.waitForTimeout(1500)
  const fam = await ev(A.page, async () => { const { store } = await import('/src/lib/store.ts'); return store.get('profile')?.family?.code })
  const r = await ev(B.page, async (c) => (await import('/src/lib/together.ts')).joinFamily(c), fam); if (!r.ok) throw new Error(r.msg)
  await B.page.waitForTimeout(2000)
  await openCtx(B.page, { kind: 'family' })
  await B.page.locator('[data-space-tool=points]').last().click()
  await B.page.waitForSelector('[data-points-drawer=edit]')
  await B.page.click('[data-wheel-plus=eatDay]')
  await B.page.click('[data-points-save]')
  await B.page.getByText('Points system saved').waitFor({ timeout: 10000 })
  await closeAll(B.page)
})

await check('Progress: XP + Level on top', async () => {
  await B.page.goto(BASE + '/#/progress'); await B.page.waitForSelector('[data-xp-top]')
  await B.page.waitForTimeout(1200)
  const xp = Number(await B.page.getAttribute('[data-xp-card]', 'data-xp')); if (!(xp > 0)) throw new Error('xp ' + xp)
  await shot(B.page, 'progress-top')
  await B.page.locator('[data-rank-board]').scrollIntoViewIfNeeded(); await shot(B.page, 'progress-boards')
})

await check('logos', async () => {
  const pg = await (await browser.newContext({ viewport: { width: 640, height: 340 }, deviceScaleFactor: 2 })).newPage()
  const svg = (f) => 'data:image/svg+xml;base64,' + fs.readFileSync(new URL(`../app/src/assets/brand/${f}`, import.meta.url)).toString('base64')
  await pg.setContent(`<body style="margin:0;height:100vh;display:flex;gap:56px;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,#1d1b2e,#0b0b10);font:700 22px system-ui;color:#fff">
    <figure style="text-align:center;margin:0"><img src="${svg('xp.svg')}" width="200" height="200" style="filter:drop-shadow(0 0 28px #8b5cffaa)"><figcaption style="margin-top:14px">XP <span style="opacity:.6;font-weight:500">· personal levels</span></figcaption></figure>
    <figure style="text-align:center;margin:0"><img src="${svg('points.svg')}" width="200" height="200" style="filter:drop-shadow(0 0 28px #ffd966aa)"><figcaption style="margin-top:14px">Points <span style="opacity:.6;font-weight:500">· per space</span></figcaption></figure></body>`)
  await pg.waitForTimeout(300); await pg.screenshot({ path: `${OUT}r7-logos.png` }); console.log('shot logos')
})

await browser.close()
if (fails.length) { console.error(fails.join('\n')); process.exit(1) }
console.log('round 7 ok')
