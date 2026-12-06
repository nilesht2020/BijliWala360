/**
 * Backup and restore drill (Phase 11). Runs entirely on a throwaway in-memory MongoDB: seeds
 * representative data (ObjectIds, dates, money as integers, binary, a GridFS file, unique and
 * partial indexes), backs it up with backup-db.mjs, restores into a second database with
 * restore-db.mjs and compares every document, index and the GridFS bytes.
 *
 * Usage, from apps/api:  node scripts/backup-drill.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { mongo } = require('mongoose');
const { EJSON, ObjectId, Binary } = mongo.BSON;

const rs = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
const base = rs.getUri();
const uriFor = (db) => base.replace(/\/(\?|$)/, `/${db}$1`);
const client = new mongo.MongoClient(base);
const out = await mkdtemp(join(tmpdir(), 'bw-drill-'));
let failed = false;
const assert = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) failed = true;
};

try {
  await client.connect();
  const src = client.db('drill_src');
  const users = Array.from({ length: 2500 }, (_, i) => ({
    _id: new ObjectId(),
    name: `User ${i}`,
    mobileHash: `h${i}`,
    createdAt: new Date(Date.UTC(2026, 0, 1) + i * 60_000),
    status: i % 10 === 0 ? 'SUSPENDED' : 'ACTIVE',
  }));
  await src.collection('users').insertMany(users);
  await src.collection('users').createIndex({ mobileHash: 1 }, { unique: true });
  await src
    .collection('users')
    .createIndex({ status: 1 }, { partialFilterExpression: { status: 'SUSPENDED' }, name: 'suspended_only' });
  await src.collection('invoices').insertMany([
    { _id: new ObjectId(), companyId: users[0]._id, totalPaise: 1_234_567, lines: [{ q: 2, rate: 99_900 }] },
    { _id: new ObjectId(), companyId: users[1]._id, totalPaise: 0, cancelledAt: null },
  ]);
  await src.collection('field_secrets').insertOne({ enc: new Binary(Buffer.from([0, 1, 2, 255])), kv: 1 });
  const bucket = new mongo.GridFSBucket(src, { bucketName: 'storage' });
  const fileBytes = Buffer.alloc(600_000, 7); // spans several GridFS chunks
  await new Promise((res, rej) =>
    bucket
      .openUploadStream('clean/abc', { metadata: { contentType: 'application/pdf' } })
      .on('finish', res)
      .on('error', rej)
      .end(fileBytes),
  );

  const node = process.execPath;
  const backupLog = execFileSync(node, ['scripts/backup-db.mjs', '--out', out], {
    env: { ...process.env, MONGO_URI: uriFor('drill_src') },
    encoding: 'utf8',
  });
  const dir = backupLog.trim().split('\n').pop();
  console.log(`backup written to ${dir}`);

  // A wrong --confirm must be refused before anything is written.
  let refused = false;
  try {
    execFileSync(node, ['scripts/restore-db.mjs', '--from', dir, '--confirm', 'drill_src'], {
      env: { ...process.env, MONGO_URI: uriFor('drill_dst') },
      stdio: 'pipe',
    });
  } catch {
    refused = true;
  }
  assert(refused, 'restore refuses a --confirm that does not match the target');

  execFileSync(node, ['scripts/restore-db.mjs', '--from', dir, '--confirm', 'drill_dst'], {
    env: { ...process.env, MONGO_URI: uriFor('drill_dst') },
    stdio: 'inherit',
  });

  // Restoring again without --drop must be refused (collections already hold data).
  refused = false;
  try {
    execFileSync(node, ['scripts/restore-db.mjs', '--from', dir, '--confirm', 'drill_dst'], {
      env: { ...process.env, MONGO_URI: uriFor('drill_dst') },
      stdio: 'pipe',
    });
  } catch {
    refused = true;
  }
  assert(refused, 'restore refuses to overwrite collections that hold data without --drop');

  const dst = client.db('drill_dst');
  for (const name of ['users', 'invoices', 'field_secrets', 'storage.files', 'storage.chunks']) {
    const a = await src.collection(name).find().sort({ _id: 1 }).toArray();
    const b = await dst.collection(name).find().sort({ _id: 1 }).toArray();
    assert(
      EJSON.stringify(a, { relaxed: false }) === EJSON.stringify(b, { relaxed: false }),
      `${name}: ${b.length} documents identical, types preserved`,
    );
  }
  const ix = await dst.collection('users').indexes();
  assert(
    ix.some((i) => i.unique && i.key.mobileHash === 1),
    'unique index restored',
  );
  assert(
    ix.some((i) => i.name === 'suspended_only' && i.partialFilterExpression),
    'partial index restored',
  );
  const chunks = [];
  for await (const c of new mongo.GridFSBucket(dst, { bucketName: 'storage' }).openDownloadStreamByName(
    'clean/abc',
  ))
    chunks.push(c);
  assert(Buffer.concat(chunks).equals(fileBytes), 'GridFS file bytes identical after restore');
} finally {
  await client.close();
  await rs.stop();
  await rm(out, { recursive: true, force: true });
}

console.log(failed ? '\nDRILL FAILED' : '\nDRILL PASSED');
process.exit(failed ? 1 : 0);
