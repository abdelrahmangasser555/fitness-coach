// Media bytes live in a private S3 bucket.
// Reads are CloudFront signed URLs when CLOUDFRONT_DOMAIN is set, otherwise
// S3 presigned GET URLs with the same lifetime. The client only stores the URL.
// Without AWS credentials (local tests) an in-memory adapter serves the same API.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { GetObjectCommand, PutObjectCommand, DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl as presignS3 } from '@aws-sdk/s3-request-presigner'
import { getSignedUrl as signCloudFront } from '@aws-sdk/cloudfront-signer'

export const MAX_BYTES = 40 * 1024 * 1024
const PUT_TTL = 5 * 60
const GET_TTL = 6 * 60 * 60

const KEY = /^(users\/[A-Za-z0-9_-]+\/[a-z0-9-]+\/[A-Za-z0-9._-]{1,180}|shared\/(threads|families|groups|cards|couples)\/[A-Za-z0-9_-]+\/[a-z0-9-]+\/[A-Za-z0-9._-]{1,180})$/

export function validKey(key: string) {
  return typeof key === 'string' && key.length < 400 && !key.includes('..') && KEY.test(key)
}

const mem = new Map<string, { body: Buffer; type: string }>()
const secret = () => process.env.MEDIA_SECRET || process.env.CRON_SECRET || 'dev-media'

export function s3Enabled() {
  return !!(process.env.S3_BUCKET && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.MEDIA_DRIVER !== 'memory')
}

function s3() {
  return new S3Client({
    region: process.env.AWS_REGION || 'eu-central-1',
    credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID || '', secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '' },
  })
}
function bucket() { return process.env.S3_BUCKET || '' }

function mac(op: string, key: string, exp: number) {
  return createHmac('sha256', secret()).update(`${op}\n${key}\n${exp}`).digest('hex')
}
export function localToken(op: 'put' | 'get', key: string, exp: number) {
  return mac(op, key, exp)
}
export function checkLocalToken(op: 'put' | 'get', key: string, exp: number, token: string) {
  if (!exp || exp < Date.now()) return false
  const a = Buffer.from(mac(op, key, exp))
  const b = Buffer.from(token || '')
  return a.length === b.length && timingSafeEqual(a, b)
}

function localUrl(op: 'put' | 'get', key: string) {
  const exp = Date.now() + (op === 'put' ? PUT_TTL : GET_TTL) * 1000
  const t = localToken(op, key, exp)
  return { url: `/api/media/raw?op=${op}&key=${encodeURIComponent(key)}&exp=${exp}&t=${t}`, expires: new Date(exp).toISOString() }
}

export async function presignPut(key: string, contentType: string, contentLength: number) {
  if (!s3Enabled()) {
    const { url, expires } = localUrl('put', key)
    return { url, headers: { 'content-type': contentType }, expires, key }
  }
  const url = await presignS3(s3(), new PutObjectCommand({
    Bucket: bucket(), Key: key, ContentType: contentType, ContentLength: contentLength,
  }), { expiresIn: PUT_TTL })
  return { url, headers: { 'content-type': contentType }, expires: new Date(Date.now() + PUT_TTL * 1000).toISOString(), key }
}

/** CloudFront only when the domain is set. Missing key material is a config error, not a silent S3 fallback. */
function cloudFront() {
  const domain = (process.env.CLOUDFRONT_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (!domain) return null
  const keyPairId = (process.env.CLOUDFRONT_KEY_PAIR_ID || '').trim()
  const privateKey = (process.env.CLOUDFRONT_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim()
  if (!keyPairId || !privateKey) throw new Error('CLOUDFRONT_DOMAIN is set but the signing key is missing')
  return { domain, keyPairId, privateKey }
}

export async function signGet(keys: string[]) {
  const out: Record<string, { url: string; expires: string }> = {}
  const expires = new Date(Date.now() + GET_TTL * 1000).toISOString()
  const cf = s3Enabled() ? cloudFront() : null
  for (const key of keys) {
    if (!s3Enabled()) { out[key] = { url: localUrl('get', key).url, expires }; continue }
    if (!cf) {
      const url = await presignS3(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: GET_TTL })
      out[key] = { url, expires }
      continue
    }
    const url = signCloudFront({ url: `https://${cf.domain}/${key}`, keyPairId: cf.keyPairId, privateKey: cf.privateKey, dateLessThan: expires })
    out[key] = { url, expires }
  }
  return out
}

export async function putObject(key: string, body: Buffer, contentType = 'application/octet-stream') {
  if (!s3Enabled()) { mem.set(key, { body, type: contentType }); return }
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }))
}
export async function getObject(key: string): Promise<Buffer | null> {
  if (!s3Enabled()) return mem.get(key)?.body ?? null
  try {
    const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }))
    const bytes = await res.Body?.transformToByteArray()
    return bytes ? Buffer.from(bytes) : null
  } catch { return null }
}
export function putLocal(key: string, body: Buffer, contentType: string) { mem.set(key, { body, type: contentType }) }
export function getLocal(key: string) { return mem.get(key) ?? null }

export async function deleteKeys(keys: string[]) {
  const list = [...new Set(keys.filter(Boolean))]
  if (!list.length) return 0
  if (!s3Enabled()) { let n = 0; for (const k of list) if (mem.delete(k)) n++; return n }
  for (let i = 0; i < list.length; i += 1000) {
    await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: list.slice(i, i + 1000).map((Key) => ({ Key })) } }))
  }
  return list.length
}
export async function deletePrefix(prefix: string) {
  if (!s3Enabled()) {
    const keys = [...mem.keys()].filter((k) => k.startsWith(prefix))
    return deleteKeys(keys)
  }
  let n = 0
  let token: string | undefined
  do {
    const page = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }))
    const keys = (page.Contents || []).map((o) => o.Key!).filter(Boolean)
    n += await deleteKeys(keys)
    token = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (token)
  return n
}
