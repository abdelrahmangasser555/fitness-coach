// Local stand-in for S3. Used when AWS credentials are not set. Production returns 404.
import { checkLocalToken, getLocal, putLocal, s3Enabled } from '../_lib/media.ts'

export default async function handler(req: any, res: any) {
  if (s3Enabled()) { res.status(404).json({ error: 'not found' }); return }
  const url = new URL(req.url || '/', 'http://localhost')
  const key = String(req.query?.key || url.searchParams.get('key') || '')
  const op = String(req.query?.op || url.searchParams.get('op') || '')
  const exp = Number(req.query?.exp || url.searchParams.get('exp') || 0)
  const t = String(req.query?.t || url.searchParams.get('t') || '')
  if (op !== 'put' && op !== 'get') { res.status(400).end(); return }
  if (!checkLocalToken(op, key, exp, t)) { res.status(403).end('forbidden'); return }
  if (req.method === 'PUT' && op === 'put') {
    const chunks: Buffer[] = []
    if (req.body && Buffer.isBuffer(req.body)) chunks.push(req.body)
    else if (req.body && typeof req.body === 'string') chunks.push(Buffer.from(req.body))
    else if (!req.body) {
      await new Promise<void>((resolve) => { req.on('data', (c: Buffer) => chunks.push(Buffer.from(c))); req.on('end', () => resolve()) })
    }
    putLocal(key, Buffer.concat(chunks), String(req.headers['content-type'] || 'application/octet-stream'))
    res.status(200).end('ok')
    return
  }
  if (req.method === 'GET' && op === 'get') {
    const hit = getLocal(key)
    if (!hit) { res.status(404).end('missing'); return }
    res.status(200)
    res.setHeader?.('content-type', hit.type)
    res.end(hit.body)
    return
  }
  res.status(405).end()
}
