#!/usr/bin/env node
// Coach CLI. Talks to the Fitness Coach HTTP API (/api/coach/*) instead of here.now.
// Command names and JSON shapes match the previous CLI so the bot routine can stay the same.
//   COACH_API_URL   default http://127.0.0.1:8787
//   COACH_API_TOKEN bearer token (or coachToken in ~/.fitness-coach/config.json)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOME = path.join(os.homedir(), '.fitness-coach')
const cfg = fs.existsSync(path.join(HOME, 'config.json')) ? JSON.parse(fs.readFileSync(path.join(HOME, 'config.json'), 'utf8')) : {}
const argv = process.argv.slice(2)
const cmd = argv[0]
const BASE = (process.env.COACH_API_URL || cfg.apiUrl || 'http://127.0.0.1:8787').replace(/\/$/, '')
const TOKEN = process.env.COACH_API_TOKEN || cfg.coachToken || 'dev-coach-token'

if (!cmd || cmd === '--help' || cmd === 'help') {
  console.log('Usage: node scripts/coach.mjs <cmd> [--user <id> | --sid FIT-…]  (see COACH_API.md)')
  process.exit(cmd ? 0 : 1)
}
if (cmd === 'new-id') {
  const A = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
  const r = new Uint8Array(12); crypto.getRandomValues(r)
  const c = Array.from(r, (b) => A[b % A.length]).join('')
  console.log(`FIT-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`)
  process.exit(0)
}

const flags = {}
const args = []
let mark = null
for (let i = 1; i < argv.length; i++) {
  const a = argv[i]
  if (a === '--mark') { mark = argv.slice(i + 1); break }
  if (a.startsWith('--')) {
    const name = a.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) { flags[name] = next; i++ }
    else flags[name] = true
  } else args.push(a)
}
const NO_USER = ['tick', 'users-scan', 'pending-deletions', 'deletion-done']
const sid = flags.sid || process.env.FC_SID || (NO_USER.includes(cmd) || (cmd === 'exercises' && !flags.user) ? undefined : cfg.sid)
if (cmd === 'import-image' && args[0] && !args[0].startsWith('@')) args[0] = fs.readFileSync(args[0]).toString('base64')
for (let i = 0; i < args.length; i++) if (args[i].startsWith('@')) args[i] = fs.readFileSync(args[i].slice(1), 'utf8')

const res = await fetch(`${BASE}/api/coach/${encodeURIComponent(cmd)}`, {
  method: 'POST',
  headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
  body: JSON.stringify({ args, flags, user: flags.user, sid, mark }),
})
const text = await res.text()
let data
try { data = JSON.parse(text) } catch { console.error(text); process.exit(1) }
if (!res.ok || data?.error && res.status >= 400) { console.error(data.error || text); process.exit(1) }
if (cmd === 'export-blob' || cmd === 'export-chat-media') {
  const file = args[1]
  if (!file) { console.error('missing output path'); process.exit(1) }
  fs.writeFileSync(file, Buffer.from(data.base64 || '', 'base64'))
  delete data.base64
  console.log(JSON.stringify({ ...data, file }, null, 2))
} else if (cmd === 'tick') console.log(JSON.stringify(data))
else console.log(JSON.stringify(data, null, 2))
