// Local API server for Vite and Playwright. Same handlers Vercel runs.
// Env is set before the handlers load so the Admin SDK sees the emulators.
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099'
process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199'
process.env.FIREBASE_PROJECT_ID ||= 'demo-fitness-coach'
process.env.GCLOUD_PROJECT ||= 'demo-fitness-coach'
process.env.COACH_API_TOKEN ||= 'dev-coach-token'
process.env.CRON_SECRET ||= 'dev-cron'
process.env.MEDIA_DRIVER ||= 'memory'

const { createServer } = await import('node:http')
const { default: coach } = await import('../app/api/coach/[cmd].ts')
const { default: notify } = await import('../app/api/notify.ts')
const { default: chat } = await import('../app/api/chat.ts')
const { default: del } = await import('../app/api/account/delete.ts')
const { default: claim } = await import('../app/api/account/claim.ts')
const { default: remind } = await import('../app/api/cron/remind.ts')
const { default: google } = await import('../app/api/dev/google.ts')
const { default: uploadUrl } = await import('../app/api/media/upload-url.ts')
const { default: signMedia } = await import('../app/api/media/sign.ts')
const { default: rawMedia } = await import('../app/api/media/raw.ts')
const { default: progress } = await import('../app/api/progress.ts')

const routes = [
  [/^\/api\/coach\/([^/?]+)/, coach, 'cmd'],
  [/^\/api\/notify$/, notify],
  [/^\/api\/chat$/, chat],
  [/^\/api\/account\/delete$/, del],
  [/^\/api\/account\/claim$/, claim],
  [/^\/api\/cron\/remind$/, remind],
  [/^\/api\/dev\/google$/, google],
  [/^\/api\/media\/upload-url$/, uploadUrl],
  [/^\/api\/media\/sign$/, signMedia],
  [/^\/api\/media\/raw$/, rawMedia],
  [/^\/api\/progress$/, progress],
]

function wrap(handler, req, res, query) {
  req.query = query
  const raw = req.url.startsWith('/api/media/raw')
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', async () => {
    const buf = Buffer.concat(chunks)
    if (raw) req.body = buf
    else { try { req.body = buf.length ? JSON.parse(buf.toString('utf8') || '{}') : {} } catch { req.body = {} } }
    let status = 200
    const headers = { 'access-control-allow-origin': '*' }
    const fake = {
      status(n) { status = n; return fake },
      setHeader(k, v) { headers[k.toLowerCase()] = v },
      json(o) { res.writeHead(status, { ...headers, 'content-type': 'application/json' }); res.end(JSON.stringify(o)) },
      end(body) { if (!headers['content-type']) headers['content-type'] = 'text/plain'; res.writeHead(status, headers); res.end(body) },
    }
    try { await handler(req, fake) } catch (e) { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })) }
  })
}

const port = Number(process.env.PORT || 8787)
createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type' }); res.end(); return }
  const url = new URL(req.url, 'http://localhost')
  for (const [re, handler, key] of routes) {
    const m = url.pathname.match(re)
    if (!m) continue
    const query = Object.fromEntries(url.searchParams)
    if (key) query[key] = m[1]
    wrap(handler, req, res, query)
    return
  }
  res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'not found' }))
}).listen(port, '127.0.0.1', () => console.log(`api http://127.0.0.1:${port}`))
