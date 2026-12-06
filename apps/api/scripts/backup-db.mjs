/**
 * Logical backup of the whole MongoDB database (Phase 11 backup and restore runbook,
 * docs/handover/BACKUP_RESTORE.md). Works against Atlas without the MongoDB Database Tools.
 *
 * Writes one gzipped Extended JSON file per collection (types such as ObjectId, Date and Binary
 * survive) plus manifest.json with document counts, indexes and collection options. GridFS
 * files (STORAGE_DRIVER=mongo) are ordinary collections, so uploaded documents are included.
 *
 * Usage, from apps/api:
 *   node --env-file=../../.env scripts/backup-db.mjs [--out ../../backups] [--exclude audit_logs,ad_events]
 * The folder is named after the database and the UTC time, e.g. backups/bijliwala-20261206T101500Z.
 * Backups hold personal data: store them encrypted and delete them on schedule.
 */
import { createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createGzip } from 'node:zlib';

const require = createRequire(import.meta.url);
const { mongo } = require('mongoose');
const { EJSON } = mongo.BSON;

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const outRoot = resolve(arg('--out') ?? '../../backups');
const exclude = new Set((arg('--exclude') ?? '').split(',').filter(Boolean));

if (!process.env.MONGO_URI) {
  console.error('MONGO_URI must be set (see usage at the top).');
  process.exit(1);
}

const stamp = new Date()
  .toISOString()
  .replace(/[-:]/g, '')
  .replace(/\.\d+Z$/, 'Z');
const client = new mongo.MongoClient(process.env.MONGO_URI);

try {
  await client.connect();
  const db = client.db();
  const dir = join(outRoot, `${db.databaseName}-${stamp}`);
  await mkdir(dir, { recursive: true });

  const infos = (await db.listCollections({}, { nameOnly: false }).toArray())
    .filter((c) => c.type === 'collection' && !c.name.startsWith('system.') && !exclude.has(c.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  const manifest = {
    format: 'bijliwala-backup/1',
    database: db.databaseName,
    takenAt: new Date().toISOString(),
    excluded: [...exclude],
    collections: [],
  };

  for (const info of infos) {
    const coll = db.collection(info.name);
    const file = `${info.name}.ejsonl.gz`;
    let count = 0;
    // A snapshot-free, collection-by-collection copy: run it in a quiet period (see the runbook).
    const cursor = coll.find({}, { batchSize: 1000 });
    async function* lines() {
      for await (const doc of cursor) {
        count += 1;
        yield `${EJSON.stringify(doc, { relaxed: false })}\n`;
      }
    }
    await pipeline(Readable.from(lines()), createGzip(), createWriteStream(join(dir, file)));
    const indexes = (await coll.indexes()).filter((ix) => ix.name !== '_id_');
    manifest.collections.push({ name: info.name, file, count, indexes, options: info.options ?? {} });
    console.log(`${info.name.padEnd(36)} ${String(count).padStart(9)} documents`);
  }

  await writeFile(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const total = manifest.collections.reduce((n, c) => n + c.count, 0);
  console.log(`\nBackup complete: ${manifest.collections.length} collections, ${total} documents`);
  console.log(dir);
} catch (err) {
  console.error('Backup failed:', err);
  process.exitCode = 1;
} finally {
  await client.close();
}
