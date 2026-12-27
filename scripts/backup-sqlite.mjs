#!/usr/bin/env node
// WAL-safe online SQLite backup & integrity verifier using built-in node:sqlite + node:zlib.
// Uses VACUUM INTO so live games can keep writing with zero downtime or corruption risk.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

function timestampSlug(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    '-' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

export function verifySqliteFile(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const row = db.prepare('PRAGMA integrity_check').get();
    const val = row ? Object.values(row)[0] : '';
    if (String(val).toLowerCase() !== 'ok') {
      throw new Error(`SQLite integrity_check failed: ${val || 'unknown error'}`);
    }
    return true;
  } finally {
    db.close();
  }
}

export async function backupSqlite({ srcPath, outDir, prefix = 'data', tag = '', now = new Date() }) {
  if (!srcPath || !fs.existsSync(srcPath)) {
    throw new Error(`SQLite source database not found: ${srcPath}`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  const cleanTag = String(tag || '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .slice(0, 32);
  const stamp = timestampSlug(now);
  const baseName = `${prefix}-${stamp}${cleanTag ? '-' + cleanTag : ''}`;
  const tmpDb = path.join(outDir, `.${baseName}.tmp.db`);
  const gzPath = path.join(outDir, `${baseName}.db.gz`);

  if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);

  const src = new DatabaseSync(srcPath);
  try {
    src.exec('PRAGMA busy_timeout = 5000');
    const escaped = tmpDb.replace(/'/g, "''");
    src.exec(`VACUUM INTO '${escaped}'`);
  } finally {
    src.close();
  }

  try {
    verifySqliteFile(tmpDb);
    await pipeline(fs.createReadStream(tmpDb), zlib.createGzip({ level: 6 }), fs.createWriteStream(gzPath));
    const stat = fs.statSync(gzPath);
    return { gzPath, fileName: path.basename(gzPath), sizeBytes: stat.size, integrity: 'ok' };
  } finally {
    if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) out[k] = true;
      else {
        out[k] = next;
        i += 1;
      }
    }
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  if (args.verify) {
    verifySqliteFile(String(args.verify));
    console.log('integrity_check: ok');
    process.exit(0);
  }
  const srcPath = String(args.src || process.env.SQLITE_PATH || '/var/lib/friendship-games/data.db');
  const outDir = String(args.out || '/var/backups/friendship-games');
  const tag = args.tag ? String(args.tag) : '';
  const res = await backupSqlite({ srcPath, outDir, tag });
  console.log(res.gzPath);
}
