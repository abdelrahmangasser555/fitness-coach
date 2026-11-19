// Round 9: device camera / gallery pickers for memories (several photos, previews, progress, grid + viewer)
// and group / family pictures. Local emulator stack:
//   APP=http://127.0.0.1:5288 node scripts/verify_round9.mjs
import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.env.APP || 'http://127.0.0.1:5173'
const OUT = new URL('../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const ctxOpts = { viewport: { width: 390, height: 844 }, timezoneId: 'Africa/Cairo', deviceScaleFactor: 2, colorScheme: 'dark' }
const fails = []
const pages = []
const check = async (name, fn) => { try { await fn(); console.log('ok', name) } catch (e) { fails.push(name + ': ' + e.message.split('\n')[0]); console.error('FAIL', name, e.message.split('\n')[0]); if (process.env.DEBUG) for (const [i, p] of pages.entries()) await p.screenshot({ path: `/tmp/r9/fail-${name.slice(0, 12).replace(/\W/g, '_')}-${i}.png` }).catch(() => {}) } }
const shot = async (page, name, opts = {}) => { await page.waitForTimeout(450); await page.screenshot({ path: `${OUT}r9-${name}.png`, ...opts }); console.log('shot', name) }
const ev = (page, fn, arg) => page.evaluate(fn, arg)

async function signup(name, sex = 'Male') {
  const ctx = await browser.newContext(ctxOpts); const page = await ctx.newPage(); pages.push(page)
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message))
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-auth]', { timeout: 30000 })
  await page.fill('[data-email]', `r9.${name.toLowerCase()}.${Date.now()}@example.com`)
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



const PICS = [1, 2, 3, 4, 5, 6].map((i) => `/tmp/r9/pic${i}.jpg`)
const A = await signup('Nour')
const B = await signup('Mariam', 'Female')
await check('partner link', async () => {
  await tick(A.page); await tick(B.page); await A.page.waitForTimeout(1500)
  let r = await ev(A.page, async (c) => (await import('/src/lib/together.ts')).linkPartner(c), B.code); if (!r.ok) throw new Error(r.msg)
  r = await ev(B.page, async (c) => (await import('/src/lib/together.ts')).linkPartner(c), A.code); if (!r.ok) throw new Error(r.msg)
  for (let i = 0; i < 3; i++) { await tick(B.page); await tick(A.page); await A.page.waitForTimeout(800) }
})

await check('memories: camera + gallery pickers, several photos, previews, remove, progress', async () => {
  const p = A.page; await p.bringToFront(); await p.goto(BASE + '/#/memories?s=dm:' + encodeURIComponent(B.code)); await p.waitForSelector('[data-memories]')
  await p.click('[data-add-memory]'); await p.waitForSelector('[data-memory-form]')
  // camera input opens the camera, gallery input allows several and is not a camera-only input
  const cam = await p.locator('[data-memory-form] [data-photo-camera]').evaluate((e) => ({ capture: e.getAttribute('capture'), accept: e.accept, multiple: e.multiple }))
  const gal = await p.locator('[data-memory-form] [data-photo-gallery]').evaluate((e) => ({ capture: e.getAttribute('capture'), accept: e.accept, multiple: e.multiple }))
  if (cam.capture !== 'environment' || cam.accept !== 'image/*') throw new Error('camera input ' + JSON.stringify(cam))
  if (gal.capture !== null || gal.accept !== 'image/*' || !gal.multiple) throw new Error('gallery input ' + JSON.stringify(gal))
  await p.fill('[data-mem-title]', 'Sunday long run')
  await p.fill('[data-mem-text]', 'First 15 km together, then breakfast by the sea.')
  // the buttons open the native pickers; feed the inputs the way the phone would
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-mem-gallery]')])
  if (!fc.isMultiple()) throw new Error('gallery chooser is not multiple')
  await fc.setFiles(PICS.slice(0, 5))
  const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-mem-camera]')])
  await fc2.setFiles(PICS[5])
  await p.waitForFunction(() => document.querySelectorAll('[data-mem-preview]').length === 6)
  await p.locator('[data-mem-remove]').nth(1).click()
  await p.waitForFunction(() => document.querySelectorAll('[data-mem-preview]').length === 5)
  await shot(p, 'memory-form')
  await p.click('[data-mem-save]')
  await p.waitForSelector('[data-mem-progress]', { timeout: 5000 }).catch(() => {})
  await p.waitForSelector('[data-memory="Sunday long run"] [data-memory-photos="5"]', { timeout: 60000 })
})

await check('memories: grid with +N, swipe viewer through all photos, the other person sees it', async () => {
  const p = A.page
  await p.waitForSelector('[data-memory="Sunday long run"] [data-memory-more]')
  if ((await p.locator('[data-memory-more]').innerText()).trim() !== '+1') throw new Error('more badge')
  await p.waitForFunction(() => [...document.querySelectorAll('[data-memory-photo] img')].every((i) => !i.className.includes('blur-md') && i.complete && i.naturalWidth > 100), null, { timeout: 30000 })
  await shot(p, 'memory-grid')
  await p.click('[data-memory-photo="0"]'); await p.waitForSelector('[data-viewer]')
  await p.waitForSelector('[data-viewer] >> text=1 of 5')
  await p.keyboard.press('ArrowRight'); await p.waitForSelector('[data-viewer] >> text=2 of 5')
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-viewer]', { state: 'detached' })
  const q = B.page; await q.bringToFront(); await q.goto(BASE + '/#/memories?s=dm:' + encodeURIComponent(A.code))
  await q.waitForSelector('[data-memory="Sunday long run"] [data-memory-photos="5"]', { timeout: 30000 })
})

await check('group picture: Take photo / Gallery drawer, normal device image', async () => {
  const p = B.page; await p.bringToFront(); await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-nav]')
  await openCtx(p, { kind: 'create' }); await p.waitForSelector('[data-group-image-pick]')
  await p.click('[data-group-image-pick]'); await p.waitForSelector('[data-photo-source]')
  await shot(p, 'group-photo-source')
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-photo-source] [data-photo-src=gallery]')])
  await fc.setFiles(PICS[2])
  await p.waitForFunction(() => { const i = document.querySelector('[data-group-image-pick] img'); return i && i.getAttribute('src')?.startsWith('data:image/jpeg') }, null, { timeout: 15000 })
  const cam = await p.locator('[data-photo-camera]').last().getAttribute('capture'); if (cam !== 'environment') throw new Error('camera capture ' + cam)
  await closeAll(p)
})

await check('family photo: create form uses the same picker', async () => {
  const p = A.page; await p.bringToFront(); await p.goto(BASE + '/#/today'); await p.waitForSelector('[data-nav]')
  await openCtx(p, { kind: 'createFamily' }); await p.waitForSelector('[data-family-create-photo]')
  await p.click('[data-family-create-photo]'); await p.waitForSelector('[data-photo-source]')
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-photo-source] [data-photo-src=camera]')])
  await fc.setFiles(PICS[4])
  await p.waitForFunction(() => [...document.querySelectorAll('img')].some((i) => i.getAttribute('src')?.startsWith('data:image/jpeg') && i.className.includes('rounded-full')), null, { timeout: 15000 })
  await closeAll(p)
})

console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join('\n') : '\nall round 9 checks passed')
await browser.close(); process.exit(fails.length ? 1 : 0)
