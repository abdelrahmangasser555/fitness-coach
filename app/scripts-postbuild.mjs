import fs from 'node:fs'; import path from 'node:path'
const dist = 'dist'; const files = []
;(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (!e.name.startsWith('.')) walk(f) } else files.push(path.relative(dist, f).split(path.sep).join('/')) } })(dist)
// exercise illustrations (assets/ex-*) are fetched on demand and cached at runtime, not precached
const pre = files.filter((f) => /^(assets\/|icons\/(icon|apple|favicon|badge|n-)|manifest)/.test(f) && !/^assets\/ex-/.test(f))
let sw = fs.readFileSync(path.join(dist, 'sw.js'), 'utf8')
sw = sw.replace('/*__PRECACHE__*/[]', JSON.stringify(pre.map((f) => './' + f))).replace('__VERSION__', Date.now().toString(36))
fs.writeFileSync(path.join(dist, 'sw.js'), sw)
console.log('precache', pre.length, 'files; .herenow present:', fs.existsSync(path.join(dist, '.herenow/data.json')))
