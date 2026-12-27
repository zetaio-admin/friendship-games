// Tests for WAL-safe online SQLite backup (scripts/backup-sqlite.mjs) and
// zero-dependency Cloudflare R2 SigV4 uploader (scripts/r2-upload.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { SqliteStore } from '../src/core/store.js';
import { backupSqlite, verifySqliteFile } from '../scripts/backup-sqlite.mjs';
import { signS3Put, uploadToR2 } from '../scripts/r2-upload.mjs';

test('backupSqlite creates a verified WAL-safe gzipped snapshot that restores cleanly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-backup-'));
  const dbPath = path.join(dir, 'data.db');
  const outDir = path.join(dir, 'backups');
  const store = new SqliteStore({ path: dbPath });
  try {
    await store.set('dp:settings', { defaultStartingPoints: 25 });
    await store.set('dp:session:s1', { id: 's1', code: 'ABCD', name: 'Friday Night' });

    // Run online backup while SqliteStore is still open in WAL mode!
    const res = await backupSqlite({ srcPath: dbPath, outDir, tag: 'v1.0.0' });
    assert.equal(res.integrity, 'ok');
    assert.ok(res.sizeBytes > 50);
    assert.match(res.fileName, /^data-\d{8}-\d{6}Z-v1\.0\.0\.db\.gz$/);
    assert.equal(fs.existsSync(res.gzPath), true);

    // Unzip & verify restored DB contains exact records
    const restoredPath = path.join(dir, 'restored.db');
    fs.writeFileSync(restoredPath, zlib.gunzipSync(fs.readFileSync(res.gzPath)));
    assert.equal(verifySqliteFile(restoredPath), true);

    const restoredStore = new SqliteStore({ path: restoredPath });
    try {
      const s = await restoredStore.get('dp:session:s1');
      assert.deepEqual(s, { id: 's1', code: 'ABCD', name: 'Friday Night' });
      const settings = await restoredStore.get('dp:settings');
      assert.equal(settings.defaultStartingPoints, 25);
    } finally {
      restoredStore.close();
    }
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('r2-upload signs AWS Signature V4 PUT requests and uploads file bytes cleanly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-r2-'));
  const sample = path.join(dir, 'sample.db.gz');
  fs.writeFileSync(sample, Buffer.from('fake-gzip-backup-bytes'));
  try {
    const signed = signS3Put({
      endpoint: 'https://acct123.r2.cloudflarestorage.com',
      bucket: 'whisoo-backups',
      key: 'backups/friendship-games/data-test.db.gz',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      bodyHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      now: new Date('2026-12-27T12:00:00.000Z'),
    });
    assert.equal(signed.url, 'https://acct123.r2.cloudflarestorage.com/whisoo-backups/backups/friendship-games/data-test.db.gz');
    assert.match(
      signed.headers.Authorization,
      /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/20261227\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );

    let captured = null;
    const mockFetch = async (url, init) => {
      captured = { url, init };
      return new Response('', { status: 200, headers: { etag: '"abc123"' } });
    };
    const out = await uploadToR2({
      filePath: sample,
      key: 'backups/friendship-games/sample.db.gz',
      accountId: 'acct123',
      bucket: 'whisoo-backups',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      fetchImpl: mockFetch,
    });
    assert.equal(out.ok, true);
    assert.equal(out.bytes, 22);
    assert.equal(out.etag, '"abc123"');
    assert.equal(captured.init.method, 'PUT');
    assert.equal(captured.url, 'https://acct123.r2.cloudflarestorage.com/whisoo-backups/backups/friendship-games/sample.db.gz');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
