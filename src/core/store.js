/**
 * Key-value JSON persistence.
 *
 * The platform keeps ALL durable state (users + global points, sessions, creation
 * keys, settings, admin sessions, finished/active game snapshots) in a tiny async
 * KV interface:  get(key), set(key, value), del(key), list(prefix), getMany(keys).
 *
 * Three implementations ship:
 *  - MemoryStore   — process memory (great for local dev / tests; lost on restart)
 *  - SqliteStore   — local SQLite in WAL mode via built-in `node:sqlite` (zero npm
 *                    deps, <1ms latency, $0/mo, ideal for a Hetzner / VPS / Fly.io
 *                    single-instance deployment). Enabled via SQLITE_PATH env var.
 *  - UpstashStore  — Upstash Redis over its REST API (works with
 *                    UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN).
 *
 * Live game rooms stay in process memory for realtime speed and are written
 * through to this store after every mutation (see src/server.js), so a restarted
 * server cleanly rehydrates every active room from disk/database.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function prefixUpperBound(prefix) {
  if (!prefix) return null;
  const last = prefix.charCodeAt(prefix.length - 1);
  return prefix.slice(0, -1) + String.fromCharCode(last + 1);
}

export class MemoryStore {
  constructor() {
    this.map = new Map();
  }

  async get(key) {
    const raw = this.map.get(key);
    return raw === undefined ? null : JSON.parse(raw);
  }

  async set(key, value) {
    this.map.set(key, JSON.stringify(value));
  }

  async del(key) {
    this.map.delete(key);
  }

  async getMany(keys) {
    return keys.map((k) => {
      const raw = this.map.get(k);
      return raw === undefined ? null : JSON.parse(raw);
    });
  }

  async list(prefix) {
    const out = [];
    for (const [k, raw] of this.map) {
      if (k.startsWith(prefix)) out.push({ key: k, value: JSON.parse(raw) });
    }
    return out;
  }

  close() {}
}

export class SqliteStore {
  constructor({ path: dbPath = './data/friendship-games.db' } = {}) {
    this.path = String(dbPath || './data/friendship-games.db');
    if (this.path !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(this.path)), { recursive: true });
    }
    const { DatabaseSync } = require('node:sqlite');
    this.db = new DatabaseSync(this.path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA temp_store = MEMORY;
      CREATE TABLE IF NOT EXISTS kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    this.stmtGet = this.db.prepare('SELECT value FROM kv WHERE key = ?');
    this.stmtSet = this.db.prepare(
      'INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    );
    this.stmtDel = this.db.prepare('DELETE FROM kv WHERE key = ?');
    this.stmtListAll = this.db.prepare('SELECT key, value FROM kv');
    this.stmtListRange = this.db.prepare('SELECT key, value FROM kv WHERE key >= ? AND key < ?');
  }

  async get(key) {
    const row = this.stmtGet.get(String(key));
    if (!row || row.value == null) return null;
    try {
      return JSON.parse(row.value);
    } catch {
      return null;
    }
  }

  async set(key, value) {
    this.stmtSet.run(String(key), JSON.stringify(value), Date.now());
  }

  async del(key) {
    this.stmtDel.run(String(key));
  }

  async getMany(keys) {
    if (!keys || keys.length === 0) return [];
    const found = new Map();
    for (let i = 0; i < keys.length; i += 200) {
      const chunk = keys.slice(i, i + 200).map(String);
      const placeholders = chunk.map(() => '?').join(',');
      const stmt = this.db.prepare(`SELECT key, value FROM kv WHERE key IN (${placeholders})`);
      const rows = stmt.all(...chunk);
      for (const row of rows) {
        try {
          found.set(row.key, JSON.parse(row.value));
        } catch {
          found.set(row.key, null);
        }
      }
    }
    return keys.map((k) => {
      const v = found.get(String(k));
      return v === undefined ? null : v;
    });
  }

  async list(prefix) {
    const pref = String(prefix || '');
    const upper = prefixUpperBound(pref);
    const rows = upper ? this.stmtListRange.all(pref, upper) : this.stmtListAll.all();
    const out = [];
    for (const row of rows) {
      try {
        const val = JSON.parse(row.value);
        if (val != null) out.push({ key: row.key, value: val });
      } catch {
        /* ignore corrupt row */
      }
    }
    return out;
  }

  close() {
    try {
      this.db.close();
    } catch {
      /* already closed */
    }
  }
}

export class UpstashStore {
  constructor({ url, token, fetchImpl = fetch }) {
    this.url = String(url).replace(/\/+$/, '');
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  async cmd(args) {
    const res = await this.fetchImpl(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) {
      const err = new Error(`Upstash command failed (${args[0]}): ${json.error || res.status}`);
      err.status = 502;
      throw err;
    }
    return json.result;
  }

  async get(key) {
    const raw = await this.cmd(['GET', key]);
    if (raw == null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async set(key, value) {
    await this.cmd(['SET', key, JSON.stringify(value)]);
  }

  async del(key) {
    await this.cmd(['DEL', key]);
  }

  async getMany(keys) {
    if (!keys || keys.length === 0) return [];
    const out = [];
    for (let i = 0; i < keys.length; i += 200) {
      const chunk = keys.slice(i, i + 200);
      const vals = await this.cmd(['MGET', ...chunk]);
      for (const raw of vals || []) {
        if (raw == null) {
          out.push(null);
          continue;
        }
        try {
          out.push(JSON.parse(raw));
        } catch {
          out.push(null);
        }
      }
    }
    return out;
  }

  async list(prefix) {
    const keys = [];
    let cursor = '0';
    for (let guard = 0; guard < 200; guard++) {
      const res = await this.cmd(['SCAN', cursor, 'MATCH', `${prefix}*`, 'COUNT', 500]);
      const next = Array.isArray(res) ? res[0] : '0';
      const batch = Array.isArray(res) ? res[1] : [];
      for (const k of batch || []) keys.push(k);
      cursor = String(next);
      if (cursor === '0' || keys.length >= 5000) break;
    }
    if (keys.length === 0) return [];
    const vals = await this.getMany(keys);
    const out = [];
    keys.forEach((k, i) => {
      if (vals[i] != null) out.push({ key: k, value: vals[i] });
    });
    return out;
  }
}

export function createStoreFromEnv() {
  const sqlitePath = process.env.SQLITE_PATH;
  if (sqlitePath) return new SqliteStore({ path: sqlitePath });
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token) return new UpstashStore({ url, token });
  return new MemoryStore();
}
