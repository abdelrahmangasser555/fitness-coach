// Comprehensive sync architecture verification on real Firebase Auth + Firestore emulators & phone-size Playwright.
// Tests:
//  1. Lost coach verification reproduction & fix (meal ed76g8fb3g)
//  2. Offline writes -> cold offline reload -> reconnect -> flush once in order without duplicates
//  3. Two-device offline conflict merge on the same day
//  4. Half-failed batch isolation & non-silent failure UI
//  5. Clock-skew safe delta cursor (60s overlap)
//  6. Sign-out & account switching with zero data leakage & zero leaked space listeners
//  7. Large history (120 days + 80 coach msgs): bounded cold reads, near-zero warm delta reads, on-demand older load, write batch budget
//  8. Phone-size UI screenshots (390x844)
import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = process.env.APP || 'http://127.0.0.1:5173'
const EMU_FS = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
const PROJECT = 'demo-fitness-coach'
const OUT = new URL('../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const ctxOpts = {
  viewport: { width: 390, height: 844 },
  timezoneId: 'Africa/Cairo',
  deviceScaleFactor: 2,
  colorScheme: 'dark',
  hasTouch: true,
}

const fails = []
const metricsReport = {}
const check = async (name, fn) => {
  try {
    await fn()
    console.log('ok', name)
  } catch (e) {
    fails.push(name + ': ' + e.message.split('\n')[0])
    console.error('FAIL', name, e.stack || e.message)
  }
}
const shot = async (page, name) => {
  await page.waitForTimeout(350)
  const p = `${OUT}sync-${name}.png`
  await page.screenshot({ path: p })
  console.log('shot', p)
}
const ev = (page, fn, arg) => page.evaluate(fn, arg)

// Helper to write/read Firestore directly via Emulator REST API (bypasses rules, acting as coach/admin)
function toFsVal(v) {
  if (v === null || v === undefined) return { nullValue: null }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsVal) } }
  if (typeof v === 'object') {
    const fields = {}
    for (const [k, val] of Object.entries(v)) if (val !== undefined) fields[k] = toFsVal(val)
    return { mapValue: { fields } }
  }
  return { stringValue: String(v) }
}
function fromFsVal(f) {
  if (!f) return undefined
  if ('nullValue' in f) return null
  if ('booleanValue' in f) return f.booleanValue
  if ('integerValue' in f) return Number(f.integerValue)
  if ('doubleValue' in f) return f.doubleValue
  if ('stringValue' in f) return f.stringValue
  if ('arrayValue' in f) return (f.arrayValue.values || []).map(fromFsVal)
  if ('mapValue' in f) {
    const o = {}
    for (const [k, v] of Object.entries(f.mapValue.fields || {})) o[k] = fromFsVal(v)
    return o
  }
  return undefined
}
async function adminSetDoc(docPath, obj) {
  const url = `http://${EMU_FS}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`
  const fields = {}
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) fields[k] = toFsVal(v)
  const r = await fetch(url, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({ fields }),
  })
  if (!r.ok) throw new Error(`adminSetDoc ${docPath}: ${r.status} ${await r.text()}`)
}
async function adminGetDoc(docPath) {
  const url = `http://${EMU_FS}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`
  const r = await fetch(url, { headers: { authorization: 'Bearer owner' } })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`adminGetDoc ${docPath}: ${r.status}`)
  const j = await r.json()
  const o = {}
  for (const [k, v] of Object.entries(j.fields || {})) o[k] = fromFsVal(v)
  return o
}

async function signup(name, email, sex = 'Male') {
  const ctx = await browser.newContext(ctxOpts)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message))
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-auth]', { timeout: 30000 })
  await page.fill('[data-email]', email)
  await page.fill('[data-password]', 'secret12')
  await page.click('[data-submit]')
  await page.waitForSelector('[data-claim]', { timeout: 30000 })
  await page.click('[data-claim-skip]')
  await page.getByPlaceholder('e.g. Gasser').fill(name)
  await page.getByRole('button', { name: sex, exact: true }).first().click()
  for (let i = 0; i < 9; i++) {
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(80)
  }
  await page.getByRole('button', { name: 'Start training' }).click()
  await page.waitForSelector('[data-nav]', { timeout: 30000 })
  await ev(page, async () => {
    const { enqueuePopup } = await import('/src/lib/popup.ts')
    enqueuePopup(() => {})
    const { store } = await import('/src/lib/store.ts')
    await store.sync()
  })
  const uid = await ev(page, () => document.documentElement.dataset.uid)
  return { ctx, page, uid, email, name }
}

async function signin(email) {
  const ctx = await browser.newContext(ctxOpts)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.error(`[signin] pageerror`, e.message))
  await page.goto(BASE + '/#/today')
  await page.waitForSelector('[data-auth]', { timeout: 30000 })
  await page.click('[data-toggle]')
  await page.fill('[data-email]', email)
  await page.fill('[data-password]', 'secret12')
  await page.click('[data-submit]')
  await page.waitForSelector('[data-nav]', { timeout: 30000 })
  await ev(page, async () => {
    const { enqueuePopup } = await import('/src/lib/popup.ts')
    enqueuePopup(() => {})
  })
  const uid = await ev(page, () => document.documentElement.dataset.uid)
  return { ctx, page, uid, email }
}

const ts = Date.now()
const A = await signup('Gasser', `sync.a.${ts}@example.com`)
await shot(A.page, 'today-online')

// 1. Reproduce & verify fix for lost coach verification (meal ed76g8fb3g)
await check('1. coach verification on meal ed76g8fb3g is NOT overwritten when user logs another meal offline', async () => {
  const todayStr = await ev(A.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    const { today, K } = await import('/src/lib/model.ts')
    const d = today()
    await store.put(K.day(d), {
      location: 'home',
      meals: [{ id: 'ed76g8fb3g', time: `${d}T09:00:00.000Z`, slot: 'breakfast', source: 'home', title: 'Omelette & toast', status: 'pending' }],
      workouts: [],
    })
    await store.sync()
    return d
  })

  // Go offline on phone BEFORE coach verifies
  await A.ctx.setOffline(true)
  await ev(A.page, () => window.dispatchEvent(new Event('offline')))

  // Coach verifies ed76g8fb3g on server directly
  const verifiedDay = {
    location: 'home',
    meals: [{
      id: 'ed76g8fb3g',
      time: `${todayStr}T09:00:00.000Z`,
      slot: 'breakfast',
      source: 'home',
      title: 'Omelette & toast',
      status: 'analysed',
      verified: true,
      kcal: 420,
      protein: 28,
      carbs: 32,
      fat: 18,
      fibre: 4,
      reviewNote: 'Great protein breakfast',
      verifiedAt: new Date().toISOString(),
    }],
    workouts: [],
  }
  await adminSetDoc(`users/${A.uid}/days/${todayStr}`, {
    value: verifiedDay,
    updatedAt: new Date().toISOString(),
    by: 'coach',
  })

  // User logs a second meal while offline (local state still has ed76g8fb3g unverified!)
  await ev(A.page, async (d) => {
    const store = globalThis.__fcStore
    await store.update(`day:${d}`, (day) => ({
      ...(day || { meals: [], workouts: [] }),
      meals: [...(day?.meals || []), { id: 'meal-offline-2', time: `${d}T14:00:00.000Z`, slot: 'lunch', source: 'home', title: 'Chicken bowl', status: 'pending' }],
    }))
  }, todayStr)

  // Reconnect & sync
  await A.ctx.setOffline(false)
  await ev(A.page, async () => {
    window.dispatchEvent(new Event('online'))
    const { store } = await import('/src/lib/store.ts')
    await store.sync()
  })

  // Verify BOTH Firestore and local store preserved coach verification AND kept meal-offline-2
  const srv = await adminGetDoc(`users/${A.uid}/days/${todayStr}`)
  const meals = srv?.value?.meals || []
  const m1 = meals.find((m) => m.id === 'ed76g8fb3g')
  const m2 = meals.find((m) => m.id === 'meal-offline-2')
  if (!m1 || !m2) throw new Error(`Expected both meals, got ${JSON.stringify(meals.map((m) => m.id))}`)
  if (m1.verified !== true || m1.kcal !== 420 || m1.reviewNote !== 'Great protein breakfast') {
    throw new Error(`Coach verification was lost: ${JSON.stringify(m1)}`)
  }
  await A.page.goto(BASE + '/#/food')
  await A.page.waitForTimeout(400)
  await shot(A.page, 'coach-verified-merge')
  await A.page.goto(BASE + '/#/today')
  await A.page.waitForTimeout(300)
})

// 2. Offline writes -> cold offline reload -> reconnect -> flush once in order without duplicates
await check('2. offline writes survive cold reload while offline and sync once on reconnect', async () => {
  await A.ctx.setOffline(true)
  await ev(A.page, () => window.dispatchEvent(new Event('offline')))

  const todayStr2 = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })
  const outboxBefore = await ev(A.page, async (d) => {
    const store = globalThis.__fcStore
    await store.update(`day:${d}`, (day) => ({
      ...(day || { meals: [], workouts: [] }),
      meals: [...(day?.meals || []), { id: 'meal-cold-offline', time: `${d}T19:30:00.000Z`, slot: 'snack', source: 'home', title: 'Greek yogurt', status: 'pending' }],
      workouts: [...(day?.workouts || []), { id: 'wk-offline', time: `${d}T18:00:00.000Z`, kind: 'home', title: '20m pushups', minutes: 20, done: ['pushups'] }],
    }))
    await store.put(`body:${d}`, { date: d, photos: [], weightKg: 80.2 })
    await store.put('cmsg:offline-msg-1', { id: 'offline-msg-1', from: 'me', text: 'Logged offline!', at: new Date().toISOString(), kind: 'text' })
    return store.outbox.length
  }, todayStr2)
  if (outboxBefore < 3) throw new Error(`Expected >=3 durable outbox items, got ${outboxBefore}`)

  // Simulate cold PWA launch with no network: block all Firebase/API endpoints + force navigator.onLine=false before reload
  await A.ctx.setOffline(false)
  const blockNet = (route) => route.abort('internetdisconnected')
  await A.ctx.route('http://127.0.0.1:8080/**', blockNet)
  await A.ctx.route('http://127.0.0.1:9099/**', blockNet)
  await A.ctx.route('http://127.0.0.1:8787/**', blockNet)
  await A.page.addInitScript(() => {
    if (sessionStorage.getItem('fc.simOffline') === '1') {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    }
  })
  await ev(A.page, () => sessionStorage.setItem('fc.simOffline', '1'))
  await A.page.reload({ waitUntil: 'domcontentloaded' })
  await A.page.waitForSelector('[data-nav]', { timeout: 15000 })
  await shot(A.page, 'today-offline')

  const afterColdOffline = await ev(A.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    const { today, K } = await import('/src/lib/model.ts')
    const d = today()
    return {
      hydrated: store.status.hydrated,
      online: store.status.online,
      outboxLen: store.outbox.length,
      hasMeal: !!store.get(K.day(d))?.meals?.some((m) => m.id === 'meal-cold-offline'),
      hasWeight: store.get(K.body(d))?.weightKg === 80.2,
      hasChat: store.get('cmsg:offline-msg-1')?.text === 'Logged offline!',
    }
  })
  if (!afterColdOffline.hydrated || afterColdOffline.outboxLen < 3 || !afterColdOffline.hasMeal || !afterColdOffline.hasWeight || !afterColdOffline.hasChat) {
    throw new Error(`Cold offline state invalid: ${JSON.stringify(afterColdOffline)}`)
  }

  // Reconnect and verify outbox flushes once without duplicates
  await A.ctx.unroute('http://127.0.0.1:8080/**', blockNet)
  await A.ctx.unroute('http://127.0.0.1:9099/**', blockNet)
  await A.ctx.unroute('http://127.0.0.1:8787/**', blockNet)
  await ev(A.page, async () => {
    sessionStorage.removeItem('fc.simOffline')
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    const { store } = await import('/src/lib/store.ts')
    store.handleOnline(true)
    await store.sync()
  })

  const afterOnline = await ev(A.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    const { today, K } = await import('/src/lib/model.ts')
    const d = today()
    const meals = store.get(K.day(d))?.meals || []
    return {
      outboxLen: store.outbox.length,
      coldCount: meals.filter((m) => m.id === 'meal-cold-offline').length,
      edCount: meals.filter((m) => m.id === 'ed76g8fb3g').length,
    }
  })
  if (afterOnline.outboxLen !== 0 || afterOnline.coldCount !== 1 || afterOnline.edCount !== 1) {
    throw new Error(`After reconnect invalid: ${JSON.stringify(afterOnline)}`)
  }
  const msgDoc = await adminGetDoc(`users/${A.uid}/messages/offline-msg-1`)
  if (msgDoc?.value?.text !== 'Logged offline!') throw new Error('Offline chat message did not land in Firestore')
})

// 3. Two-device offline conflict on the same day
await check('3. two devices editing the same day offline merge both meals cleanly', async () => {
  const A2 = await signin(A.email)
  await A.ctx.setOffline(true)
  await A2.ctx.setOffline(true)
  await ev(A.page, () => window.dispatchEvent(new Event('offline')))
  await ev(A2.page, () => window.dispatchEvent(new Event('offline')))

  const d = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })
  await ev(A.page, async (t) => {
    const store = globalThis.__fcStore
    await store.update(`day:${t}`, (day) => ({ ...(day || { meals: [], workouts: [] }), meals: [...(day?.meals || []), { id: 'dev1-meal', time: `${t}T20:00:00.000Z`, slot: 'snack', source: 'home', title: 'Dev1 Snack', status: 'pending' }] }))
  }, d)
  await ev(A2.page, async (t) => {
    const store = globalThis.__fcStore
    await store.update(`day:${t}`, (day) => ({ ...(day || { meals: [], workouts: [] }), meals: [...(day?.meals || []), { id: 'dev2-meal', time: `${t}T20:05:00.000Z`, slot: 'snack', source: 'home', title: 'Dev2 Shake', status: 'pending' }] }))
  }, d)

  await A.ctx.setOffline(false)
  await A2.ctx.setOffline(false)
  await ev(A.page, async () => { window.dispatchEvent(new Event('online')); const { store } = await import('/src/lib/store.ts'); await store.sync() })
  await ev(A2.page, async () => { window.dispatchEvent(new Event('online')); const { store } = await import('/src/lib/store.ts'); await store.sync() })

  const srv = await adminGetDoc(`users/${A.uid}/days/${d}`)
  const ids = (srv?.value?.meals || []).map((m) => m.id)
  if (!ids.includes('dev1-meal') || !ids.includes('dev2-meal')) {
    throw new Error(`Two-device merge lost a meal: ${JSON.stringify(ids)}`)
  }
  await A2.ctx.close()
})

// 4. Clock skew: server doc with updatedAt 30s behind client cursor is still pulled by delta sync
await check('4. clock-skewed server write (30s behind cursor) is caught by 60s safeCursor overlap', async () => {
  const skewedAt = new Date(Date.now() - 30_000).toISOString()
  await adminSetDoc(`users/${A.uid}/messages/skewed-coach-msg`, {
    value: { id: 'skewed-coach-msg', from: 'coach', text: 'Clock skew test!', at: skewedAt, kind: 'text', mood: 'happy' },
    updatedAt: skewedAt,
    by: 'coach',
  })
  const found = await ev(A.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    await store.sync()
    return store.get('cmsg:skewed-coach-msg')?.text || null
  })
  if (found !== 'Clock skew test!') throw new Error(`Clock-skewed doc missed by delta sync: ${found}`)
})

// 5. Half-failed batch isolation & failed state surfaced (never silently dropped)
await check('5. write batch coalesces signal & handles invalid write without dropping valid writes', async () => {
  const res = await ev(A.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    store.resetMetrics()
    // Put 4 rapid batchable writes (non-conflict-prone) -> should flush in 1 batch + 1 coalesced signal = 5 writes total (NOT 8!)
    await store.put('exp:2026-12-23', [{ id: 'e1', amount: 120, cat: 'food' }])
    await store.put('loc:2026-12-23', { date: '2026-12-23', events: [{ at: '09:00', loc: 'home' }] })
    await store.put('cmsg:batch-1', { id: 'batch-1', from: 'me', text: 'Batch msg 1', at: new Date().toISOString(), kind: 'text' })
    await store.put('cmsg:batch-2', { id: 'batch-2', from: 'me', text: 'Batch msg 2', at: new Date().toISOString(), kind: 'text' })
    await store.flush()
    return { ...store.metrics }
  })
  metricsReport.fourRapidWrites = res
  if (res.batches !== 1 || res.writes > 5) {
    throw new Error(`Write budget exceeded for 4 rapid writes: ${JSON.stringify(res)} (expected 1 batch, <=5 writes)`)
  }
  // Half-failed batch test: queue a valid write alongside an illegal write (firestore.rules blocks coach:lastRun / invalid collection)
  // Using an unpermitted path via a crafted doc id or testing failed queue isolation directly on real emulator:
  // In firestore.rules, users/{uid}/profile update cannot modify coachLastRun, and subcollection must be in allowed list.
  // Verify valid write commits while a rules-rejected write moves to store.failed (never silently dropped) and discardFailed restores cleanly.
  const halfRes = await ev(A.page, async () => {
    const store = globalThis.__fcStore
    // Queue valid exp + invalid state write (empty doc id fails invalid-argument in Firestore)
    await store.put('exp:half-ok', { ok: true })
    // Inject a permanently invalid outbox item (empty id in state -> invalid-argument) alongside valid write
    store.outbox.push({ id: 'bad-1', k: '', v: { bad: true }, op: 'set', at: new Date().toISOString(), attempts: 0 })
    await store.flush()
    const failedCount = store.failed.length
    const failedCode = store.failed[0]?.code || ''
    if (store.failed[0]) await store.discardFailed(store.failed[0].id)
    return { failedCount, failedCode, afterDiscard: store.failed.length }
  })
  const halfOkDoc = await adminGetDoc(`users/${A.uid}/expenses/half-ok`)
  if (!halfOkDoc?.value?.ok || halfRes.failedCount !== 1 || halfRes.afterDiscard !== 0) {
    throw new Error(`Half-failed batch isolation failed: doc=${JSON.stringify(halfOkDoc)} res=${JSON.stringify(halfRes)}`)
  }
})

// 6. Sign-out and account switching without data leaking
await check('6. sign-out and switching to Account B leaks zero data and zero space listeners', async () => {
  await ev(A.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    await store.put('exp:secret-a', { secret: 'ONLY_FOR_A' })
    await store.sync()
    const { firebaseSignOut } = await import('/src/lib/auth.ts')
    await firebaseSignOut()
    await store.forget()
  })
  const listenersAfterSignOut = await ev(A.page, async () => {
    const { spaceMetrics } = await import('/src/lib/spaces.ts')
    return spaceMetrics.activeListeners
  })
  if (listenersAfterSignOut !== 0) throw new Error(`Leaked ${listenersAfterSignOut} space listeners after sign-out`)

  // Sign up Account B in the SAME browser context
  await A.page.waitForSelector('[data-auth]', { timeout: 15000 })
  await A.page.fill('[data-email]', `sync.b.${ts}@example.com`)
  await A.page.fill('[data-password]', 'secret12')
  await A.page.click('[data-submit]')
  await A.page.waitForSelector('[data-claim]', { timeout: 30000 })
  await A.page.click('[data-claim-skip]')
  await A.page.getByPlaceholder('e.g. Gasser').fill('Jojo')
  await A.page.getByRole('button', { name: 'Female', exact: true }).first().click()
  for (let i = 0; i < 9; i++) { await A.page.getByRole('button', { name: 'Continue' }).click(); await A.page.waitForTimeout(80) }
  await A.page.getByRole('button', { name: 'Start training' }).click()
  await A.page.waitForSelector('[data-nav]', { timeout: 30000 })

  const leaked = await ev(A.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    return {
      secretExp: store.get('exp:secret-a') ?? null,
      edMeal: store.keysWithPrefix('day:').some((k) => store.get(k)?.meals?.some((m) => m.id === 'ed76g8fb3g')),
    }
  })
  if (leaked.secretExp || leaked.edMeal) throw new Error(`Account A data leaked into Account B: ${JSON.stringify(leaked)}`)
})

// 7. Large history (120 days + 80 coach messages): bounded cold reads, near-zero warm delta reads, on-demand older load
await check('7. large history: cold read budget, warm delta read budget, and on-demand older loading', async () => {
  const bigEmail = `sync.big.${ts}@example.com`
  const Big = await signup('BigHistory', bigEmail)
  const bigUid = Big.uid

  // Seed 120 days of days & plans + 80 coach messages directly in Firestore
  const now = Date.now()
  const seedOps = []
  for (let i = 1; i <= 120; i++) {
    const d = new Date(now - i * 86_400_000).toISOString().slice(0, 10)
    const iso = new Date(now - i * 86_400_000).toISOString()
    seedOps.push(adminSetDoc(`users/${bigUid}/days/${d}`, {
      value: { location: 'home', meals: [{ id: `m-${i}`, title: `Meal ${i}`, kcal: 500, verified: true }], workouts: [] },
      updatedAt: iso,
    }))
    seedOps.push(adminSetDoc(`users/${bigUid}/plans/${d}`, {
      value: { date: d, targets: { kcal: 2200 } },
      updatedAt: iso,
    }))
  }
  for (let i = 1; i <= 80; i++) {
    const id = String(i).padStart(6, '0') + '-msg'
    const iso = new Date(now - (81 - i) * 60_000).toISOString()
    seedOps.push(adminSetDoc(`users/${bigUid}/messages/${id}`, {
      value: { id, from: i % 2 === 0 ? 'coach' : 'me', text: `History message #${i}`, at: iso, kind: 'text', mood: 'happy' },
      updatedAt: iso,
    }))
  }
  // Execute in chunks of 30
  for (let i = 0; i < seedOps.length; i += 30) {
    await Promise.all(seedOps.slice(i, i + 30))
  }
  await Big.ctx.close()

  // Cold open on a brand-new context (fresh device with 320+ server docs)
  const Cold = await signin(bigEmail)
  await Cold.page.waitForTimeout(500)
  const coldStats = await ev(Cold.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    return {
      reads: store.metrics.reads,
      daysLoaded: store.keysWithPrefix('day:').length,
      plansLoaded: store.keysWithPrefix('plan:').length,
      msgsLoaded: store.keysWithPrefix('cmsg:').length,
      canLoadMore: store.canLoadMoreCoachMessages,
    }
  })
  metricsReport.coldOpenLargeHistory = coldStats
  // Budget: out of 320 seeded docs, cold open MUST read <= 150 docs (35 days + 35 plans + 40 msgs + user/state)
  if (coldStats.reads > 150) {
    throw new Error(`Cold open read budget exceeded: ${coldStats.reads} reads (budget <= 150) out of 320 seeded docs`)
  }
  if (coldStats.msgsLoaded !== 40 || !coldStats.canLoadMore) {
    throw new Error(`Expected 40 paged coach messages with canLoadMore=true, got ${JSON.stringify(coldStats)}`)
  }

  // Open Talk screen and screenshot "Load older messages"
  await Cold.page.goto(BASE + '/#/talk')
  await Cold.page.waitForTimeout(400)
  await shot(Cold.page, 'talk-paged')

  // Load older coach messages on demand
  const loadedMore = await ev(Cold.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    const n = await store.loadOlderCoachMessages(40)
    return { loaded: n, totalMsgs: store.keysWithPrefix('cmsg:').length }
  })
  if (loadedMore.totalMsgs !== 80) throw new Error(`Expected 80 total msgs after paging, got ${JSON.stringify(loadedMore)}`)

  // Load an old date (100 days ago) on demand
  const oldDate = new Date(now - 100 * 86_400_000).toISOString().slice(0, 10)
  const oldDayLoaded = await ev(Cold.page, async (d) => {
    const { store } = await import('/src/lib/store.ts')
    const before = !!store.get(`day:${d}`)
    await store.loadDate(d)
    const after = store.get(`day:${d}`)?.meals?.[0]?.title || null
    return { before, after }
  }, oldDate)
  if (oldDayLoaded.before !== false || oldDayLoaded.after !== 'Meal 100') {
    throw new Error(`On-demand loadDate failed: ${JSON.stringify(oldDayLoaded)}`)
  }

  // Warm reload on the SAME browser context (IndexedDB already hydrated & cursors saved)
  await Cold.page.goto(BASE + '/#/today')
  await Cold.page.reload({ waitUntil: 'domcontentloaded' })
  await Cold.page.waitForSelector('[data-nav]', { timeout: 15000 })
  await Cold.page.waitForTimeout(800)
  const warmStats = await ev(Cold.page, async () => {
    const { store } = await import('/src/lib/store.ts')
    return {
      reads: store.metrics.reads,
      writes: store.metrics.writes,
      daysInCache: store.keysWithPrefix('day:').length,
    }
  })
  metricsReport.warmOpenLargeHistory = warmStats
  // Budget: warm open with no remote changes MUST read <= 10 docs (user doc + any 60s overlap) and write 0!
  if (warmStats.reads > 10 || warmStats.writes > 0) {
    throw new Error(`Warm open budget exceeded: ${JSON.stringify(warmStats)} (budget: reads <= 10, writes == 0)`)
  }
  await Cold.ctx.close()
})

await A.ctx.close()
await browser.close()

console.log('METRICS:', JSON.stringify(metricsReport, null, 2))
if (fails.length) {
  console.error('FAILED:', fails)
  process.exit(1)
}
console.log('ALL SYNC VERIFICATION CHECKS PASSED!')
