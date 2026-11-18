// Signing mode for /api/media/sign. No network: S3 presign and CloudFront sign are local.
import { generateKeyPairSync } from 'node:crypto'
import assert from 'node:assert/strict'

process.env.S3_BUCKET = 'fitness-coach-media-euc1'
process.env.AWS_REGION = 'eu-central-1'
process.env.AWS_ACCESS_KEY_ID = 'AKIATESTEXAMPLE'
process.env.AWS_SECRET_ACCESS_KEY = 'secretsecretsecretsecretsecretse'
delete process.env.CLOUDFRONT_DOMAIN
delete process.env.CLOUDFRONT_KEY_PAIR_ID
delete process.env.CLOUDFRONT_PRIVATE_KEY
delete process.env.MEDIA_DRIVER

const { signGet } = await import('../app/api/_lib/media.ts')
const key = 'users/abc/media/photo.jpg'
const ttl = 6 * 60 * 60 * 1000

function nearSixHours(iso) {
  const drift = Math.abs(Date.parse(iso) - Date.now() - ttl)
  assert.ok(drift < 10_000, `expiry ${iso} is ${drift}ms off a 6h window`)
}

const s3 = await signGet([key])
assert.match(s3[key].url, /^https:\/\/fitness-coach-media-euc1\.s3\.eu-central-1\.amazonaws\.com\/users\/abc\/media\/photo\.jpg/)
assert.match(s3[key].url, /X-Amz-Expires=21600/)
assert.doesNotMatch(s3[key].url, /cloudfront/i)
nearSixHours(s3[key].expires)

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
process.env.CLOUDFRONT_DOMAIN = 'https://d111.cloudfront.net/'
process.env.CLOUDFRONT_KEY_PAIR_ID = 'KTEST'
process.env.CLOUDFRONT_PRIVATE_KEY = privateKey.export({ type: 'pkcs1', format: 'pem' })
const cf = await signGet([key])
assert.match(cf[key].url, /^https:\/\/d111\.cloudfront\.net\/users\/abc\/media\/photo\.jpg\?/)
assert.match(cf[key].url, /Key-Pair-Id=KTEST/)
nearSixHours(cf[key].expires)

delete process.env.CLOUDFRONT_PRIVATE_KEY
await assert.rejects(() => signGet([key]), /signing key is missing/)

process.env.MEDIA_DRIVER = 'memory'
delete process.env.CLOUDFRONT_DOMAIN
const local = await signGet([key])
assert.match(local[key].url, /^\/api\/media\/raw\?op=get&/)
nearSixHours(local[key].expires)

console.log('media sign: s3 fallback, cloudfront flip, memory adapter')
