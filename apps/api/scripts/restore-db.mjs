/**
 * Restores a backup made by backup-db.mjs into the database named in MONGO_URI (Phase 11 runbook,
 * docs/handover/BACKUP_RESTORE.md).
 *
 * Safety:
 *  - --confirm <database name> must match the target database, so a restore cannot hit the wrong one.
 *  - Collections that already hold documents are refused unless --drop is given (then they are
 *    dropped and recreated from the backup).
 *  - After loading, every collection's document count is compared with the manifest.
 *
 * Usage, from apps/api:
 *   MONGO_URI=mongodb+srv://.../bijliwala_restore node scripts/restore-db.mjs \
 *     --from ../../backups/bijliwala-20261206T101500Z --confirm bijliwala_restore [--drop] [--only users,roles]
 * Then run `pnpm --filter @bijliwala/api db:sync-indexes` so indexes match the current code.
 */
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

const require = createRequire(import.meta.url);
const { mongo } = require('mongoose');
const { EJSON } = mongo.BSON;

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const from = arg('--from');
const confirm = arg('--confirm');
const drop = args.includes('--drop');
const only = new Set((arg('--only') ?? '').split(',').filter(Boolean));
const BATCH = 1000;

if (!process.env.MONGO_URI || !from || !confirm) {
  console.error('MONGO_URI, --from and --confirm are required (see usage at the top).');
  process.exit(1);
}

const dir = resolve(from);
const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
if (manifest.format !== 'bijliwala-backup/1') {
  console.error(`Unknown backup format: ${manifest.format}`);
  process.exit(1);
}

const client = new mongo.MongoClient(process.env.MONGO_URI);
try {
  await client.connect();
  const db = client.db();
  if (db.databaseName !== confirm) {
    throw new Error(`--confirm ${confirm} does not match the target database ${db.databaseName}`);
  }
  const entries = manifest.collections.filter((c) => only.size === 0 || only.has(c.name));
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));

  // Refuse before changing anything.
  const occupied = [];
  for (const c of entries) {
    if (existing.has(c.name) && (await db.collection(c.name).estimatedDocumentCount()) > 0)
      occupied.push(c.name);
  }
  if (occupied.length && !drop) {
    throw new Error(
      `These collections already hold data (use --drop to replace them): ${occupied.join(', ')}`,
    );
  }

  console.log(`Restoring ${entries.length} collections from ${manifest.takenAt} into ${db.databaseName}`);
  const mismatches = [];
  for (const c of entries) {
    if (existing.has(c.name)) await db.collection(c.name).drop();
    const { idIndex: _ignored, ...options } = c.options ?? {};
    await db.createCollection(c.name, options);
    const coll = db.collection(c.name);

    const rl = createInterface({ input: createReadStream(join(dir, c.file)).pipe(createGunzip()) });
    let batch = [];
    for await (const line of rl) {
      if (!line) continue;
      batch.push(EJSON.parse(line, { relaxed: false }));
      if (batch.length >= BATCH) {
        await coll.insertMany(batch, { ordered: false });
        batch = [];
      }
    }
    if (batch.length) await coll.insertMany(batch, { ordered: false });

    for (const ix of c.indexes ?? []) {
      const { key, v: _v, ns: _ns, ...ixOptions } = ix;
      await coll.createIndex(key, ixOptions);
    }
    const count = await coll.countDocuments();
    if (count !== c.count) mismatches.push(`${c.name}: expected ${c.count}, found ${count}`);
    console.log(`${c.name.padEnd(36)} ${String(count).padStart(9)} documents`);
  }

  if (mismatches.length) {
    console.error(`\nCount mismatches:\n${mismatches.join('\n')}`);
    process.exitCode = 2;
  } else {
    console.log('\nRestore complete; every count matches the manifest.');
  }
} catch (err) {
  console.error('Restore failed:', err.message ?? err);
  process.exitCode = 1;
} finally {
  await client.close();
}
