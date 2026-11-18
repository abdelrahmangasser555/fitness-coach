// Phone screenshots for the viewer, guided snap, rest timer and Progress.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'

const BASE = process.env.APP || 'http://127.0.0.1:5173'
fs.mkdirSync('/workspace/screenshots', { recursive: true })
if (!fs.existsSync('/tmp/meal.jpg')) spawnSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x335544:s=64x48', '-frames:v', '1', '/tmp/meal.jpg'], { stdio: 'ignore' })

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'Africa/Cairo', deviceScaleFactor: 2 })
const shot = async (name) => { await page.screenshot({ path: `/workspace/screenshots/r6-${name}.png` }); console.log('shot', name) }
const fails = []
const check = async (name, fn) => { try { await fn(); console.log('ok', name) } catch (e) { fails.push(name + ': ' + e.message.split('\n')[0]); console.error('FAIL', name, e.message.split('\n')[0]) } }

await page.goto(BASE + '/#/today')
await page.waitForSelector('[data-auth]', { timeout: 20000 })
await page.fill('[data-email]', `round6.${Date.now()}@example.com`)
await page.fill('[data-password]', 'secret12')
await page.click('[data-submit]')
await page.waitForSelector('[data-claim]', { timeout: 20000 })
await page.click('[data-claim-skip]')
await page.getByPlaceholder('e.g. Gasser').fill('Nour')
await page.getByRole('button', { name: 'Male', exact: true }).first().click()
for (let i = 0; i < 9; i++) { await page.getByRole('button', { name: 'Continue' }).click(); await page.waitForTimeout(120) }
await page.getByRole('button', { name: 'Start training' }).click()
await page.waitForSelector('[data-nav]', { timeout: 20000 })

await check('guided snap', async () => {
  await page.click('[data-action=take-snap]')
  await page.waitForSelector('[data-snap-step=front]')
  await shot('snap-front')
  await page.setInputFiles('input[type=file]', '/tmp/meal.jpg')
  await page.waitForTimeout(300)
  await shot('snap-retake')
  await page.getByRole('button', { name: 'Keep, next' }).click()
  await page.waitForSelector('[data-snap-step=side]')
  await page.click('[data-snap-skip]')
  await page.waitForSelector('[data-snap-step=back]')
  await page.setInputFiles('input[type=file]', '/tmp/meal.jpg')
  await page.getByRole('button', { name: 'Review' }).click()
  await page.waitForSelector('[data-snap-review]')
  await shot('snap-review')
  await page.click('[data-snap-save]')
  await page.waitForTimeout(1200)
})

await check('progress and viewer', async () => {
  await page.goto(BASE + '/#/progress')
  await page.waitForSelector('[data-progress]')
  await page.waitForSelector('[data-level]')
  await shot('progress')
  const thumb = page.locator('[data-view]').first()
  if (await thumb.count()) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await shot('progress-top')
    await thumb.click()
    await page.waitForSelector('[data-viewer]')
    await page.waitForTimeout(500)
    await shot('viewer')
    await page.locator('[data-viewer] [aria-label=Close]').click()
    await page.waitForSelector('[data-viewer]', { state: 'detached' })
  }
})

await check('food photo opens viewer', async () => {
  await page.goto(BASE + '/#/food')
  await page.getByRole('button', { name: 'Log a meal' }).click()
  await page.setInputFiles('input[type=file]', '/tmp/meal.jpg')
  await page.getByRole('button', { name: 'Save meal' }).click()
  await page.waitForTimeout(1500)
  await page.locator('[data-view]').first().click()
  await page.waitForSelector('[data-viewer]')
  await page.waitForTimeout(500)
  await shot('food-viewer')
  await page.keyboard.press('Escape')
})

await check('rest timer', async () => {
  const step = async (name, fn) => { try { await fn() } catch (e) { throw new Error(name + ' — ' + e.message.split('\n')[0]) } }
  await step('close', async () => { for (let i = 0; i < 3; i++) { const c = page.getByRole('button', { name: 'Close' }); if (!(await c.count())) break; await c.first().click({ force: true }).catch(() => {}); await page.waitForTimeout(200) } })
  await step('today', async () => { await page.goto(BASE + '/#/today'); await page.waitForSelector('[data-action=start-training]') })
  await step('start', async () => { await page.evaluate(() => window.scrollTo(0, 0)); await page.locator('[data-action=start-training]').click({ force: true }) })
  await step('place', async () => {
    const place = page.locator('[data-place=inside]')
    const instead = page.getByText('Pick a place and workout instead')
    await Promise.race([place.waitFor({ timeout: 8000 }), instead.waitFor({ timeout: 8000 })]).catch(() => {})
    if (await instead.count()) await instead.evaluate((el) => el.click())
    await place.waitFor({ timeout: 8000 })
    await place.evaluate((el) => el.click())
  })
  await step('workout', async () => { await page.click('[data-workout=inside-upper]', { force: true }); await page.waitForSelector('[data-training]') })
  await step('tick', async () => { await page.locator('[data-tick]').first().click({ force: true }); await page.waitForSelector('[data-rest]') })
  await step('minus', async () => { await page.locator('[data-rest-minus]').evaluate((el) => el.click()); await page.waitForSelector('[data-rest-saved]') })
  await shot('rest')
})

await browser.close()
if (fails.length) { console.error(fails.join('\n')); process.exit(1) }
console.log('round 6 ok')
