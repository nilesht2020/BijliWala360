/**
 * Copies files saved with STORAGE_DRIVER=local into the S3 bucket under the same keys, so records
 * created while files lived on local disk (ad creatives, documents) keep working after switching to
 * STORAGE_DRIVER=s3. Objects already in the bucket are skipped, so it is safe to run again.
 *
 * Usage, from apps/api (put the production S3_* values in a git-ignored file such as ../../.env.s3):
 *   node --env-file=../../.env.s3 scripts/upload-local-storage.mjs [--dry-run] [--dir .local-storage]
 *
 * Reads S3_BUCKET, S3_REGION, S3_ENDPOINT (omit for AWS), S3_FORCE_PATH_STYLE, S3_ACCESS_KEY_ID and
 * S3_SECRET_ACCESS_KEY from the environment.
 */
import { HeadBucketCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const AREAS = ['quarantine', 'clean', 'exports', 'public'];
const KEY_FILE = /^[a-f0-9]{24}$/;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const dirArg = args.indexOf('--dir');
const root = resolve(dirArg >= 0 ? args[dirArg + 1] : process.env.LOCAL_STORAGE_DIR || '.local-storage');

const env = process.env;
if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
  console.error('S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be set (see usage at the top).');
  process.exit(1);
}
if (env.S3_ENDPOINT && /localhost|127\.0\.0\.1/.test(env.S3_ENDPOINT)) {
  console.error(`S3_ENDPOINT points at ${env.S3_ENDPOINT}; pass the production bucket settings instead.`);
  process.exit(1);
}
if (!existsSync(root)) {
  console.error(`Local storage folder not found: ${root}`);
  process.exit(1);
}

const bucket = env.S3_BUCKET;
const s3 = new S3Client({
  region: env.S3_REGION || 'ap-south-1',
  ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
  forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
});

async function exists(key) {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (err) {
    if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) return false;
    throw err;
  }
}

async function contentTypeOf(file) {
  try {
    return JSON.parse(await readFile(`${file}.meta.json`, 'utf8')).contentType;
  } catch {
    return 'application/octet-stream';
  }
}

await s3.send(new HeadBucketCommand({ Bucket: bucket })).catch((err) => {
  const status = err?.$metadata?.httpStatusCode;
  const hint =
    status === 403
      ? ' (check the access key and its bucket permissions)'
      : status === 404
        ? ' (no such bucket in this region)'
        : '';
  console.error(`Cannot reach bucket "${bucket}": ${err?.name ?? err}${hint}`);
  process.exit(1);
});

const counts = { uploaded: 0, skipped: 0, failed: 0 };
for (const area of AREAS) {
  const dir = join(root, area);
  if (!existsSync(dir)) continue;
  for (const name of (await readdir(dir)).filter((n) => KEY_FILE.test(n))) {
    const key = `${area}/${name}`;
    try {
      if (await exists(key)) {
        counts.skipped++;
        continue;
      }
      const file = join(dir, name);
      const contentType = await contentTypeOf(file);
      if (!dryRun) {
        await s3.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: await readFile(file),
            ContentType: contentType,
            ServerSideEncryption: 'AES256',
          }),
        );
      }
      counts.uploaded++;
      console.log(`${dryRun ? 'would upload' : 'uploaded'}  ${key}  (${contentType})`);
    } catch (err) {
      counts.failed++;
      console.error(`failed  ${key}: ${err?.name ?? err}`);
    }
  }
}

console.log(
  `${dryRun ? 'Dry run: ' : ''}${counts.uploaded} to upload/uploaded, ${counts.skipped} already in bucket, ${counts.failed} failed.`,
);
process.exit(counts.failed ? 1 : 0);
