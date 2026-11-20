// Round 11: points period (choice, days left, reset), wheel drag, photo-viewer pinch zoom.
// Phone viewport against the local emulator stack:
//   firebase emulators:start --only auth,firestore --project demo-fitness-coach
//   PORT=8787 node scripts/dev-api.mjs
//   cd app && npx vite --mode emulator --host 127.0.0.1 --port 5173
//   APP=http://127.0.0.1:5173 node scripts/verify_round11.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.env.APP || 'http://127.0.0.1:5173'
const OUT = new URL('../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctxOpts = { viewport: { width: 390, height: 844 }, timezoneId: 'Africa/Cairo', deviceScaleFactor: 2, colorScheme: 'dark', hasTouch: true }
const fails = []
const pages = []
const check = async (name, fn) => { try { await fn(); console.log('ok', name) } catch (e) { fails.push(name + ': ' + e.message.split('\n')[0]); console.error('FAIL', name, e.message.split('\n')[0]) } }
const shot = async (page, name) => { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}r11-${name}.png` }); console.log('shot', name) }
const ev = (page, fn, arg) => page.evaluate(fn, arg)

async function signup(name, sex = 'Male') {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage(); pages.push(page)
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message))
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-auth]', { timeout: 30000 })
  await page.fill('[data-email]', `r11.${name.toLowerCase()}.${Date.now()}@example.com`)
  await page.fill('[data-password]', 'secret12')
  await page.click('[data-submit]')
  await page.waitForSelector('[data-claim]', { timeout: 30000 })
  await page.click('[data-claim-skip]')
  await page.getByPlaceholder('e.g. Gasser').fill(name)
  await page.getByRole('button', { name: sex, exact: true }).first().click()
  for (let i = 0; i < 9; i++) { await page.getByRole('button', { name: 'Continue' }).click(); await page.waitForTimeout(120) }
  await page.getByRole('button', { name: 'Start training' }).click()
  await page.waitForSelector('[data-nav]', { timeout: 30000 })
  await ev(page, async () => (await import('/src/lib/popup.ts')).enqueuePopup(() => {}))
  const code = await ev(page, async () => (await import('/src/lib/together.ts')).getMyCode())
  return { ctx, page, code, name }
}
const openCtx = (page, s) => ev(page, async (s) => (await import('/src/lib/ctx.ts')).openCtx(s), s)
const closeAll = async (page) => { for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150) } await openCtx(page, null); await ev(page, async () => (await import('/src/lib/sheets.ts')).openSheet(null)) }
const tick = (page) => ev(page, async () => { const t = await import('/src/lib/together.ts'); await t.tick(true) })

const A = await signup('Nour')
const B = await signup('Mariam', 'Female')
console.log('codes', A.code, B.code)

await check('seed yesterday and today so the log has history', async () => {
  await ev(A.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    const { today } = await import('/src/lib/model.ts')
    const { addDays } = await import('/src/lib/logic.ts')
    const t = today(); const y = addDays(t, -1)
    const p = store.get('profile')
    await store.put('profile', { ...p, startDate: addDays(t, -14) })
    for (const d of [y, t]) await store.put(`session:g${d}`, { id: `g${d}`, date: d, startedAt: d + 'T08:00:00Z', endedAt: d + 'T09:00:00Z', verified: true, place: 'gym', title: 'Upper', exercises: [] })
    await store.sync()
  })
})

let G = ''
await check('period choice shows days left, and dragging the arc sets the wheel', async () => {
  const p = A.page
  await openCtx(p, { kind: 'create' })
  await p.waitForSelector('[data-create-group]')
  await p.fill('[data-group-name]', 'Iron Squad')
  await p.click('[data-points-preview]')
  await p.waitForSelector('[data-points-drawer=edit]')
  await p.waitForSelector('[data-period-picker=edit]')
  const ui = await ev(p, async () => {
    const { periodWindow, daysLeftLabel } = await import('/src/lib/points.ts')
    const { today } = await import('/src/lib/model.ts')
    const t = today()
    const read = (id) => document.querySelector(`[data-period-option="${id}"]`)?.getAttribute('data-days-left')
    const out = {}
    for (const id of ['week', 'month', 'half', 'year']) {
      const w = periodWindow(t, { period: id })
      out[id] = { ui: read(id), days: String(w.daysLeft), label: daysLeftLabel(w.daysLeft), text: document.querySelector(`[data-period-option="${id}"]`)?.textContent || '' }
    }
    return out
  })
  for (const id of ['week', 'month', 'half', 'year']) {
    if (ui[id].ui !== ui[id].days) throw new Error(`${id} days left ui ${ui[id].ui} != ${ui[id].days}`)
    if (!ui[id].text.includes(ui[id].label.includes('Ends') ? 'Ends today' : 'left')) throw new Error(`${id} missing days-left copy: ${ui[id].text}`)
  }
  await shot(p, 'period-picker')
  await p.click('[data-period-option=month]')
  const pressed = await p.getAttribute('[data-period-option=month]', 'aria-pressed')
  if (pressed !== 'true') throw new Error('month not selected')
  const wheel = p.locator('[data-wheel=eatDay]')
  await wheel.scrollIntoViewIfNeeded()
  const before = await wheel.getAttribute('data-value')
  const scroller = p.locator('[data-sheet-body]').last()
  const top0 = await scroller.evaluate((el) => el.scrollTop)
  const box = await wheel.boundingBox()
  if (!box) throw new Error('wheel has no box')
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2, r = box.width * 0.38
  await p.mouse.move(cx + r, cy)
  await p.mouse.down()
  await p.mouse.move(cx, cy + r, { steps: 14 })
  await p.mouse.up()
  const after = await wheel.getAttribute('data-value')
  const top1 = await scroller.evaluate((el) => el.scrollTop)
  if (after === before) throw new Error('drag did not change eatDay from ' + before)
  if (Number(after) < 8 || Number(after) > 12) throw new Error('eatDay snapped to ' + after + ', expected about 10')
  if (Math.abs(top1 - top0) > 2) throw new Error('dragging the wheel scrolled the drawer')
  if (!(await p.locator('[data-points-drawer=edit]').count())) throw new Error('drawer closed while dragging')
  const taps = await ev(p, () => (globalThis.__fcFx || []).filter((x) => x.fx === 'tap' || x.fx === 'toggle').length)
  if (!taps) throw new Error('drag did not fire haptic feedback')
  await shot(p, 'wheel-drag')
  await p.click('[data-wheel-info=eatDay]')
  await p.waitForSelector('[data-wheel-desc=eatDay]')
  await p.click('[data-wheel-desc=eatDay]')
  await p.click('[data-points-save]')
  await p.waitForSelector('[data-points-drawer]', { state: 'detached' })
  await p.click('[data-create-group-submit]')
  await p.waitForFunction(() => (localStorage.getItem('fc.ctx') || '').startsWith('g:'), null, { timeout: 20000 })
  G = (await ev(p, () => localStorage.getItem('fc.ctx'))).slice(2)
  await closeAll(p)
})
console.log('group', G)

await check('reset now starts the period from today and keeps the log', async () => {
  const p = A.page
  await openCtx(p, { kind: 'group', code: G })
  await p.locator('[data-space-tool=points]').last().click()
  await p.waitForSelector('[data-points-drawer=edit]')
  await p.click('[data-points-reset-period]')
  await p.waitForSelector('[data-reset-confirm]')
  await shot(p, 'reset-confirm')
  await p.click('[data-reset-confirm-yes]')
  await p.waitForTimeout(600)
  const match = await ev(p, async () => {
    const { periodWindow } = await import('/src/lib/points.ts')
    const { today } = await import('/src/lib/model.ts')
    const t = today()
    const w = periodWindow(t, { period: 'month', anchor: t })
    const ui = document.querySelector('[data-period-option=month]')?.getAttribute('data-days-left')
    return { ui, days: String(w.daysLeft), start: w.start }
  })
  if (match.ui !== match.days) throw new Error(`reset days left ${match.ui} != ${match.days}`)
  await p.waitForFunction(async () => {
    const { today } = await import('/src/lib/model.ts')
    const { spaceSync } = await import('/src/lib/together.ts')
    const id = (localStorage.getItem('fc.ctx') || '').slice(2)
    return spaceSync('group', id)?.entries?.points?.v?.anchor === today()
  }, null, { timeout: 12000 })
  await p.getByRole('button', { name: 'Close' }).last().click()
  await p.waitForSelector('[data-points-drawer]', { state: 'detached' })
  await p.locator('[data-space-tool=rank]').last().click()
  await p.waitForSelector('[data-ranking-drawer]')
  const rankLeft = await p.locator('[data-ranking-drawer] [data-days-left]').first().getAttribute('data-days-left')
  const rankPeriod = await p.locator('[data-ranking-drawer] [data-points-period]').first().getAttribute('data-points-period')
  if (rankPeriod !== 'month') throw new Error('ranking period ' + rankPeriod)
  if (rankLeft !== match.days) throw new Error('ranking days left ' + rankLeft)
  if (!(await p.locator('[data-ranking-drawer]').getByText('days left').count()) && !(await p.locator('[data-ranking-drawer]').getByText('Ends today').count())) throw new Error('ranking copy has no days left')
  await shot(p, 'ranking-period')
  await closeAll(p)
})

await check('a member sees the period but cannot drag or reset', async () => {
  const r = await ev(B.page, async (c) => (await import('/src/lib/groups.ts')).joinGroup(c), G)
  if (!r.ok) throw new Error(r.msg)
  await tick(B.page); await tick(A.page); await B.page.waitForTimeout(800)
  await openCtx(B.page, { kind: 'group', code: G })
  await B.page.locator('[data-space-tool=points]').last().click()
  await B.page.waitForSelector('[data-points-drawer=view]')
  await B.page.waitForSelector('[data-period-picker=view]')
  if (await B.page.locator('[data-points-reset-period]').count()) throw new Error('member can reset')
  if (await B.page.locator('[data-points-save]').count()) throw new Error('member can save')
  const wheel = B.page.locator('[data-wheel=eatDay]')
  await wheel.scrollIntoViewIfNeeded()
  const before = await wheel.getAttribute('data-value')
  if (await wheel.getAttribute('data-wheel-ro') !== '1') throw new Error('wheel is not read-only')
  const box = await wheel.boundingBox()
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2, rad = box.width * 0.38
  await B.page.mouse.move(cx + rad, cy); await B.page.mouse.down(); await B.page.mouse.move(cx, cy + rad, { steps: 8 }); await B.page.mouse.up()
  const after = await wheel.getAttribute('data-value')
  if (after !== before) throw new Error('read-only drag changed ' + before + ' to ' + after)
  await B.page.click('[data-wheel-info=eatDay]')
  await B.page.waitForSelector('[data-wheel-desc=eatDay]')
  await shot(B.page, 'points-readonly')
  await closeAll(B.page)
})

await check('member drawer shows the period total and keeps earlier points in the log', async () => {
  await tick(A.page); await tick(B.page)
  await ev(B.page, async (o) => (await import('/src/lib/sheets.ts')).openSheet({ kind: 'person', code: o.c, ctx: { kind: 'group', code: o.g } }), { c: A.code, g: G })
  await B.page.waitForSelector('[data-person-points]')
  await B.page.locator('[data-person-points]').scrollIntoViewIfNeeded()
  const got = await ev(B.page, async (o) => {
    const { periodWindow, pointsSummary, normalizePoints } = await import('/src/lib/points.ts')
    const { today } = await import('/src/lib/model.ts')
    const { spaceSync } = await import('/src/lib/together.ts')
    const sp = spaceSync('group', o.g)
    const cfg = normalizePoints(sp?.entries?.points?.v)
    const t = today()
    const w = periodWindow(t, cfg)
    const text = document.querySelector('[data-person-points-total]')?.textContent || ''
    const shown = document.querySelector('[data-person-points] [data-points-period]')?.getAttribute('data-points-period')
    const left = document.querySelector('[data-person-points] [data-days-left]')?.getAttribute('data-days-left')
    const before = document.querySelectorAll('[data-log-before]').length
    return { shown, left, days: String(w.daysLeft), period: w.period, text, before, start: w.start }
  }, { g: G })
  if (got.shown !== 'month' || got.period !== 'month') throw new Error('person period ' + JSON.stringify(got))
  if (got.left !== got.days) throw new Error('person days left ' + got.left + ' != ' + got.days)
  if (!got.before) throw new Error('log dropped points from before the reset')
  await shot(B.page, 'member-log')
  await closeAll(B.page)
  // the number on the card is the period total, not the whole log
  const total = await ev(A.page, async (g) => {
    const { myPoints, spacePoints, spaceSync } = await import('/src/lib/together.ts')
    const { store } = await import('/src/lib/store.ts')
    const cfg = spacePoints(spaceSync('group', g))
    return { total: myPoints(store.get('profile'), cfg)?.total, cfg }
  }, G)
  const shown = await ev(B.page, async (o) => {
    const { openSheet } = await import('/src/lib/sheets.ts')
    openSheet({ kind: 'person', code: o.c, ctx: { kind: 'group', code: o.g } })
    return true
  }, { c: A.code, g: G })
  if (!shown) throw new Error('sheet')
  await B.page.waitForSelector('[data-person-points-total]')
  const text = (await B.page.locator('[data-person-points-total]').textContent())?.trim()
  if (text !== String(total.total)) throw new Error(`shown ${text} != period total ${total.total}`)
  await closeAll(B.page)
})

await check('photo viewer pinch-zooms without blanking, and close still works', async () => {
  const p = A.page
  await closeAll(p)
  await ev(p, async () => {
    const c = document.createElement('canvas'); c.width = 2400; c.height = 1600
    const x = c.getContext('2d')
    const g = x.createLinearGradient(0, 0, 2400, 1600); g.addColorStop(0, '#e85d4c'); g.addColorStop(1, '#1b3a4b')
    x.fillStyle = g; x.fillRect(0, 0, 2400, 1600)
    x.fillStyle = '#fff'; x.font = '160px sans-serif'; x.fillText('ZOOM', 700, 860)
    const url = c.toDataURL('image/jpeg', 0.85)
    const { openViewer } = await import('/src/lib/viewer.ts')
    openViewer([{ full: url, name: 'Lunch', at: '2026-11-20' }], 0)
  })
  await p.waitForSelector('[data-viewer-img]', { timeout: 10000 })
  await p.waitForTimeout(450)
  const capped = await p.locator('[data-viewer-img]').evaluate((img) => img.naturalWidth)
  if (capped > 1600) throw new Error('huge bitmap still on screen: ' + capped)
  const box0 = await p.locator('[data-viewer-img]').boundingBox()
  if (!box0 || box0.width < 40 || box0.height < 40) throw new Error('image blank before zoom')
  const pinch = await ev(p, () => {
    const root = document.querySelector('[data-viewer]')
    const fire = (type, pts, rest) => {
      const touches = pts.map((q, i) => new Touch({ identifier: i + 1, target: root, clientX: q.x, clientY: q.y, pageX: q.x, pageY: q.y }))
      const ev = new TouchEvent(type, { bubbles: true, cancelable: true, touches: rest ? [] : touches, targetTouches: rest ? [] : touches, changedTouches: touches })
      root.dispatchEvent(ev)
      return ev.defaultPrevented
    }
    const prevented = fire('touchstart', [{ x: 120, y: 420 }, { x: 260, y: 420 }])
    const moved = fire('touchmove', [{ x: 40, y: 420 }, { x: 350, y: 420 }])
    fire('touchend', [{ x: 40, y: 420 }, { x: 350, y: 420 }], true)
    return { scale: Number(root.dataset.scale), prevented: prevented && moved, vv: window.visualViewport?.scale ?? 1 }
  })
  if (!(pinch.scale > 1.4)) throw new Error('pinch scale ' + pinch.scale)
  if (!pinch.prevented) throw new Error('pinch did not cancel the browser gesture')
  if (pinch.vv !== 1) throw new Error('page zoomed to ' + pinch.vv)
  const box1 = await p.locator('[data-viewer-img]').boundingBox()
  if (!box1 || box1.width < 40 || box1.height < 40) throw new Error('image blank after pinch')
  await shot(p, 'viewer-zoom')
  await p.locator('[data-viewer]').dblclick({ position: { x: 180, y: 500 } })
  await p.waitForTimeout(100)
  const dbl = Number(await p.getAttribute('[data-viewer]', 'data-scale'))
  if (dbl > 1.2) throw new Error('double tap did not return to 1, scale ' + dbl)
  await p.mouse.move(180, 500)
  for (let i = 0; i < 5; i++) await p.mouse.wheel(0, -120)
  const wheeled = Number(await p.getAttribute('[data-viewer]', 'data-scale'))
  if (!(wheeled > 1.4)) throw new Error('wheel zoom scale ' + wheeled)
  const box2 = await p.locator('[data-viewer-img]').boundingBox()
  if (!box2 || box2.width < 40) throw new Error('image blank after wheel zoom')
  await p.locator('[data-viewer] [aria-label="Close"]').click()
  await p.waitForSelector('[data-viewer]', { state: 'detached' })
  await p.keyboard.press('Escape')
  if (await p.locator('[data-viewer]').count()) throw new Error('viewer stayed open')
})

await browser.close()
if (fails.length) { console.error(fails.join('\n')); process.exit(1) }
console.log('round 11 ok')
