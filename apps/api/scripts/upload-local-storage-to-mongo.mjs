/**
 * Copies files saved with STORAGE_DRIVER=local into MongoDB GridFS (bucket "storage") under the same
 * keys, so records created while files lived on local disk (ad creatives, documents) keep working
 * after switching to STORAGE_DRIVER=mongo. Files already in GridFS are skipped, so it is safe to rerun.
 *
 * Usage, from apps/api (MONGO_URI must be the database the website uses):
 *   node --env-file=../../.env scripts/upload-local-storage-to-mongo.mjs [--dry-run] [--dir .local-storage]
 */
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { mongo } = require('mongoose');

const BUCKET = 'storage'; // GRIDFS_BUCKET in src/core/storage/storage.service.ts
const AREAS = ['quarantine', 'clean', 'exports', 'public'];
const KEY_FILE = /^[a-f0-9]{24}$/;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const dirArg = args.indexOf('--dir');
const root = resolve(dirArg >= 0 ? args[dirArg + 1] : process.env.LOCAL_STORAGE_DIR || '.local-storage');

if (!process.env.MONGO_URI) {
  console.error('MONGO_URI must be set (see usage at the top).');
  process.exit(1);
}
if (!existsSync(root)) {
  console.error(`Local storage folder not found: ${root}`);
  process.exit(1);
}

async function contentTypeOf(file) {
  try {
    return JSON.parse(await readFile(`${file}.meta.json`, 'utf8')).contentType ?? 'application/octet-stream';
  } catch {
    return 'application/octet-stream';
  }
}

const client = new mongo.MongoClient(process.env.MONGO_URI);
await client.connect();
const db = client.db(); // the database named in MONGO_URI
const bucket = new mongo.GridFSBucket(db, { bucketName: BUCKET });
console.log(`Database "${db.databaseName}", folder ${root}${dryRun ? ' (dry run)' : ''}`);

const counts = { uploaded: 0, skipped: 0, failed: 0 };
for (const area of AREAS) {
  const dir = join(root, area);
  if (!existsSync(dir)) continue;
  for (const name of (await readdir(dir)).filter((n) => KEY_FILE.test(n))) {
    const key = `${area}/${name}`;
    try {
      if (await bucket.find({ filename: key }).limit(1).hasNext()) {
        counts.skipped++;
        continue;
      }
      const file = join(dir, name);
      const contentType = await contentTypeOf(file);
      if (!dryRun) {
        const body = await readFile(file);
        await new Promise((done, fail) => {
          bucket
            .openUploadStream(key, { metadata: { contentType } })
            .on('error', fail)
            .on('finish', done)
            .end(body);
        });
      }
      counts.uploaded++;
      console.log(`${dryRun ? 'would upload' : 'uploaded'}  ${key}  (${contentType})`);
    } catch (err) {
      counts.failed++;
      console.error(`failed  ${key}: ${err?.message ?? err}`);
    }
  }
}

await client.close();
console.log(
  `${dryRun ? 'Dry run: ' : ''}${counts.uploaded} to upload/uploaded, ${counts.skipped} already stored, ${counts.failed} failed.`,
);
process.exit(counts.failed ? 1 : 0);
