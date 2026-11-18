// End-to-end check of the Firebase build against the local emulators.
// Phone viewport 390×844. Screenshots land in screenshots/fb-*.png.
import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.env.APP || 'http://127.0.0.1:5173'
const API = process.env.API || 'http://127.0.0.1:8787'
const shot = (name) => `/workspace/screenshots/fb-${name}.png`
fs.mkdirSync('/workspace/screenshots', { recursive: true })
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const opts = { viewport: { width: 390, height: 844 }, timezoneId: 'Africa/Cairo', deviceScaleFactor: 2 }

async function snap(page, name) { await page.screenshot({ path: shot(name) }); console.log('shot', name) }
async function onboard(page, name, sex) {
  await page.waitForSelector('[data-claim]', { timeout: 20000 })
  await snap(page, 'claim')
  await page.click('[data-claim-skip]')
  await page.getByPlaceholder('e.g. Gasser').fill(name)
  await page.getByRole('button', { name: sex === 'female' ? 'Female' : 'Male', exact: true }).first().click()
  for (let i = 0; i < 9; i++) { await page.getByRole('button', { name: 'Continue' }).click(); await page.waitForTimeout(150) }
  await snap(page, sex === 'female' ? 'onboarding-done-f' : 'onboarding-done')
  await page.getByRole('button', { name: 'Start training' }).click()
  await page.waitForSelector('[data-nav]', { timeout: 15000 })
}
async function signup(email, name, sex) {
  const page = await browser.newPage(opts)
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-auth]')
  if (email === 'FIRST') { await snap(page, 'auth'); email = `omar.${Date.now()}@example.com` }
  await page.fill('[data-email]', email)
  await page.fill('[data-password]', 'secret12')
  await page.click('[data-submit]')
  await onboard(page, name, sex)
  await page.waitForFunction(() => document.documentElement.dataset.uid)
  const uid = await page.evaluate(() => document.documentElement.dataset.uid)
  await page.evaluate(async () => { const t = window.__fcTick; if (t) await t(true) })
  return { page, email, uid }
}

const fails = []
const check = async (name, fn) => { try { await fn(); console.log('ok', name) } catch (e) { fails.push(name + ': ' + e.message); console.error('FAIL', name, e.message) } }

let omar, mariam
await check('email sign-up and onboarding', async () => {
  omar = await signup('FIRST', 'Omar', 'male')
  await snap(omar.page, 'today')
})
await check('google sign-in', async () => {
  const page = await browser.newPage(opts)
  await page.goto(BASE + '/')
  await page.click('[data-google]')
  await page.waitForSelector('[data-claim]', { timeout: 15000 })
  await snap(page, 'google')
  await page.close()
})
await check('meal photo', async () => {
  await omar.page.getByText('Log food', { exact: true }).click()
  await omar.page.setInputFiles('input[type=file]', '/tmp/meal.jpg')
  await omar.page.getByRole('button', { name: 'Save meal' }).click()
  await omar.page.waitForTimeout(1500)
  await snap(omar.page, 'meal')
})
async function closeSheets(page) {
  for (let i = 0; i < 3; i++) {
    const close = page.getByRole('button', { name: 'Close' })
    if (!(await close.count())) break
    await close.first().click({ force: true }).catch(() => {})
    await page.waitForTimeout(200)
  }
}
async function startInside(page, workout = 'inside-upper') {
  await closeSheets(page)
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-action=start-training]')
  await page.click('[data-action=start-training]')
  await page.waitForSelector('[data-place=inside]', { timeout: 8000 })
  await page.click('[data-place=inside]', { force: true })
  await page.click(`[data-workout=${workout}]`, { force: true })
  await page.waitForSelector('[data-training]')
}
await check('training session', async () => {
  await startInside(omar.page)
  await snap(omar.page, 'training')
  await omar.page.click('[data-action=finish]')
  await omar.page.click('[data-finish-confirm]')
  await omar.page.waitForSelector('[data-nav]', { timeout: 15000 })
})
await check('partner, chat, kiss, nudge, ring', async () => {
  mariam = await signup(`mariam.${Date.now()}@example.com`, 'Mariam', 'female')
  await closeSheets(omar.page)
  await omar.page.goto(BASE + '/#/today')
  await omar.page.waitForFunction(() => (document.querySelector('[data-partner-code]')?.getAttribute('data-partner-code') || '').startsWith('FC-'))
  const code = await omar.page.getAttribute('[data-partner-code]', 'data-partner-code')
  if (!code || !code.startsWith('FC-')) throw new Error('no partner code ' + code)
  await mariam.page.waitForFunction(() => (document.querySelector('[data-partner-code]')?.getAttribute('data-partner-code') || '').startsWith('FC-'))
  const mine = await mariam.page.getAttribute('[data-partner-code]', 'data-partner-code')
  await mariam.page.click('[data-start=partner]')
  await mariam.page.waitForSelector('[data-partner-input]')
  await mariam.page.fill('[data-partner-input]', code)
  await mariam.page.getByRole('button', { name: 'Link partner' }).click()
  await mariam.page.waitForTimeout(800)
  await omar.page.evaluate(async () => window.__fcTick && window.__fcTick(true))
  await mariam.page.evaluate(async () => window.__fcTick && window.__fcTick(true))
  // Omar accepts by linking back
  await omar.page.reload()
  await omar.page.waitForSelector('[data-nav]')
  const plus = omar.page.locator('[data-ctx-plus]')
  if (await plus.count()) await plus.click()
  else await omar.page.click('[data-start=partner]')
  if (await omar.page.locator('[data-add-item=add-partner]').count()) await omar.page.click('[data-add-item=add-partner]')
  await omar.page.fill('[data-partner-input]', mine || '')
  await omar.page.getByRole('button', { name: 'Link partner' }).click()
  await omar.page.waitForTimeout(1000)
  await mariam.page.evaluate(async () => window.__fcTick && window.__fcTick(true))
  await omar.page.evaluate(async () => window.__fcTick && window.__fcTick(true))
  await snap(omar.page, 'couple')
  await mariam.page.goto(BASE + '/#/today')
  await mariam.page.waitForSelector('[data-peer-avatar]', { timeout: 10000 }).catch(() => {})
  // chat
  const omarCode = code
  await mariam.page.goto(BASE + '/#/dm?c=' + encodeURIComponent(omarCode))
  await mariam.page.waitForSelector('[data-composer]', { timeout: 10000 })
  await mariam.page.fill('[data-composer]', 'You training today?')
  await mariam.page.press('[data-composer]', 'Enter')
  await omar.page.goto(BASE + '/#/dm?c=' + encodeURIComponent(mine))
  await omar.page.waitForSelector('text=You training today?', { timeout: 10000 })
  await snap(omar.page, 'chat')
  await mariam.page.click('[data-chat-menu]')
  await mariam.page.click('[data-menu-item="Send a kiss"]')
  await omar.page.waitForSelector('[data-kiss-msg]', { timeout: 8000 })
  await mariam.page.click('[data-chat-menu]')
  await mariam.page.click('[data-menu-item="Nudge to snap"]')
  await omar.page.waitForSelector('[data-nudge-msg]', { timeout: 8000 })
  await snap(omar.page, 'kiss-nudge')
})
await check('family join by link', async () => {
  await closeSheets(omar.page)
  await omar.page.goto(BASE + '/#/today')
  await omar.page.waitForSelector('[data-nav]')
  await omar.page.click('[data-ctx-plus]', { force: true })
  await omar.page.click('[data-add-item=create-family]')
  await omar.page.getByPlaceholder(/family/).fill('Gasser family')
  await omar.page.getByRole('button', { name: 'Create family' }).click()
  await omar.page.waitForSelector('[data-invite-link]')
  const link = await omar.page.locator('[data-invite-link]').innerText()
  await snap(omar.page, 'family-invite')
  await mariam.page.goto(link.replace(/https?:\/\/[^/]+/, BASE))
  await mariam.page.waitForSelector('[data-invite-accept]', { timeout: 10000 })
  await mariam.page.click('[data-invite-accept]')
  await mariam.page.waitForTimeout(800)
  await snap(mariam.page, 'family-joined')
})
await check('group create, join, admin', async () => {
  await omar.page.keyboard.press('Escape').catch(() => {})
  await omar.page.goto(BASE + '/#/today')
  await omar.page.waitForSelector('[data-nav]')
  await omar.page.click('[data-ctx-plus]')
  await omar.page.click('[data-add-item=create-group]')
  await omar.page.fill('[data-group-name]', 'Morning squad')
  await omar.page.click('[data-create-group-submit]')
  await omar.page.waitForSelector('[data-invite-link]', { timeout: 10000 })
  const link = await omar.page.locator('[data-invite-link]').innerText()
  await snap(omar.page, 'group-qr')
  await mariam.page.goto(link.replace(/https?:\/\/[^/]+/, BASE))
  await mariam.page.waitForSelector('[data-invite-accept]', { timeout: 10000 })
  await snap(mariam.page, 'group-join')
  await mariam.page.click('[data-invite-accept]')
  await mariam.page.waitForTimeout(1000)
  await omar.page.goto(BASE + '/#/today')
  const admin = omar.page.locator('[data-make-admin]')
  if (await admin.count()) { await admin.first().click(); await snap(omar.page, 'group-admin') }
  else await snap(omar.page, 'group-home')
})
await check('coach reply and notifications', async () => {
  const res = await fetch(API + '/api/coach/chat-reply', { method: 'POST', headers: { authorization: 'Bearer dev-coach-token', 'content-type': 'application/json' }, body: JSON.stringify({ user: omar.uid, args: ['Proud of you, Omar. Keep the snap coming, insha Allah.'], flags: { mood: 'proud' } }) })
  const body = await res.json()
  if (!res.ok) throw new Error(JSON.stringify(body))
  await omar.page.goto(BASE + '/#/talk')
  await omar.page.waitForSelector('text=Proud of you', { timeout: 10000 })
  await snap(omar.page, 'coach')
  await omar.page.goto(BASE + '/#/notifications')
  await omar.page.waitForSelector('text=Proud of you', { timeout: 8000 })
  await snap(omar.page, 'notifications')
})
await check('training ring on partner', async () => {
  await startInside(omar.page, 'inside-core')
  await omar.page.waitForSelector('[data-training]')
  await omar.page.evaluate(async () => window.__fcTick && window.__fcTick(true))
  await mariam.page.goto(BASE + '/#/today')
  await mariam.page.waitForSelector('[data-training=on]', { timeout: 10000 })
  await snap(mariam.page, 'training-ring')
  await omar.page.click('[data-action=finish]')
  await omar.page.click('[data-finish-confirm]')
})
await check('legacy claim', async () => {
  const admin = (await import('firebase-admin')).default
  process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080'
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099'
  if (!admin.apps.length) admin.initializeApp({ projectId: 'demo-fitness-coach' })
  const db = admin.firestore()
  const sid = 'FIT-AAAA-BBBB-CCCC'
  const canon = 'AAAABBBBCCCC'
  await db.doc('legacy/' + canon).set({ syncId: sid, code: 'FC-LEGAC-YCODE', profile: { name: 'Legacy Sam', sex: 'male', onboarded: true, goal: 'Back', focus: [], tz: 'Africa/Cairo', startDate: '2026-11-01', weekPattern: { 0: 'home', 1: 'home', 2: 'home', 3: 'home', 4: 'home', 5: 'off', 6: 'off' }, budget: { total: 6000, out: 2000, groceries: 3000, other: 1000, currency: 'EGP' }, reminders: { photo: '08:30', meals: ['14:00'], workout: '16:00', enabled: true }, createdAt: new Date().toISOString() }, claimedBy: null })
  await db.doc('legacy/' + canon + '/days/2026-11-18').set({ value: { meals: [{ id: 'm1', time: new Date().toISOString(), title: 'Ful and eggs', source: 'home', status: 'analysed', kcal: 480, verified: true }], workouts: [] }, updatedAt: new Date().toISOString() })
  const page = await browser.newPage(opts)
  await page.goto(BASE + '/')
  await page.fill('[data-email]', `legacy.${Date.now()}@example.com`)
  await page.fill('[data-password]', 'secret12')
  await page.click('[data-submit]')
  await page.waitForSelector('[data-claim]')
  await page.fill('[data-claim-sid]', sid)
  await page.click('[data-claim-submit]')
  await page.getByRole('heading', { name: /Legacy/ }).waitFor({ timeout: 20000 })
  await snap(page, 'legacy')
  await page.close()
})
await check('account deletion', async () => {
  const page = await browser.newPage(opts)
  const email = `bye.${Date.now()}@example.com`
  await page.goto(BASE + '/')
  await page.fill('[data-email]', email)
  await page.fill('[data-password]', 'secret12')
  await page.click('[data-submit]')
  await page.click('[data-claim-skip]')
  await page.getByPlaceholder('e.g. Gasser').fill('Bye')
  await page.getByRole('button', { name: 'Male', exact: true }).first().click()
  for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Start training' }).click()
  await page.waitForSelector('[data-nav]', { timeout: 20000 })
  await page.goto(BASE + '/#/settings')
  await page.waitForSelector('text=Delete account')
  await snap(page, 'settings')
  await page.getByRole('button', { name: 'Delete', exact: true }).click({ force: true })
  await page.getByRole('button', { name: 'Yes, continue' }).click()
  await page.getByPlaceholder('DELETE').fill('DELETE')
  await snap(page, 'delete')
  await page.getByRole('button', { name: 'Delete forever' }).click()
  await page.waitForSelector('[data-auth]', { timeout: 15000 })
  await page.close()
})

await browser.close()
if (fails.length) { console.error(fails.join('\n')); process.exit(1) }
console.log('firebase e2e ok')
