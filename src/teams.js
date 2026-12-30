// Microsoft Teams Meeting App backend helpers:
// - One-way SHA-256 hashing of Teams `meeting.id` into safe KV room-binding keys
//   (zero Teams user PII, chat content, or OAuth tokens are ever stored)
// - Safe stage URL builder for `microsoftTeams.meeting.shareAppContentToStage`

import crypto from 'node:crypto';

/**
 * Hashes a Microsoft Teams meeting ID into a fixed-length KV lookup key.
 * Returns empty string if the input is missing or out of safe bounds.
 */
export function teamsMeetingKey(meetingId) {
  const clean = String(meetingId || '').trim();
  if (!clean || clean.length < 4 || clean.length > 512) return '';
  const digest = crypto.createHash('sha256').update(clean).digest('hex').slice(0, 32);
  return `teams:meeting:${digest}`;
}

/**
 * Builds the HTTPS Whisoo Meeting Stage URL passed to
 * `microsoftTeams.meeting.shareAppContentToStage`.
 */
export function buildTeamsStageUrl(origin, { code = '', tvToken = '', meetingId = '' } = {}) {
  const base = String(origin || '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) return '';
  const qs = new URLSearchParams();
  const cleanCode = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const cleanTok = String(tvToken || '').trim();
  const cleanMid = String(meetingId || '').trim().slice(0, 512);
  if (cleanCode) qs.set('code', cleanCode);
  if (cleanTok) qs.set('token', cleanTok);
  if (cleanMid) qs.set('meetingId', cleanMid);
  const q = qs.toString();
  return `${base}/embed/teams/stage${q ? `?${q}` : ''}`;
}
