# Backup and restore runbook

All business data **and uploaded files** (with `STORAGE_DRIVER=mongo`) live in the MongoDB
database, so backing up the database backs up everything. Redis holds only queues, caches and
rate limits and is not backed up.

Targets: lose at most 24 hours of data (RPO), restore within 4 hours (RTO). Tighten both with
Atlas continuous backup if the plan allows it.

## Layer 1: Atlas cloud backups (primary)

On a dedicated Atlas cluster (M10 or above), turn on **Cloud Backup**: daily snapshots kept at
least 7 days, weekly kept 4 weeks, monthly kept 12 months. Continuous backup adds point-in-time
restore. Shared tiers (M0/M2/M5) have no automatic backups, so Layer 2 is mandatory there.

Restore from Atlas: Project › Cluster › Backup › Snapshots › Restore › **to a new cluster** (never
straight over production), check it (below), then switch `MONGO_URI` or restore into production.

## Layer 2: logical backups with the repository scripts (independent copy)

Works against any MongoDB including Atlas, needs no MongoDB tools, and keeps a copy outside Atlas.

```sh
cd apps/api
MONGO_URI="<production uri>" node scripts/backup-db.mjs --out /secure/backups
# → /secure/backups/<db>-<UTC time>/  one .ejsonl.gz per collection + manifest.json
```
- Types (ObjectId, Date, Binary, Decimal) are preserved (canonical Extended JSON).
- `manifest.json` records document counts, indexes and collection options.
- `--exclude audit_logs,ad_events` leaves out large append-only collections if needed (not recommended for the weekly copy).
- It copies collection by collection, not as one snapshot: run it in a quiet period (e.g. 02:30 IST). Atlas snapshots are consistent; use them for a point in time.

Schedule it daily (cron, a CI job or a scheduled task on a secure machine), encrypt the output
(`age`, `gpg` or an encrypted bucket), keep 14 daily and 8 weekly copies, and **delete older
copies**: backups contain personal data, and DPDP erasure is only complete once old backups expire.

## Restore

```sh
cd apps/api
MONGO_URI="mongodb+srv://.../bijliwala_restore" node scripts/restore-db.mjs \
  --from /secure/backups/bijliwala-20261206T023000Z --confirm bijliwala_restore
pnpm --filter @bijliwala/api db:sync-indexes      # with MONGO_URI pointing at the restored database
```
Safety built in:
- `--confirm` must equal the target database name, or nothing happens.
- Collections that already hold data are refused unless `--drop` is given.
- Every collection's count is compared with the manifest; a mismatch exits with code 2.
- `--only users,roles` restores selected collections.

Restore into a **new** database first, check it, then point the app at it (change `MONGO_URI` and
restart) or restore again into production with `--drop` during a maintenance window.

### Checks after a restore
1. `restore-db.mjs` printed "every count matches the manifest".
2. Start the app against the restored database; `/health/ready` is 200.
3. Sign in as an admin; open Users, a company, a recent invoice (download its PDF) and a document (opens from GridFS).
4. Admin › Reconciliation for the backup day shows no new mismatches.
5. Run the worker; scheduled jobs register without errors.

## Drill

`node apps/api/scripts/backup-drill.mjs` runs a full backup and restore on a throwaway in-memory
MongoDB with representative data (2,500 users, money fields, binary encrypted fields, a multi-chunk
GridFS file, unique and partial indexes) and compares everything. Result on 2026-12-06:

```
PASS  restore refuses a --confirm that does not match the target
PASS  restore refuses to overwrite collections that hold data without --drop
PASS  users: 2500 documents identical, types preserved
PASS  invoices: 2 documents identical, types preserved
PASS  field_secrets: 1 documents identical, types preserved
PASS  storage.files: 1 documents identical, types preserved
PASS  storage.chunks: 3 documents identical, types preserved
PASS  unique index restored
PASS  partial index restored
PASS  GridFS file bytes identical after restore
DRILL PASSED
```

Repeat a **real** drill every quarter: restore the latest production backup into a scratch Atlas
database, run the checks above, record the time taken and the result here, then drop the scratch
database.

| Date | Backup used | Restore time | Result | By |
| --- | --- | --- | --- | --- |
| 2026-12-06 | Synthetic (backup-drill.mjs) | under 1 minute | Passed | Development team |
