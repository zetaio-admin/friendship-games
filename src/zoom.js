// Zoom Apps SDK backend helpers:
// - AES-256-GCM decryption/encryption of Zoom's `x-zoom-app-context` HTTP header
// - HMAC-SHA256 verification for Zoom Webhooks (`x-zm-signature` & `endpoint.url_validation`)
// - Meeting UUID hashing for safe KV room-binding keys
// - Minimal OAuth token exchange helper (for Zoom Marketplace install flow)

import crypto from 'node:crypto';

function keyFromSecret(secret) {
  return crypto.createHash('sha256').update(String(secret || '')).digest();
}

function base64UrlToBuffer(str) {
  const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  return Buffer.from(b64 + pad, 'base64');
}

function bufferToBase64Url(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

/**
 * Decrypts Zoom's `x-zoom-app-context` header (AES-256-GCM).
 * Binary layout per Zoom Apps specification:
 *   [1B ivLen][iv][2B aadLen LE][aad][4B cipherLen LE][cipherText][16B authTag]
 * Returns parsed JSON object (e.g. { uid, mid, typ, ts }) or null on failure.
 */
export function decryptZoomAppContext(headerValue, clientSecret) {
  if (!headerValue || !clientSecret) return null;
  try {
    const buf = base64UrlToBuffer(headerValue);
    let offset = 0;
    if (buf.length < 1 + 12 + 2 + 4 + 16) return null;

    const ivLen = buf.readUInt8(offset);
    offset += 1;
    if (ivLen < 8 || offset + ivLen + 2 > buf.length) return null;
    const iv = buf.subarray(offset, offset + ivLen);
    offset += ivLen;

    const aadLen = buf.readUInt16LE(offset);
    offset += 2;
    if (offset + aadLen + 4 > buf.length) return null;
    const aad = buf.subarray(offset, offset + aadLen);
    offset += aadLen;

    const cipherLen = buf.readUInt32LE(offset);
    offset += 4;
    if (offset + cipherLen + 16 > buf.length) return null;
    const cipherText = buf.subarray(offset, offset + cipherLen);
    offset += cipherLen;

    const tag = buf.subarray(offset, offset + 16);
    const key = keyFromSecret(clientSecret);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    if (aadLen > 0) decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(cipherText), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Encrypts a Zoom app context payload in Zoom's binary format (primarily for tests & local QA).
 */
export function encryptZoomAppContext(payloadObj, clientSecret, aadText = '') {
  const key = keyFromSecret(clientSecret);
  const iv = crypto.randomBytes(12);
  const aad = Buffer.from(String(aadText || ''), 'utf8');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aad.length > 0) cipher.setAAD(aad);
  const cipherText = Buffer.concat([cipher.update(JSON.stringify(payloadObj), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const header1 = Buffer.alloc(1);
  header1.writeUInt8(iv.length, 0);
  const header2 = Buffer.alloc(2);
  header2.writeUInt16LE(aad.length, 0);
  const header3 = Buffer.alloc(4);
  header3.writeUInt32LE(cipherText.length, 0);

  return bufferToBase64Url(Buffer.concat([header1, iv, header2, aad, header3, cipherText, tag]));
}

/**
 * Computes Zoom's `endpoint.url_validation` encryptedToken response.
 */
export function zoomWebhookChallengeToken(plainToken, webhookSecret) {
  return crypto.createHmac('sha256', String(webhookSecret || '')).update(String(plainToken || '')).digest('hex');
}

/**
 * Verifies Zoom's `x-zm-signature` header (`v0=<hex>` over `v0:<timestamp>:<rawBody>`)
 * and enforces a ±5-minute timestamp replay window (OWASP / Zoom Marketplace compliance).
 */
export function verifyZoomWebhookSignature(
  rawBody,
  timestamp,
  signature,
  webhookSecret,
  { nowSec = Math.floor(Date.now() / 1000), maxSkewSec = 300 } = {},
) {
  if (!webhookSecret || !timestamp || !signature) return false;
  const tsStr = String(timestamp).trim();
  const tsNum = Number(tsStr);
  if (!Number.isFinite(tsNum) || tsNum <= 0) return false;
  if (maxSkewSec > 0 && Math.abs(nowSec - tsNum) > maxSkewSec) return false;
  const sigStr = String(signature).trim();
  if (!sigStr.startsWith('v0=')) return false;
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const expected = `v0=${crypto
    .createHmac('sha256', String(webhookSecret))
    .update(`v0:${tsStr}:${bodyStr}`)
    .digest('hex')}`;
  const a = Buffer.from(sigStr, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Hashes a Zoom meetingUUID into a safe, fixed-length KV lookup key.
 */
export function zoomMeetingKey(meetingUUID) {
  const clean = String(meetingUUID || '').trim();
  if (!clean || clean.length < 4 || clean.length > 256) return '';
  const digest = crypto.createHash('sha256').update(clean).digest('hex').slice(0, 32);
  return `zoom:meeting:${digest}`;
}

/**
 * Exchanges an OAuth authorization code with Zoom (used by Zoom Marketplace install redirect).
 */
export async function exchangeZoomOAuthCode({ code, redirectUri, clientId, clientSecret, fetchImpl = fetch }) {
  if (!code || !clientId || !clientSecret) {
    return { ok: false, reason: 'not_configured' };
  }
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: String(code),
    redirect_uri: String(redirectUri || ''),
  });
  try {
    const res = await fetchImpl('https://zoom.us/oauth/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: json?.reason || json?.error || `http_${res.status}` };
    return { ok: true, scope: json?.scope || '', expiresIn: json?.expires_in || 0 };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

/**
 * Reports completion of Zoom's Data Compliance requirement after `app_deauthorized`
 * when `user_data_retention === false`.
 * Docs: POST https://api.zoom.us/oauth/data/compliance (Basic auth client_id:client_secret)
 */
export async function sendZoomDataCompliance({ payload, clientId, clientSecret, fetchImpl = fetch }) {
  if (!clientId || !clientSecret || !payload || typeof payload !== 'object') {
    return { ok: false, reason: 'not_configured' };
  }
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const body = {
    client_id: String(payload.client_id || clientId),
    user_id: String(payload.user_id || ''),
    account_id: String(payload.account_id || ''),
    deauthorization_event_received: payload,
    compliance_completed: true,
  };
  try {
    const res = await fetchImpl('https://api.zoom.us/oauth/data/compliance', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: txt.slice(0, 200) || `http_${res.status}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}
