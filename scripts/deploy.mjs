#!/usr/bin/env node
// Deploy a directory (including .herenow/ manifests) to here.now via the REST API.
// Usage: node scripts/deploy.mjs <dir> [slug]
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const dir = process.argv[2]; let slug = process.argv[3];
const key = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.herenow/config.json'))).apiKey;
const API = 'https://here.now/api/v1';
const types = { html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8', mjs:'text/javascript; charset=utf-8', css:'text/css; charset=utf-8', json:'application/json; charset=utf-8', webmanifest:'application/manifest+json; charset=utf-8', svg:'image/svg+xml', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', ico:'image/x-icon', txt:'text/plain; charset=utf-8', woff2:'font/woff2', md:'text/markdown; charset=utf-8' };
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else { const rel = path.relative(dir, f).split(path.sep).join('/'); const ext = e.name.split('.').pop().toLowerCase(); files.push({ path: rel, size: fs.statSync(f).size, contentType: types[ext] || 'application/octet-stream' }); } } })(dir);
const h = { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'X-HereNow-Client': 'grok-bot' };
const body = { files };
const r = await fetch(slug ? `${API}/publish/${slug}` : `${API}/publish`, { method: slug ? 'PUT' : 'POST', headers: h, body: JSON.stringify(body) });
const data = await r.json();
if (!r.ok) { console.error(r.status, JSON.stringify(data)); process.exit(1); }
slug = data.slug || slug; const up = data.upload;
let n = 0;
const queue = [...up.uploads];
const putOne = async (u) => { for (let a = 0; ; a++) { try { const res = await fetch(u.url, { method: 'PUT', headers: u.headers || { 'Content-Type': files.find(f => f.path === u.path).contentType }, body: fs.readFileSync(path.join(dir, u.path)), signal: AbortSignal.timeout(60000) }); if (!res.ok) throw new Error(`upload ${u.path} ${res.status}`); n++; return } catch (e) { if (a >= 4) throw e; await new Promise(r => setTimeout(r, 1500 * (a + 1))) } } };
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await putOne(queue.shift()) }));
const fin = await fetch(up.finalizeUrl, { method: 'POST', headers: h, body: JSON.stringify({ versionId: up.versionId }) });
const fd = await fin.json();
console.log(JSON.stringify({ slug, uploaded: n, of: files.length, skipped: up.skipped?.length, finalize: fd }, null, 2));
