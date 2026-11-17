// Checks every stored exercise video (catalog.ts VIDEOS + videos-auto.ts) via YouTube oEmbed.
// 200 = exists and embeddable; 401 = embedding disabled; 404 = removed/private. Usage: node scripts/check_videos.mjs
const C = await import('../app/src/lib/catalog.ts'); const { VIDEOS_AUTO } = await import('../app/src/lib/videos-auto.ts')
const all = [...Object.entries(C.VIDEOS).map(([k, v]) => [k, v, 'hand']), ...Object.entries(VIDEOS_AUTO).map(([k, v]) => [k, v, 'auto'])]
const bad = []; const q = [...all]
await Promise.all(Array.from({ length: 12 }, async () => { while (q.length) { const [k, v, src] = q.shift(); const id = v.split('|')[0]
  const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id)); if (r.status !== 200) bad.push({ exercise: k, id, src, status: r.status }) } }))
console.log(JSON.stringify({ checked: all.length, bad }, null, 2)); process.exit(bad.length ? 1 : 0)
