// Slack Workspace Launcher (/whisoo) backend helpers:
// - HMAC-SHA256 verification for Slack requests (`X-Slack-Signature` + ±5m replay guard)
// - Minimal OAuth v2 code exchange (immediately discards tokens; stores zero Slack PII)
// - Slash command parser & Slack Block Kit card builders (Launcher, Live Room Invite, Games List)

import crypto from 'node:crypto';

/**
 * Verifies Slack's `X-Slack-Signature` header (`v0=<hex>` over `v0:<timestamp>:<rawBody>`)
 * and enforces a ±5-minute timestamp replay window.
 */
export function verifySlackSignature(
  rawBody,
  timestamp,
  signature,
  signingSecret,
  { nowSec = Math.floor(Date.now() / 1000), maxSkewSec = 300 } = {},
) {
  if (!signingSecret || !timestamp || !signature) return false;
  const tsStr = String(timestamp).trim();
  const tsNum = Number(tsStr);
  if (!Number.isFinite(tsNum) || tsNum <= 0) return false;
  if (maxSkewSec > 0 && Math.abs(nowSec - tsNum) > maxSkewSec) return false;
  const sigStr = String(signature).trim();
  if (!sigStr.startsWith('v0=')) return false;

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const expected = `v0=${crypto
    .createHmac('sha256', String(signingSecret))
    .update(`v0:${tsStr}:${bodyStr}`)
    .digest('hex')}`;
  const a = Buffer.from(sigStr, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Exchanges a Slack OAuth v2 code during workspace installation and discards tokens immediately.
 * Whisoo stores zero Slack channel history, messages, user profiles, or OAuth tokens.
 */
export async function exchangeSlackOAuthCode({ code, redirectUri, clientId, clientSecret, fetchImpl = fetch }) {
  if (!code || !clientId || !clientSecret) {
    return { ok: false, reason: 'not_configured' };
  }
  const body = new URLSearchParams({
    client_id: String(clientId),
    client_secret: String(clientSecret),
    code: String(code),
    redirect_uri: String(redirectUri || ''),
  });
  try {
    const res = await fetchImpl('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.error || `http_${res.status}` };
    }
    return {
      ok: true,
      teamName: String(json?.team?.name || '').slice(0, 80),
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

/**
 * Parses `/whisoo <text>` into a typed intent:
 *  - "" / "help" -> launcher
 *  - "games" / "list" -> games catalog
 *  - "ABCD" / "*ABCD*" / "`ABCD`" / "join ABCD" / "https://.../play?code=ABCD" -> live room invite card
 */
export function parseSlashCommand(text) {
  const clean = String(text || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!clean || /^[*_`~#\s]*help[*_`~#\s]*$/i.test(clean)) return { intent: 'launcher' };
  if (/^[*_`~#\s]*(games|list|catalog)[*_`~#\s]*$/i.test(clean)) return { intent: 'games' };

  // Support pasting a full Whisoo join/TV link (Slack wraps URLs in <https://...>)
  const urlCodeMatch = clean.match(/[?&]code=([A-Za-z0-9]{4,6})\b/i);
  if (urlCodeMatch) {
    return { intent: 'room', code: urlCodeMatch[1].toUpperCase() };
  }

  // Strip optional leading keyword ("join", "share", "room", "code") and Slack rich-text formatting (*bold*, `code`, #tag, quotes)
  const stripped = clean
    .replace(/^(?:join|share|room|code)\b[:\s-]*/i, '')
    .replace(/^[\s*_`~"'#\[\]()<>.,!:]+|[\s*_`~"'#\[\]()<>.,!:]+$/g, '');

  if (/^[A-Za-z0-9]{4,6}$/.test(stripped)) {
    return { intent: 'room', code: stripped.toUpperCase() };
  }
  return { intent: 'launcher', unknownArg: clean.slice(0, 40) };
}

function cleanOrigin(origin, fallback = 'https://play.whisoo.com') {
  return String(origin || fallback).replace(/\/+$/, '');
}

/**
 * Ephemeral launcher card returned when a user runs `/whisoo` or `/whisoo help`.
 */
export function buildLauncherPayload({ playOrigin, marketingOrigin, isStaging = false, unknownArg = '' } = {}) {
  const play = cleanOrigin(playOrigin, isStaging ? 'https://staging.whisoo.com' : 'https://play.whisoo.com');
  const mkt = cleanOrigin(marketingOrigin, 'https://whisoo.com');
  const hostUrl = `${play}/host?utm_source=slack&utm_medium=slash_command`;
  const trialUrl = `${mkt}/?trial=1&utm_source=slack&utm_medium=slash_command`;

  const actionElements = [
    {
      type: 'button',
      text: { type: 'plain_text', text: '🎬 Host a Game', emoji: true },
      style: 'primary',
      url: hostUrl,
      action_id: 'whisoo_open_host',
    },
  ];
  if (!isStaging) {
    actionElements.push({
      type: 'button',
      text: { type: 'plain_text', text: '🎟️ Get Free Host Pass', emoji: true },
      url: trialUrl,
      action_id: 'whisoo_open_trial',
    });
  }

  const introText = unknownArg
    ? `I didn’t recognize \`${unknownArg}\`. Here’s how to launch a live *Whisoo* game right from Slack:`
    : `*Whisoo* turns any team call or channel into a live strategy & bluffing game show — zero player accounts required.`;

  return {
    response_type: 'ephemeral',
    text: 'Launch a live Whisoo game show from Slack',
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: isStaging ? '🎬 Whisoo Launcher (Staging)' : '🎬 Whisoo — Live Game Show',
          emoji: true,
        },
      },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: introText },
      },
      {
        type: 'actions',
        elements: actionElements,
      },
      {
        type: 'divider',
      },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: '• `/whisoo <CODE>` — post a 1-click *Join Room* card to this channel\n• `/whisoo games` — browse all 8 Whisoo strategy games',
          },
        ],
      },
    ],
  };
}

/**
 * Channel-visible (`in_channel`) Block Kit invite card when a host shares `/whisoo <CODE>`.
 */
export function buildRoomInvitePayload({ session, memberCount = 0, gameTitle = '', playOrigin, isStaging = false } = {}) {
  const play = cleanOrigin(playOrigin, isStaging ? 'https://staging.whisoo.com' : 'https://play.whisoo.com');
  const code = String(session?.code || '').toUpperCase();
  const name = String(session?.name || 'Whisoo Live Room').trim();
  const maxPlayers = Number(session?.maxPlayers) || 12;
  const joinUrl = `${play}/play?code=${encodeURIComponent(code)}&utm_source=slack&utm_medium=channel_card`;
  const tvUrl = `${play}/tv?code=${encodeURIComponent(code)}&utm_source=slack&utm_medium=channel_card`;
  const statusLine = gameTitle
    ? `Now playing: *${gameTitle}*`
    : 'Lobby open — grab a seat before the Host starts!';

  return {
    response_type: 'in_channel',
    text: `Join Whisoo room ${code} (${name}) — ${joinUrl}`,
    blocks: [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `🎮 ${name}${isStaging ? ' (Staging)' : ''}`,
          emoji: true,
        },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Room Code*\n\`${code}\`` },
          { type: 'mrkdwn', text: `*Players Joined*\n${memberCount} / ${maxPlayers}` },
        ],
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `${statusLine}\nTap *Join Room* on your phone or browser — guests always play free with no sign-up.`,
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: `🚀 Join Room ${code}`, emoji: true },
            style: 'primary',
            url: joinUrl,
            action_id: 'whisoo_join_room',
          },
          {
            type: 'button',
            text: { type: 'plain_text', text: '📺 Open TV Stage', emoji: true },
            url: tvUrl,
            action_id: 'whisoo_open_tv',
          },
          {
            type: 'button',
            text: { type: 'plain_text', text: '🔄 Refresh', emoji: true },
            value: code,
            action_id: 'whisoo_refresh_room',
          },
        ],
      },
    ],
  };
}

/**
 * Ephemeral error card when a room code isn't found or has already closed.
 */
export function buildRoomNotFoundPayload({ code, playOrigin, isStaging = false } = {}) {
  const play = cleanOrigin(playOrigin, isStaging ? 'https://staging.whisoo.com' : 'https://play.whisoo.com');
  const hostUrl = `${play}/host?utm_source=slack&utm_medium=slash_command`;
  return {
    response_type: 'ephemeral',
    text: `Room ${code} was not found or has already closed.`,
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `⚠️ Room \`${code}\` isn’t active right now (double-check the code or start a fresh session).`,
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: '🎬 Host a New Room', emoji: true },
            style: 'primary',
            url: hostUrl,
            action_id: 'whisoo_open_host',
          },
        ],
      },
    ],
  };
}

/**
 * Ephemeral catalog of all registered Whisoo games (`/whisoo games`).
 */
export function buildGamesCatalogPayload({ games = [], playOrigin, isStaging = false } = {}) {
  const play = cleanOrigin(playOrigin, isStaging ? 'https://staging.whisoo.com' : 'https://play.whisoo.com');
  const hostUrl = `${play}/host?utm_source=slack&utm_medium=games_list`;
  const lines = games.map(
    (g) => `• *${g.title}* (${g.playersLabel || `${g.minPlayers}+ players`} · ${g.durationLabel || '15–30 min'}) — ${g.tagline}`,
  );
  return {
    response_type: 'ephemeral',
    text: `Whisoo includes ${games.length} live multiplayer games`,
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: `🎲 Whisoo Lineup (${games.length} Games)`, emoji: true },
      },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: lines.join('\n') || 'Open Whisoo Host Deck to browse all games.' },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: '🎬 Host a Game', emoji: true },
            style: 'primary',
            url: hostUrl,
            action_id: 'whisoo_open_host',
          },
        ],
      },
    ],
  };
}
