import mongoose, { type Connection } from 'mongoose';
import { GRIDFS_BUCKET, MongoGridFsDriver } from '../../src/core/storage/storage.service';

/** STORAGE_DRIVER=mongo: files live in the app's own database (GridFS), not on the host's disk. */
describe('MongoDB GridFS storage driver', () => {
  let connection: Connection;
  let driver: MongoGridFsDriver;
  const key = 'quarantine/0123456789abcdef01234567';
  const clean = 'clean/0123456789abcdef01234567';

  beforeAll(async () => {
    const url = new URL(process.env.TEST_MONGO_URI as string);
    url.pathname = '/storage_gridfs';
    connection = await mongoose.createConnection(url.toString()).asPromise();
    driver = new MongoGridFsDriver(connection, 'secret-secret-secret-secret-secret');
  });

  afterAll(async () => {
    await connection.dropDatabase();
    await connection.close();
  });

  it('stores, reads, moves and deletes a file', async () => {
    const body = Buffer.from('\x89PNG fake image bytes');
    await driver.putBuffer(key, body, 'image/png');
    expect(await driver.head(key)).toEqual({ sizeBytes: body.length, contentType: 'image/png' });
    expect(await driver.getBuffer(key, 1024)).toEqual(body);

    await driver.move(key, clean);
    expect(await driver.head(key)).toBeNull();
    expect(await driver.getBuffer(clean, 1024)).toEqual(body);

    await driver.delete(clean);
    expect(await driver.head(clean)).toBeNull();
    expect(await connection.collection(`${GRIDFS_BUCKET}.chunks`).countDocuments()).toBe(0);
  });

  it('replaces a file written twice under the same key', async () => {
    await driver.putBuffer(key, Buffer.from('first'), 'image/png');
    await driver.putBuffer(key, Buffer.from('second!'), 'image/webp');
    expect(await driver.head(key)).toEqual({ sizeBytes: 7, contentType: 'image/webp' });
    expect(await connection.collection(`${GRIDFS_BUCKET}.files`).countDocuments({ filename: key })).toBe(1);
    await driver.delete(key);
  });

  it('reports a missing file as NOT_FOUND and enforces the size limit', async () => {
    await expect(driver.getBuffer(clean, 1024)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await driver.putBuffer(key, Buffer.alloc(100), 'image/png');
    await expect(driver.getBuffer(key, 10)).rejects.toMatchObject({ code: 'UPLOAD_TOO_LARGE' });
    await driver.delete(key);
  });

  it('rejects keys the server did not generate', async () => {
    await expect(driver.head('../etc/passwd')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('issues signed same-origin URLs', async () => {
    const up = await driver.presignUpload(key, 'image/png', 10, 60);
    expect(up.url).toMatch(/^\/api\/v1\/dev-storage\/quarantine%2F0123456789abcdef01234567\?/);
  });
});
