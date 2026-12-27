#!/usr/bin/env node
// Zero-dependency AWS Signature V4 S3 PUT uploader for Cloudflare R2 backups.
// Uses built-in node:crypto and fetch() — no awscli or rclone install needed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sha256Hex = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

function encodeS3Key(key) {
  return String(key || '')
    .replace(/^\/+/, '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

export function formatAmzDate(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

export function signS3Put({
  endpoint,
  bucket,
  key,
  accessKeyId,
  secretAccessKey,
  bodyHash,
  contentType = 'application/gzip',
  region = 'auto',
  service = 's3',
  now = new Date(),
}) {
  const cleanEndpoint = String(endpoint || '').replace(/\/+$/, '');
  const u = new URL(cleanEndpoint);
  const encodedKey = encodeS3Key(key);
  const canonicalUri = `/${encodeURIComponent(bucket)}/${encodedKey}`;
  const url = `${u.origin}${canonicalUri}`;
  const { amzDate, dateStamp } = formatAmzDate(now);
  const host = u.host;

  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${bodyHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = ['PUT', canonicalUri, '', canonicalHeaders, signedHeaders, bodyHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return {
    url,
    headers: {
      'Content-Type': contentType,
      'x-amz-content-sha256': bodyHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
  };
}

export async function uploadToR2({
  filePath,
  key,
  accountId,
  endpoint,
  bucket,
  accessKeyId,
  secretAccessKey,
  contentType = 'application/gzip',
  fetchImpl = fetch,
}) {
  const resolvedEndpoint = endpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
  if (!resolvedEndpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('Missing R2 configuration (R2_ACCOUNT_ID/R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY).');
  }
  const body = fs.readFileSync(filePath);
  const bodyHash = sha256Hex(body);
  const signed = signS3Put({
    endpoint: resolvedEndpoint,
    bucket,
    key,
    accessKeyId,
    secretAccessKey,
    bodyHash,
    contentType,
  });
  const res = await fetchImpl(signed.url, {
    method: 'PUT',
    headers: {
      ...signed.headers,
      'Content-Length': String(body.length),
    },
    body,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`R2 upload failed (${res.status}): ${errText.slice(0, 300)}`);
  }
  return { ok: true, bucket, key, bytes: body.length, etag: res.headers.get('etag') || null };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const filePath = process.argv[2];
  if (!filePath || !fs.existsSync(filePath)) {
    console.error('Usage: node scripts/r2-upload.mjs <file-path> [object-key]');
    process.exit(1);
  }
  const prefix = String(process.env.R2_PREFIX || 'backups/friendship-games').replace(/^\/+|\/+$/g, '');
  const key = process.argv[3] || `${prefix}/${path.basename(filePath)}`;
  const res = await uploadToR2({
    filePath,
    key,
    accountId: process.env.R2_ACCOUNT_ID,
    endpoint: process.env.R2_ENDPOINT,
    bucket: process.env.R2_BUCKET,
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  });
  console.log(`Uploaded to r2://${res.bucket}/${res.key} (${res.bytes} bytes)`);
}
