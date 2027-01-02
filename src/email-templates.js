// Unified ON-AIR STUDIO Resend email templates (HTML + plain-text fallbacks +
// RFC 8058 List-Unsubscribe headers). Covers both transactional emails
// (payment confirmation, Free Host Pass, Day-6 reminder, post-night follow-up)
// and marketing/campaign broadcasts (new game drops, weekend nudges, custom).

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function safeHref(url, fallback = 'https://whisoo.com') {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) ? s : fallback;
}

function unsubHeaders(unsubUrl) {
  if (!unsubUrl) return undefined;
  return {
    'List-Unsubscribe': `<${unsubUrl}>, <mailto:hello@whisoo.com?subject=Unsubscribe>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

function emailShell({
  preheader = '',
  kicker = 'WHISOO',
  title = '',
  bodyHtml = '',
  ctaLabel = '',
  ctaHref = '',
  secondaryLabel = '',
  secondaryHref = '',
  footerNote = '',
  unsubUrl = '',
}) {
  const pre = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px">${esc(preheader)}</div>`
    : '';
  const ctaBlock =
    ctaLabel && ctaHref
      ? `<p style="margin:24px 0 14px">
          <a href="${esc(safeHref(ctaHref))}" style="display:inline-block;padding:13px 22px;background:#E6A83A;color:#0C0B0A;font-weight:800;text-decoration:none;border-radius:6px;font-size:15px">${esc(ctaLabel)}</a>${
            secondaryLabel && secondaryHref
              ? `&nbsp;&nbsp;<a href="${esc(safeHref(secondaryHref))}" style="display:inline-block;padding:12px 18px;background:transparent;color:#F4EFE4;border:1px solid rgba(244,239,228,0.28);font-weight:700;text-decoration:none;border-radius:6px;font-size:14px">${esc(secondaryLabel)}</a>`
              : ''
          }
        </p>`
      : '';
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#070606;color:#F4EFE4;font-family:'Onest',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
  ${pre}
  <div style="max-width:580px;margin:0 auto;padding:28px 26px;background:#0C0B0A;color:#F4EFE4;border:1px solid rgba(244,239,228,0.16);border-radius:10px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;border-bottom:1px solid rgba(244,239,228,0.12);padding-bottom:14px">
      <tr>
        <td style="vertical-align:middle">
          <table role="presentation" cellspacing="0" cellpadding="0">
            <tr>
              <td style="padding-right:10px;vertical-align:middle">
                <img src="https://whisoo.com/icons/icon-192.png" alt="Whisoo" width="28" height="28" style="display:block;border-radius:6px;border:0" />
              </td>
              <td style="vertical-align:middle;font-family:'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace;font-size:11.5px;letter-spacing:0.14em;text-transform:uppercase;color:#E6A83A;font-weight:700">${esc(kicker)}</td>
            </tr>
          </table>
        </td>
        <td align="right" style="vertical-align:middle;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#9B9286;font-family:'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace"><span style="display:inline-block;width:7px;height:7px;border-radius:999px;background:#E03C31;margin-right:6px;vertical-align:1px"></span>ON AIR</td>
      </tr>
    </table>
    <h1 style="margin:0 0 14px;font-family:'Bricolage Grotesque',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-weight:800;font-size:27px;line-height:1.12;color:#F4EFE4;letter-spacing:-0.02em">${esc(title)}</h1>
    <div style="color:#DDD5C7;font-size:15px;line-height:1.62">${bodyHtml}</div>
    ${ctaBlock}
    ${footerNote ? `<p style="font-size:13px;color:#9B9286;line-height:1.55;margin:18px 0 0">${footerNote}</p>` : ''}
    <div style="margin:24px 0 0;padding-top:14px;border-top:1px solid rgba(244,239,228,0.12);font-size:12px;color:#756D63;line-height:1.55">
      <div style="font-family:'Newsreader',Georgia,'Times New Roman',serif;font-style:italic;font-size:14px;color:#9B9286;margin-bottom:6px">One table. Every mind in the room.</div>
      Whisoo · Live TV + Phone Mind-Games · <a href="mailto:hello@whisoo.com" style="color:#9B9286;text-decoration:underline">hello@whisoo.com</a>
      ${unsubUrl ? ` · <a href="${esc(safeHref(unsubUrl))}" style="color:#9B9286;text-decoration:underline">Unsubscribe</a>` : ''}
    </div>
  </div>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// 1. Transactional Templates
// ---------------------------------------------------------------------------

/** Paid Pass Payment Confirmation & Instant Host Key Delivery */
export function paymentConfirmationEmail({
  plan = {},
  keys = [],
  orderId = '',
  hostBaseUrl = 'https://play.whisoo.com',
  marketingUrl = 'https://whisoo.com',
  gameCount = null,
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const site = String(marketingUrl || 'https://whisoo.com').replace(/\/$/, '');
  const planName = plan.name || 'Game Night Pass';
  const keyList = Array.isArray(keys) ? keys : [];
  const firstLink = keyList[0] ? `${base}/host?key=${encodeURIComponent(keyList[0].id)}` : `${base}/host`;
  const gamesPhrase = gameCount ? `all ${gameCount} games (plus new releases)` : 'every Whisoo game (plus new releases)';
  const validText = plan.keyValidDays ? `${plan.keyValidDays} days` : '12 months';
  const roomText = plan.sessionHours ? `${plan.sessionHours}-hour live room` : '12-hour live room';
  const capText = plan.maxPlayers ? `Up to ${plan.maxPlayers} players` : 'Flexible table';
  const isReusable = !!plan.reusable;
  const isTeam = plan.id === 'team' || plan.tier === 'team';

  const keysHtml = keyList
    .map((k, i) => {
      const link = `${base}/host?key=${encodeURIComponent(k.id)}`;
      const keyKind = isReusable || k.reusable ? `Reusable key · Unlimited nights for ${validText}` : 'Single-use';
      return `
        <div style="margin:0 0 10px;padding:12px 14px;background:#161412;border:1px solid rgba(244,239,228,0.16);border-left:3px solid #E6A83A;border-radius:6px">
          <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#9B9286;margin-bottom:4px">Host Key #${i + 1}${keyList.length > 1 ? ` of ${keyList.length}` : ''} · ${esc(keyKind)}</div>
          <div style="font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#E6A83A;word-break:break-all;margin-bottom:8px">${esc(k.id)}</div>
          <a href="${esc(link)}" style="font-size:13px;font-weight:700;color:#F4EFE4;text-decoration:underline">Open Host Dashboard with Key #${i + 1} →</a>
        </div>`;
    })
    .join('');

  const teamKitHtml =
    isTeam || isReusable
      ? `<div style="margin:18px 0 0;padding:14px 16px;background:#161412;border:1px solid rgba(230,168,58,0.28);border-radius:6px">
          <div style="font-size:11px;font-family:ui-monospace,Menlo,monospace;letter-spacing:0.1em;text-transform:uppercase;color:#E6A83A;font-weight:700;margin-bottom:6px">60-MINUTE HOST RUN-OF-SHOW</div>
          <ol style="margin:0;padding-left:18px;color:#DDD5C7;font-size:13.5px;line-height:1.58">
            <li><strong>Minutes 0–5 (QR Join):</strong> Put the TV screen link on the main projector or lounge TV. Guests scan the QR code, enter their name, and write a funny Winning Phrase.</li>
            <li><strong>Minutes 5–20 (Warmup — Remove One):</strong> Instant 1-tap bluffing round that gets 15–40 people talking right away using automatic Tournament Batches.</li>
            <li><strong>Minutes 20–50 (Main Event — Time Auction or Gem Black Market):</strong> Blind clock bidding or secret-ally trading heats leading into a live Grand Final on the main screen.</li>
            <li><strong>Minutes 50–60 (Victory Podium):</strong> Tap <em>End Session</em> to drop confetti and flash the champion’s Winning Phrase across the screen.</li>
          </ol>
          <p style="margin:10px 0 0;font-size:12.5px;color:#9B9286">Tip: Print or display your room QR code from the Host Dashboard on table cards so arriving guests scan in before kickoff. Need an itemized receipt? Your Gumroad purchase email includes an instant PDF tax invoice.</p>
        </div>`
      : '';

  const bodyHtml = `
    <p style="margin:0 0 14px">Thanks for your order! Your <strong>${esc(planName)}</strong> is active and unlocks <strong>${esc(gamesPhrase)}</strong> — friends always join free on their phones with zero app downloads.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;background:#161412;border:1px solid rgba(244,239,228,0.14);border-radius:6px">
      <tr>
        <td style="padding:10px 14px;font-size:12px;color:#9B9286;border-bottom:1px solid rgba(244,239,228,0.1)">Pass</td>
        <td align="right" style="padding:10px 14px;font-size:13px;font-weight:700;color:#F4EFE4;border-bottom:1px solid rgba(244,239,228,0.1)">${esc(planName)}</td>
      </tr>
      ${
        orderId
          ? `<tr>
              <td style="padding:10px 14px;font-size:12px;color:#9B9286;border-bottom:1px solid rgba(244,239,228,0.1)">Order ID</td>
              <td align="right" style="padding:10px 14px;font-size:12px;font-family:ui-monospace,Menlo,monospace;color:#DDD5C7;border-bottom:1px solid rgba(244,239,228,0.1)">${esc(orderId)}</td>
            </tr>`
          : ''
      }
      <tr>
        <td style="padding:10px 14px;font-size:12px;color:#9B9286;border-bottom:1px solid rgba(244,239,228,0.1)">Capacity &amp; Window</td>
        <td align="right" style="padding:10px 14px;font-size:13px;color:#F4EFE4;border-bottom:1px solid rgba(244,239,228,0.1)">${esc(capText)} · ${esc(roomText)}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;font-size:12px;color:#9B9286">Host Keys</td>
        <td align="right" style="padding:10px 14px;font-size:13px;color:#E6A83A;font-weight:700">${
          isReusable ? `1 reusable key (valid ${esc(validText)})` : `${keyList.length} key${keyList.length === 1 ? '' : 's'} (valid ${esc(validText)})`
        }</td>
      </tr>
    </table>
    ${keysHtml}
    <p style="margin:16px 0 6px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#9B9286;font-weight:700">60-SECOND RUN OF SHOW</p>
    <ol style="margin:0;padding-left:20px;color:#DDD5C7;font-size:14px;line-height:1.55">
      <li>Tap your host link above and set an optional <strong>4-digit Recovery PIN</strong>.</li>
      <li>Open the private <strong>TV screen link</strong> on your TV or HDMI laptop (protected by TV Pairing Lock).</li>
      <li>Friends scan the QR code on the TV and jump straight into Round 1.</li>
    </ol>
    ${teamKitHtml}
  `;

  const subject = `Payment confirmed — Your Whisoo ${planName} (${keyList.length} host key${keyList.length === 1 ? '' : 's'})`;
  const text = [
    `WHISOO — PAYMENT CONFIRMED`,
    ``,
    `Your ${planName} is ready (${capText}, ${roomText}, ${gamesPhrase}).`,
    orderId ? `Order ID: ${orderId}` : '',
    ``,
    ...keyList.map((k, i) => `Host Key #${i + 1}: ${k.id}\n1-click link: ${base}/host?key=${encodeURIComponent(k.id)}`),
    ``,
    `Need help or a replacement key? Reply to this email or write hello@whisoo.com.`,
    `${site}`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    html: emailShell({
      preheader: `Your ${planName} host key${keyList.length === 1 ? '' : 's'} are ready — tap to open your Host Dashboard.`,
      kicker: 'WHISOO · PAYMENT CONFIRMED',
      title: `Your ${planName} is ready`,
      bodyHtml,
      ctaLabel: 'Open Host Dashboard',
      ctaHref: firstLink,
      footerNote: isReusable
        ? 'Keep this email safe — your reusable venue key stays active for unlimited 40-player nights during your 90-day window. Need support? Reply to this email or write <a href="mailto:hello@whisoo.com" style="color:#E6A83A">hello@whisoo.com</a>.'
        : 'Keep this email safe — each key works once. Technical hiccup or unused key within 14 days? Reply to this email or write <a href="mailto:hello@whisoo.com" style="color:#E6A83A">hello@whisoo.com</a> and we’ll make it right.',
    }),
    text,
  };
}

/** Free Host Pass Instant Delivery (supports both Trial v2 14d/12p->4p and legacy v1 single-use keys) */
export function trialPassEmail({
  keyId = '',
  expiresAt = null,
  hostBaseUrl = 'https://play.whisoo.com',
  unsubUrl = '',
  gameCount = null,
  maxPlayers = 12,
  keyValidDays = 14,
  trialVersion = 2,
  postTrialMaxPlayers = 4,
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const hostLink = `${base}/host?key=${encodeURIComponent(keyId)}&utm_source=resend&utm_medium=email&utm_campaign=trial_welcome`;
  const expDate = expiresAt ? new Date(expiresAt).toUTCString().replace(/ GMT$/, ' UTC') : `${keyValidDays} days`;
  const gamesText = gameCount ? `all ${gameCount} games` : 'every Whisoo game';
  const isV2 = Number(trialVersion) >= 2;

  const introLine = isV2
    ? `Tap the button below when you’re ready to host. For the next <strong>${esc(String(keyValidDays))} days</strong>, you get <strong>${esc(gamesText)}</strong> for <strong>up to ${esc(String(maxPlayers))} players</strong> with unlimited test &amp; play rooms (1 active at a time). After ${esc(String(keyValidDays))} days, this same link lets you keep hosting free for up to ${esc(String(postTrialMaxPlayers))} players.`
    : `Tap the button below when you’re ready to host. Your free night unlocks <strong>${esc(gamesText)}</strong> for <strong>up to ${esc(String(maxPlayers))} players</strong> (12-hour live room, valid ${esc(String(keyValidDays))} days — friends always join free on their phones).`;

  const bodyHtml = `
    <p style="margin:0 0 12px">${introLine}</p>
    <p style="margin:0 0 8px;font-size:13px;color:#9B9286">Or paste this host key at <code>play.whisoo.com/host</code> (or sign in with your email code anytime):</p>
    <p style="margin:0 0 14px;padding:11px 14px;background:#161412;border:1px solid rgba(244,239,228,0.16);border-left:3px solid #E6A83A;border-radius:6px;font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#E6A83A;word-break:break-all">${esc(keyId)}</p>
    <p style="margin:14px 0 6px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#9B9286;font-weight:700">60-SECOND DRY RUN BEFORE GUESTS ARRIVE</p>
    <ol style="margin:0 0 12px;padding-left:20px;color:#DDD5C7;font-size:14px;line-height:1.58">
      <li>Open your TV link on a laptop hooked to your TV (HDMI/AirPlay/Chromecast) or smart TV browser.</li>
      <li>Scan the lobby QR code with your own phone to verify both screens sync cleanly.</li>
      <li>Start with <strong>Remove One</strong> (15 min) or <strong>Time Auction</strong> (15 min) to warm up the room before jumping into <strong>The Virus Game</strong> or <strong>Gem Black Market</strong>.</li>
    </ol>
    <p style="margin:0;font-size:13.5px;color:#DDD5C7">Tip: Tell guests to write a funny secret <strong>Winning Phrase</strong> when they scan in. Whoever tops the evening scoreboard gets it flashed across the TV with confetti at the end.</p>
  `;

  const subject = isV2
    ? `Your 14-day free Whisoo trial (${gamesText}, up to ${maxPlayers} players)`
    : `Your free Whisoo Host Pass (${gamesText}, up to ${maxPlayers} players)`;
  const text = [
    isV2 ? `WHISOO — 14-DAY FREE TRIAL` : `WHISOO — FREE HOST PASS`,
    ``,
    isV2
      ? `Your 14-day free trial is ready (${gamesText}, up to ${maxPlayers} players, unlimited test & play rooms, 1 active at a time). After 14 days, keep hosting free for up to ${postTrialMaxPlayers} players.`
      : `Your free game night is ready (${gamesText}, up to ${maxPlayers} players, 12-hour room, valid ${keyValidDays} days).`,
    `Open Host Dashboard: ${hostLink}`,
    `Host key: ${keyId}`,
    `Full-table trial until: ${expDate}`,
    ``,
    `Quick dry run: connect your laptop to the TV, scan the QR with your phone, and open with Remove One (15 min).`,
    `Reply directly to this email if you want game suggestions for your group size.`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: isV2
        ? `Tap to open your 14-day Whisoo trial (${gamesText}, up to ${maxPlayers} players — then free up to ${postTrialMaxPlayers}).`
        : `Tap to open your free Whisoo Host Dashboard (${gamesText}, up to ${maxPlayers} players, valid ${keyValidDays} days).`,
      kicker: isV2 ? 'WHISOO · 14-DAY FREE TRIAL' : 'WHISOO · FREE HOST PASS',
      title: isV2 ? 'Your 14-day free trial is ready' : 'Your free game night is ready',
      bodyHtml,
      ctaLabel: 'Open Host Dashboard',
      ctaHref: hostLink,
      footerNote: isV2
        ? `Full 12-player trial runs until ${esc(expDate)}, then this key stays active for up to ${esc(String(postTrialMaxPlayers))} players. Set a 4-digit Recovery PIN when creating your room so you can switch devices mid-night.`
        : `Key valid until ${esc(expDate)} (works once). Set a 4-digit Recovery PIN when creating your room so you can switch devices mid-night. Reply to this email anytime if you need help.`,
      unsubUrl,
    }),
    text,
  };
}

/** 6-Digit Host Wallet One-Time Sign-In Code */
export function hostOtpEmail({ code = '', expiresMinutes = 10 } = {}) {
  const cleanCode = String(code || '').trim();
  const bodyHtml = `
    <p style="margin:0 0 12px">Use this 6-digit code on <strong>play.whisoo.com/host</strong> to view and launch your active Whisoo passes:</p>
    <p style="margin:0 0 14px;padding:16px;text-align:center;background:#161412;border:1px solid rgba(230,168,58,0.45);border-radius:10px;font-family:ui-monospace,Menlo,monospace;font-size:30px;font-weight:700;letter-spacing:0.22em;color:#E6A83A">${esc(cleanCode)}</p>
    <p style="margin:0;font-size:13.5px;color:#9B9286">This code expires in ${esc(String(expiresMinutes))} minutes and works once. If you didn’t request it, you can safely ignore this email.</p>
  `;
  return {
    subject: `${cleanCode} is your Whisoo host sign-in code`,
    html: emailShell({
      preheader: `Use code ${cleanCode} on play.whisoo.com/host (expires in ${expiresMinutes} minutes).`,
      kicker: 'WHISOO · HOST SIGN-IN CODE',
      title: 'Your host sign-in code',
      bodyHtml,
      ctaLabel: 'Open Host Dashboard',
      ctaHref: 'https://play.whisoo.com/host',
      footerNote: `Expires in ${esc(String(expiresMinutes))} minutes. Never share your sign-in code.`,
    }),
    text: `WHISOO HOST SIGN-IN CODE: ${cleanCode}\n\nEnter this code at https://play.whisoo.com/host to access your active passes.\nExpires in ${expiresMinutes} minutes.`,
  };
}

/** Day-1 (+24h) Unused Trial Lineup Guidance (segment-aware) */
export function trialDay1LineupEmail({
  keyId = '',
  leadSegment = '',
  hostBaseUrl = 'https://play.whisoo.com',
  marketingUrl = 'https://whisoo.com',
  unsubUrl = '',
  maxPlayers = 10,
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const site = String(marketingUrl || 'https://whisoo.com').replace(/\/$/, '');
  const isLargeOrg = ['team', 'campus', 'venue'].includes(String(leadSegment || '').toLowerCase());
  const hostLink = keyId
    ? `${base}/host?key=${encodeURIComponent(keyId)}&utm_source=resend&utm_medium=email&utm_campaign=trial_day1_lineups`
    : `${base}/host?utm_source=resend&utm_medium=email&utm_campaign=trial_day1_lineups`;
  const gamesLink = `${site}/#games?utm_source=resend&utm_medium=email&utm_campaign=trial_day1_lineups`;

  const bodyHtml = isLargeOrg
    ? `
      <p style="margin:0 0 12px">Planning for a bigger room of 15 to 40 people? Here is the 60-minute lineup that keeps everyone engaged without awkward icebreakers:</p>
      <ul style="margin:0 0 14px;padding-left:20px;color:#F4EFE4;font-size:14.5px;line-height:1.62">
        <li style="margin:0 0 8px"><strong>Warmup (15 min) — Remove One (Tournament Batches):</strong> Automatic Quarterfinal and Grand Final heats on one TV. Everyone learns the bluffing loop in 90 seconds.</li>
        <li style="margin:0 0 8px"><strong>Main Event (35 min) — Time Auction or Gem Black Market:</strong> Blind 5-minute clock bidding or secret-ally trading heats while waiting players track live progress on their phones.</li>
        <li style="margin:0"><strong>Finale (5 min) — Victory Podium:</strong> Hit <em>End Session</em> to drop confetti and flash the champion’s secret Winning Phrase on the main screen.</li>
      </ul>
      <p style="margin:0">Use your free 10-player preview pass to dry-run on your office or lounge TV first. When your event date is locked, grab the <strong>$69 Team &amp; Offsite Pass</strong> or <strong>$99 Quarterly Venue/Campus Pass</strong> for 40 players and an instant PDF tax receipt.</p>
    `
    : `
      <p style="margin:0 0 12px">Most hosts ask the same question before friends walk in: which games should we play first?</p>
      <ul style="margin:0 0 14px;padding-left:20px;color:#F4EFE4;font-size:14.5px;line-height:1.62">
        <li style="margin:0 0 8px"><strong>4 to 6 players (Sharp &amp; Cutthroat):</strong> Open with <em>Remove One</em> (15 min) → <em>Time Auction</em> (25 min, blind 5-minute clock bidding) → <em>Rules Race</em> (25 min).</li>
        <li style="margin:0 0 8px"><strong>7 to ${esc(String(maxPlayers))} players (Full Mind-Game Drama):</strong> Warm up with <em>Russian Roulette</em> (15 min, Pass the Gun chaos) → main event <em>The Virus Game</em> (60 min) or <em>Gem Black Market</em> → tie-breaker <em>Hidden Word</em>.</li>
        <li style="margin:0"><strong>More than ${esc(String(maxPlayers))} coming?</strong> Grab a <strong>12-player Game Night Pass ($5.99)</strong> or <strong>40-player Big Party Pass ($19.99)</strong> before kickoff so everyone gets in.</li>
      </ul>
      <p style="margin:0">The TV walks through every rule visually before Round 1, so you get to play every round instead of reading a manual aloud.</p>
    `;

  const subject = isLargeOrg
    ? 'Your 60-minute lineup for 15–40 people on one TV'
    : 'Pick your game-night opener in 30 seconds';

  const text = isLargeOrg
    ? [
        `60-MINUTE LINEUP FOR 15–40 PEOPLE`,
        ``,
        `- Minutes 0–15: Remove One (Tournament Batches warmup)`,
        `- Minutes 15–50: Time Auction or Gem Black Market heats -> Grand Final`,
        `- Minutes 50–60: Victory Podium champion reveal`,
        ``,
        `Test on your TV with your free preview pass: ${hostLink}`,
        `See 40-player Team ($69) & Quarterly Venue ($99) passes: ${site}/#pricing`,
        unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : [
        `WHICH WHISOO GAMES FIT YOUR GROUP SIZE?`,
        ``,
        `- 4 to 6 players: Remove One (15m) -> Time Auction (25m) -> Rules Race (25m)`,
        `- 7 to ${maxPlayers} players: Russian Roulette (15m) -> The Virus Game or Gem Black Market -> Hidden Word`,
        `- ${maxPlayers + 1}+ players: Grab a 12p Game Night Pass ($5.99) or 40p Big Party Pass ($19.99)`,
        ``,
        `Open your Host Dashboard: ${hostLink}`,
        `Preview all games: ${gamesLink}`,
        unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: isLargeOrg
        ? 'Automatic Tournament Batches for 15–40 people on one screen.'
        : '3 proven 90-minute evening lineups by group size.',
      kicker: 'WHISOO · EVENING LINEUP',
      title: isLargeOrg ? 'Your 60-minute group run-of-show' : 'Pick your opener in 30 seconds',
      bodyHtml,
      ctaLabel: 'Open Host Dashboard',
      ctaHref: hostLink,
      secondaryLabel: 'Preview All Games',
      secondaryHref: gamesLink,
      footerNote: 'Reply with your group size and I will recommend a custom 2-game sequence.',
      unsubUrl,
    }),
    text,
  };
}

/** Day-4 Date-Extension Rescue (unused pass) */
export function trialMidRescueEmail({
  keyId = '',
  expiresAt = null,
  hostBaseUrl = 'https://play.whisoo.com',
  unsubUrl = '',
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const hostLink = `${base}/host?key=${encodeURIComponent(keyId)}&utm_source=resend&utm_medium=email&utm_campaign=trial_day4_nudge`;
  const expDate = expiresAt ? new Date(expiresAt).toUTCString().replace(/ GMT$/, ' UTC') : 'soon';

  const bodyHtml = `
    <p style="margin:0 0 12px">Quick check-in: your Free Host Pass (<code>${esc(keyId)}</code>) is active through <strong>${esc(expDate)}</strong>.</p>
    <p style="margin:0 0 12px">Hosting next weekend or later this month instead? <strong>Just reply with your party or event date</strong> and I will extend your pass for you personally.</p>
    <p style="margin:0">Otherwise, your TV + phone lobby takes 60 seconds to open whenever your group gets together.</p>
  `;

  const subject = 'Hosting later this month? Reply and I’ll extend your pass';
  const text = [
    `HOSTING LATER THIS MONTH?`,
    ``,
    `Your Free Host Pass (${keyId}) is active until ${expDate}.`,
    `If your gathering is further out, just reply with your date and I will extend your pass personally.`,
    ``,
    `Open your room anytime: ${hostLink}`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'Hosting next weekend instead? Reply with your date and I will extend your pass.',
      kicker: 'WHISOO · PASS CHECK-IN',
      title: 'Need extra days on your free pass?',
      bodyHtml,
      ctaLabel: 'Open Your Room',
      ctaHref: hostLink,
      footerNote: 'Hit reply directly — I read and answer every message myself.',
      unsubUrl,
    }),
    text,
  };
}

/** T-24h Unused Free Host Pass Expiry Reminder */
export function trialExpiryReminderEmail({
  keyId = '',
  hostBaseUrl = 'https://play.whisoo.com',
  unsubUrl = '',
  gameCount = null,
  maxPlayers = 10,
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const hostLink = `${base}/host?key=${encodeURIComponent(keyId)}&utm_source=resend&utm_medium=email&utm_campaign=trial_expiry_24h`;
  const gamesText = gameCount ? `all ${gameCount} games` : 'every Whisoo game';

  const bodyHtml = `
    <p style="margin:0 0 12px">Your single-use Free Host Pass (<strong>${esc(gamesText)}</strong>, up to ${esc(String(maxPlayers))} players) hasn’t been used yet and expires in <strong>24 hours</strong>.</p>
    <p style="margin:0">Got friends coming over tonight or tomorrow? Open the link below on your laptop or TV to put game night on air in 60 seconds — or reply if you need an extra week.</p>
  `;

  const subject = 'Your free Whisoo game night expires tomorrow';
  const text = [
    `WHISOO — REMINDER`,
    ``,
    `Your Free Host Pass (${gamesText}, up to ${maxPlayers} players) expires in 24 hours.`,
    `Start your free night: ${hostLink}`,
    `Host key: ${keyId}`,
    `Need an extra week? Reply with your party date.`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'Your free Whisoo Host Pass expires in 24 hours — tap to launch.',
      kicker: 'WHISOO · 24H REMINDER',
      title: 'Your free Whisoo night expires tomorrow',
      bodyHtml,
      ctaLabel: 'Start My Free Night',
      ctaHref: hostLink,
      footerNote: `Host key: <code>${esc(keyId)}</code>`,
      unsubUrl,
    }),
    text,
  };
}

/** Next-Day (~20h) Post-Session Feedback + Segment-Aware Upgrade Follow-Up */
export function trialPostNightFollowupEmail({
  marketingUrl = 'https://whisoo.com',
  leadSegment = '',
  unsubUrl = '',
} = {}) {
  const site = String(marketingUrl || 'https://whisoo.com').replace(/\/$/, '');
  const isOrg = ['team', 'campus', 'venue'].includes(String(leadSegment || '').toLowerCase());
  const pricingHref = `${site}/pricing?utm_source=resend&utm_medium=email&utm_campaign=post_session_bundle`;

  const offerBoxHtml = isOrg
    ? `<div style="margin:16px 0;padding:16px;background:#F4EFE4;color:#0C0B0A;border-radius:6px">
        <div style="font-size:11px;font-family:ui-monospace,Menlo,monospace;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#4C463F;margin-bottom:6px">SCALING TO 15–40 PEOPLE?</div>
        <div style="font-size:17px;font-weight:800;margin-bottom:6px">Commercial &amp; recurring passes with automatic Tournament Batches.</div>
        <div style="font-size:14px;color:#4C463F;line-height:1.5"><strong>Team &amp; Offsite Pass — $69</strong> (40p, 24h, instant PDF tax receipt + Run-of-Show guide) · <strong>Venue &amp; Campus Season Pass — $99</strong> (reusable key for unlimited 40p nights over 90 days).</div>
      </div>`
    : `<div style="margin:16px 0;padding:16px;background:#F4EFE4;color:#0C0B0A;border-radius:6px">
        <div style="font-size:11px;font-family:ui-monospace,Menlo,monospace;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#4C463F;margin-bottom:6px">READY FOR ROUND 2?</div>
        <div style="font-size:17px;font-weight:800;margin-bottom:6px">Lock in your next 5 nights for ~$3.20 each — zero subscriptions.</div>
        <div style="font-size:14px;color:#4C463F;line-height:1.5"><strong>5-Night Bundle — $15.99</strong> (5 shareable 12-player keys valid 12 months — host 3, gift 2) · <strong>Game Night Pass — $5.99</strong> (12p, 12h) · <strong>Big Party Pass — $19.99</strong> (40p, 24h).</div>
      </div>`;

  const bodyHtml = `
    <p style="margin:0 0 12px">Hope your table had a blast! Hit <strong>Reply</strong> and tell me in one honest sentence: <strong>which game got the loudest reaction</strong>, and did anything feel clunky?</p>
    ${offerBoxHtml}
  `;

  const subject = 'How did game night go? (1 quick question)';
  const text = isOrg
    ? [
        `HOW DID GAME NIGHT GO?`,
        ``,
        `Hit Reply and tell me which game got the loudest reaction in your room (and anything that felt clunky).`,
        ``,
        `Ready for a 15–40 person event or recurring series?`,
        `- Team & Offsite Pass: $69 (40p, 24h, commercial license + PDF tax receipt + Run-of-Show guide)`,
        `- Venue & Campus Season Pass: $99 / 90 days (reusable key, unlimited 40-player nights)`,
        `See passes: ${pricingHref}`,
        unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : [
        `HOW DID GAME NIGHT GO?`,
        ``,
        `Hit Reply and tell me which game got the loudest reaction in your room (and anything that felt clunky).`,
        ``,
        `Ready for round two?`,
        `- 5-Night Bundle: $15.99 (5 shareable 12-player keys, valid 12 months)`,
        `- Game Night Pass: $5.99 (12 players, 12 hours)`,
        `- Big Party Pass: $19.99 (40 players, 24 hours)`,
        `See prepaid passes: ${pricingHref}`,
        unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: isOrg
        ? 'Quick question from the founder — plus 40-player Team & Venue passes.'
        : 'Quick question from the founder — plus 5 shareable nights for $15.99.',
      kicker: 'WHISOO · HOW DID IT GO?',
      title: 'How was your game night?',
      bodyHtml,
      ctaLabel: isOrg ? 'See Team & Venue Passes' : 'Get the 5-Night Bundle ($15.99)',
      ctaHref: pricingHref,
      footerNote: 'Prices in USD excl. applicable VAT (calculated at checkout).',
      unsubUrl,
    }),
    text,
  };
}

/** Day-14 Win-Back (opted-in non-buyers) */
export function trialDay14WinbackEmail({
  marketingUrl = 'https://whisoo.com',
  unsubUrl = '',
} = {}) {
  const site = String(marketingUrl || 'https://whisoo.com').replace(/\/$/, '');
  const pricingHref = `${site}/pricing?utm_source=resend&utm_medium=email&utm_campaign=day14_winback`;

  const bodyHtml = `
    <p style="margin:0 0 12px">Got a birthday, dorm floor night, or office social on the calendar this month? Whisoo scales past living-room tables cleanly.</p>
    <p style="margin:0 0 12px">With <strong>Tournament Batches</strong>, up to <strong>40 people</strong> scan the same TV QR code and split automatically into Quarterfinal, Semifinal, and Grand Final heats while waiting players follow live progress on their phones.</p>
    <p style="margin:0">Passes start at <strong>$5.99</strong> (12p), <strong>$19.99</strong> (40p Big Party), <strong>$69</strong> (Team &amp; Offsite), and <strong>$99</strong> (90-day reusable Venue/Campus Pass) — always one-time with zero auto-renew.</p>
  `;

  const subject = 'Planning a birthday, dorm night, or team social soon?';
  const text = [
    `PLANNING A BIGGER GATHERING SOON?`,
    ``,
    `With Tournament Batches, up to 40 people scan the same TV QR code and run automatic Quarterfinal, Semifinal, and Grand Final heats.`,
    `Passes start at $5.99 (12p), $19.99 (40p Big Party), $69 (Team & Offsite), and $99 (90-day reusable Venue/Campus Pass).`,
    `See passes: ${pricingHref}`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'Up to 40 players on one TV with automatic Tournament Batches.',
      kicker: 'WHISOO · NEXT EVENT',
      title: 'Up to 40 players on one TV',
      bodyHtml,
      ctaLabel: 'See Party & Team Passes',
      ctaHref: pricingHref,
      footerNote: 'Reply anytime if you want a custom recommendation for your group size.',
      unsubUrl,
    }),
    text,
  };
}

/** P1 Team / Campus / Venue Lead Magnet + Instant Run-of-Show + Preview Key */
export function teamRunOfShowEmail({
  name = '',
  organization = '',
  leadSegment = 'team',
  previewKeyId = '',
  teamCheckoutUrl = '',
  venueCheckoutUrl = '',
  hostBaseUrl = 'https://play.whisoo.com',
  marketingUrl = 'https://whisoo.com',
  unsubUrl = '',
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const site = String(marketingUrl || 'https://whisoo.com').replace(/\/$/, '');
  const greet = name ? `Hi ${name},` : 'Hi there,';
  const orgNote = organization ? ` for ${organization}` : '';
  const previewLink = previewKeyId ? `${base}/host?key=${encodeURIComponent(previewKeyId)}&utm_source=resend&utm_medium=email&utm_campaign=team_kit_preview` : `${base}/host`;
  const teamHref = teamCheckoutUrl || `${site}/pricing`;
  const venueHref = venueCheckoutUrl || `${site}/pricing`;
  const isVenue = leadSegment === 'venue' || leadSegment === 'campus';

  const bodyHtml = `
    <p style="margin:0 0 12px">${esc(greet)} here is your <strong>60-Minute Zero-Prep Host Run-of-Show</strong>${esc(orgNote)}, plus a free 10-player preview pass so you can test Whisoo on your office or lounge TV right now.</p>
    <div style="margin:14px 0;padding:16px;background:#161412;border:1px solid rgba(230,168,58,0.28);border-radius:6px">
      <div style="font-size:11px;font-family:ui-monospace,Menlo,monospace;letter-spacing:0.1em;text-transform:uppercase;color:#E6A83A;font-weight:700;margin-bottom:8px">60-MINUTE HOST RUN-OF-SHOW (15–40 PEOPLE)</div>
      <ol style="margin:0;padding-left:18px;color:#DDD5C7;font-size:14px;line-height:1.6">
        <li style="margin-bottom:6px"><strong>00:00–05:00 — QR Scan-In:</strong> Put the TV screen link on your main display. Everyone scans the QR in Safari/Chrome (zero downloads) and enters a funny secret Winning Phrase.</li>
        <li style="margin-bottom:6px"><strong>05:00–20:00 — Opener (Remove One):</strong> 1-tap bluffing warmup using automatic Tournament Batches so quiet rooms wake up immediately.</li>
        <li style="margin-bottom:6px"><strong>20:00–50:00 — Main Event (Time Auction or Gem Black Market):</strong> Blind 5-minute clock bidding or secret-ally trading heats culminating in a live Grand Final.</li>
        <li><strong>50:00–60:00 — Victory Podium:</strong> Tap <em>End Session</em> to drop confetti and put the champion’s Winning Phrase on the big screen.</li>
      </ol>
    </div>
    ${
      previewKeyId
        ? `<p style="margin:14px 0 6px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#9B9286;font-weight:700">YOUR FREE TV PREVIEW PASS (UP TO 10 PLAYERS, 14 DAYS)</p>
           <p style="margin:0 0 12px;padding:11px 14px;background:#161412;border:1px solid rgba(244,239,228,0.16);border-left:3px solid #E6A83A;border-radius:6px;font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#E6A83A;word-break:break-all">${esc(previewKeyId)}</p>
           <p style="margin:0 0 14px"><a href="${esc(previewLink)}" style="color:#F4EFE4;font-weight:700;text-decoration:underline">Open Preview Host Dashboard →</a></p>`
        : ''
    }
    <p style="margin:0">When your full 15–40 person date is confirmed, pick the pass that matches your schedule (instant Gumroad PDF tax receipt included):</p>
    <ul style="margin:10px 0 0;padding-left:20px;color:#DDD5C7;font-size:14px;line-height:1.6">
      <li><strong>Team &amp; Offsite Pass ($69):</strong> 1 commercial 40-player / 24h key + Run-of-Show guide + printable table cards.</li>
      <li><strong>Venue &amp; Campus Season Pass ($99 / 90 days):</strong> 1 reusable 40-player key for unlimited nights across the quarter.</li>
    </ul>
  `;

  const subject = `Your 60-minute Whisoo Host Run-of-Show${organization ? ` (${organization})` : ''} + TV preview pass`;
  const text = [
    `${greet}`,
    ``,
    `Here is your 60-Minute Whisoo Host Run-of-Show${orgNote}:`,
    `1. 00–05m: Open TV screen link; guests scan QR and enter a secret Winning Phrase.`,
    `2. 05–20m: Remove One (Tournament Batches warmup).`,
    `3. 20–50m: Time Auction or Gem Black Market heats -> Grand Final.`,
    `4. 50–60m: End Session -> Victory Podium reveal.`,
    ``,
    previewKeyId ? `Free TV Preview Pass (10p, 14d): ${previewKeyId}\nOpen Host Dashboard: ${previewLink}\n` : '',
    `40-Player Team & Offsite Pass ($69, instant PDF tax receipt): ${teamHref}`,
    `90-Day Venue & Campus Season Pass ($99, unlimited 40p nights): ${venueHref}`,
    ``,
    `Reply directly to this email if you need an invoice, multi-room setup, or a quick walkthrough.`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'Your 60-minute Host Run-of-Show, free TV preview key, and direct 40-player pass links.',
      kicker: 'WHISOO · HOST RUN-OF-SHOW KIT',
      title: 'Your 60-minute run-of-show is ready',
      bodyHtml,
      ctaLabel: isVenue ? 'Get Venue & Campus Pass ($99)' : 'Get Team & Offsite Pass ($69)',
      ctaHref: isVenue ? venueHref : teamHref,
      secondaryLabel: isVenue ? 'Team Pass ($69)' : 'Venue Season Pass ($99)',
      secondaryHref: isVenue ? teamHref : venueHref,
      footerNote: 'Reply directly to hello@whisoo.com for custom quotes or multi-event bundles.',
      unsubUrl,
    }),
    text,
  };
}

/** P1 "Not Hosting This Week?" 7-Game Cheat Sheet (does NOT burn a trial key yet) */
export function laterHostCheatSheetEmail({
  marketingUrl = 'https://whisoo.com',
  unsubUrl = '',
  gameCount = 7,
} = {}) {
  const site = String(marketingUrl || 'https://whisoo.com').replace(/\/$/, '');
  const activateHref = `${site}/?trial=1&utm_source=resend&utm_medium=email&utm_campaign=later_host_activate`;

  const bodyHtml = `
    <p style="margin:0 0 12px">Smart call saving your Free Host Pass until your gathering is on the calendar — we haven’t started your 14-day timer yet.</p>
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#E6A83A;font-weight:700">THE ${esc(String(gameCount || 7))}-GAME CHEAT SHEET</p>
    <ul style="margin:0 0 14px;padding-left:20px;color:#DDD5C7;font-size:14px;line-height:1.62">
      <li><strong>Remove One (2–40p · 15m):</strong> Lowest unique card wins. Ties cancel out. Best opener.</li>
      <li><strong>Time Auction (2–40p · 25m):</strong> Everyone gets 5 minutes for the whole game. Hold your phone to burn real clock seconds.</li>
      <li><strong>Russian Roulette (6–40p · 15m):</strong> 33% live chambers with 1× Secret Peek, Pass the Gun, and Spin Cylinder.</li>
      <li><strong>Rules Race (2–40p · 25m):</strong> Write and stack wild rules that reshape every turn on the TV.</li>
      <li><strong>Hidden Word (2–40p · 20m):</strong> Semantic clue-scoring puzzle with live temperature readouts.</li>
      <li><strong>The Virus Game (7–40p · 45m):</strong> Hidden Terrorists, Researchers, and Secret Keeper alliances across the room.</li>
      <li><strong>Gem Black Market (8–40p · 40m):</strong> Forced swaps, hidden bombs, and secret ally multipliers.</li>
    </ul>
    <p style="margin:0">Whenever you’re within 2 weeks of hosting, tap the button below to activate your free 10-player Host Pass in 10 seconds.</p>
  `;

  const subject = `Saved: Your ${gameCount || 7}-Game Whisoo Cheat Sheet (+ free pass when ready)`;
  const text = [
    `WHISOO — ${gameCount || 7}-GAME CHEAT SHEET`,
    ``,
    `We haven’t started your 14-day free pass timer yet. Keep this sheet handy:`,
    `- Remove One (15m): Lowest unique card wins. Ties cancel out.`,
    `- Time Auction (25m): Blind 5-minute hold-to-bid clock.`,
    `- Russian Roulette (15m): Peek, Pass the Gun, or Spin.`,
    `- Rules Race (25m): Stack custom rules every round.`,
    `- Hidden Word (20m): Semantic clue scoring.`,
    `- The Virus Game (45m, 7+p): Hidden Terrorists vs Citizens.`,
    `- Gem Black Market (40m, 8+p): Swaps, hidden bombs, and secret allies.`,
    ``,
    `Activate your Free Host Pass whenever you're ready: ${activateHref}`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'Keep this 7-game cheat sheet handy and activate your free pass when you host.',
      kicker: 'WHISOO · HOST CHEAT SHEET',
      title: `Your ${gameCount || 7}-Game Cheat Sheet`,
      bodyHtml,
      ctaLabel: 'Activate My Free Host Pass',
      ctaHref: activateHref,
      footerNote: 'Your free pass unlocks every game for up to 10 players and stays valid 14 days once activated.',
      unsubUrl,
    }),
    text,
  };
}

/** P1 Remote Video-Call Play Waitlist Confirmation */
export function remoteWaitlistEmail({
  groupSize = '',
  marketingUrl = 'https://whisoo.com',
  unsubUrl = '',
} = {}) {
  const site = String(marketingUrl || 'https://whisoo.com').replace(/\/$/, '');
  const sizeNote = groupSize ? ` (${groupSize} players)` : '';
  const bodyHtml = `
    <p style="margin:0 0 12px">You’re on the early-access list for <strong>Whisoo Remote Play (Zoom, Google Meet &amp; Teams)</strong>${esc(sizeNote)}.</p>
    <p style="margin:0 0 12px">Remote video-call mode is in active development. We’ll email you first when beta rooms open so your team can run the shared stage inside your call.</p>
    <p style="margin:0">Hosting an in-person gathering or offsite before then? Whisoo runs live on any TV + phone browser today.</p>
  `;

  const subject = 'You’re on the Whisoo Remote Play Beta list';
  const text = [
    `WHISOO — REMOTE PLAY BETA WAITLIST`,
    ``,
    `You’re on the list for Zoom, Google Meet, and Teams play${sizeNote}.`,
    `We’ll email you first when beta access opens.`,
    `Hosting in person before then? Explore Whisoo today: ${site}`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'We’ll email you first when Zoom, Google Meet & Teams beta access opens.',
      kicker: 'WHISOO · REMOTE BETA WAITLIST',
      title: 'You’re on the Remote Beta list',
      bodyHtml,
      ctaLabel: 'See Live In-Room Games',
      ctaHref: `${site}/#games`,
      footerNote: 'Reply if there is a specific video platform (Zoom, Meet, or Teams) your team relies on most.',
      unsubUrl,
    }),
    text,
  };
}

/** P1 Double-Sided Referral Reward (+1 Bonus 12p Game Night Key) */
export function referralBonusKeyEmail({
  keyId = '',
  expiresAt = null,
  hostBaseUrl = 'https://play.whisoo.com',
  unsubUrl = '',
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const hostLink = `${base}/host?key=${encodeURIComponent(keyId)}&utm_source=resend&utm_medium=email&utm_campaign=referral_bonus`;
  const expDate = expiresAt ? new Date(expiresAt).toUTCString().replace(/ GMT$/, ' UTC') : '180 days';

  const bodyHtml = `
    <p style="margin:0 0 12px">A guest from your Whisoo night just opened their own room with 4+ players — so we unlocked a <strong>free bonus 12-player Game Night Pass</strong> on your account!</p>
    <p style="margin:0 0 8px;font-size:13px;color:#9B9286">Your bonus single-use host key (12 players, 12-hour room, valid until ${esc(expDate)}):</p>
    <p style="margin:0 0 14px;padding:11px 14px;background:#161412;border:1px solid rgba(244,239,228,0.16);border-left:3px solid #E6A83A;border-radius:6px;font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#E6A83A;word-break:break-all">${esc(keyId)}</p>
    <p style="margin:0">Keep it for your next game night or hand it to a friend who wants to host.</p>
  `;

  const subject = 'You unlocked a bonus 12-player Whisoo Game Night Pass';
  const text = [
    `WHISOO — BONUS HOST PASS UNLOCKED`,
    ``,
    `A guest from your room just hosted their own Whisoo night with 4+ players!`,
    `Here is your bonus 12-player Game Night Key (12-hour room, valid until ${expDate}):`,
    `Host Key: ${keyId}`,
    `1-click link: ${hostLink}`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'A guest from your room just hosted their own Whisoo night — your bonus 12-player key is inside.',
      kicker: 'WHISOO · REFERRAL REWARD',
      title: 'Bonus 12-player pass unlocked',
      bodyHtml,
      ctaLabel: 'Open Host Dashboard',
      ctaHref: hostLink,
      footerNote: `Valid until ${esc(expDate)} · Up to 12 players · Every Whisoo game included.`,
      unsubUrl,
    }),
    text,
  };
}

/** Instant Founder Alert for High-Intent Leads (team / campus / venue / .edu / corporate domain) */
export function founderHighIntentLeadEmail({ lead = {}, reason = '' } = {}) {
  const seg = lead.leadSegment || lead.leadType || 'high_intent';
  const mailtoHref = `mailto:${encodeURIComponent(lead.email || '')}?subject=${encodeURIComponent('Quick note on your Whisoo event')}`;
  const rows = [
    ['Email', lead.email || '—'],
    ['Trigger', reason || seg],
    ['Lead Type', lead.leadType || 'trial'],
    ['Segment', lead.leadSegment || '—'],
    ['Name', lead.name || '—'],
    ['Organization', lead.organization || '—'],
    ['Group Size', lead.groupSize || '—'],
    ['Event Date', lead.eventDate || '—'],
    ['Heard From', lead.heardFrom || '—'],
    ['Source / UTM', [lead.source || 'direct', lead.utmMedium, lead.utmCampaign, lead.utmContent, lead.refCode].filter(Boolean).join(' · ')],
  ];
  const tableHtml = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 14px;background:#161412;border:1px solid rgba(244,239,228,0.14);border-radius:6px">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;font-size:12px;color:#9B9286;border-bottom:1px solid rgba(244,239,228,0.08)">${esc(k)}</td><td align="right" style="padding:8px 12px;font-size:13px;color:#F4EFE4;border-bottom:1px solid rgba(244,239,228,0.08)">${esc(v)}</td></tr>`,
    )
    .join('')}</table>`;

  const subject = `[Whisoo Lead] ${seg}${lead.organization ? ` · ${lead.organization}` : ''} — ${lead.email || 'unknown'}`;
  const text = [
    `WHISOO HIGH-INTENT LEAD ALERT`,
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ``,
    `Reply directly: mailto:${lead.email || ''}`,
  ].join('\n');

  return {
    subject,
    html: emailShell({
      preheader: `High-intent lead: ${lead.email || ''} (${seg})`,
      kicker: 'WHISOO · FOUNDER ALERT',
      title: `High-intent lead: ${lead.organization || lead.email || seg}`,
      bodyHtml: `<p style="margin:0 0 12px">A high-value organizer just signed up on Whisoo. Reply within 15 minutes while intent is warm.</p>${tableHtml}`,
      ctaLabel: `Reply to ${lead.email || 'Lead'}`,
      ctaHref: mailtoHref,
      footerNote: 'Automated alert from Whisoo lead routing.',
    }),
    text,
  };
}

// ---------------------------------------------------------------------------
// 2. Marketing & Campaign Broadcast Templates
// ---------------------------------------------------------------------------

/** Campaign Template A: New Game Drop Announcement */
export function newGameLaunchEmail({
  gameTitle = 'Russian Roulette',
  gameTagline = '33% live chambers. Peek, pass, spin — or pull the trigger.',
  body = 'A brand-new high-stakes mind-game just landed on Whisoo — included automatically in every Free Host Pass and Prepaid Pass.',
  highlights = [
    'Dynamic ~33% live bullets scaled to your exact table size (6+ players).',
    '1× Secret Chamber Peek, 1× Pass the Gun betrayal, and 1× Spin Cylinder.',
    'Built-in Tournament Batches (Quarterfinals → Grand Final) for big teams.',
  ],
  ctaLabel = 'Play It Free Tonight',
  ctaHref = 'https://whisoo.com/?trial=1',
  subject = '',
  unsubUrl = '',
} = {}) {
  const bullets = (Array.isArray(highlights) ? highlights : String(highlights || '').split('\n'))
    .map((x) => String(x || '').trim())
    .filter(Boolean);
  const bulletsHtml = bullets.length
    ? `<ul style="margin:14px 0;padding-left:20px;color:#F4EFE4;font-size:14.5px;line-height:1.6">${bullets
        .map((b) => `<li style="margin:0 0 6px">${esc(b)}</li>`)
        .join('')}</ul>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:16px;color:#E6A83A;font-weight:700">${esc(gameTagline)}</p>
    <p style="margin:0 0 12px">${esc(body).replace(/\n/g, '<br/>')}</p>
    ${bulletsHtml}
  `;
  const finalSubject = subject || `New game on Whisoo: ${gameTitle}`;
  const text = [
    `NEW GAME DROP — ${gameTitle.toUpperCase()}`,
    gameTagline,
    ``,
    body,
    ...bullets.map((b) => `• ${b}`),
    ``,
    `${ctaLabel}: ${ctaHref}`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject: finalSubject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: `${gameTitle} is now live on Whisoo — ${gameTagline}`,
      kicker: 'WHISOO · NEW GAME DROP',
      title: `${gameTitle} is now live`,
      bodyHtml,
      ctaLabel,
      ctaHref,
      secondaryLabel: 'See Passes ($5.99)',
      secondaryHref: 'https://whisoo.com/pricing',
      footerNote: 'Already have a pass key? Your new game is waiting inside your Host Dashboard right now.',
      unsubUrl,
    }),
    text,
  };
}

/** Campaign Template B: Weekend Game Night Nudge */
export function weekendGameNightEmail({
  subject = 'Got friends coming over this weekend?',
  headline = 'Turn your living-room TV into a game show in 60 seconds.',
  body = 'Skip the 45-minute rulebook setup. Put Whisoo on the TV, let everyone scan the QR code on their phone, and jump straight into bluffing, blind auctions, and hidden-role chaos.\n\nOnly the host needs a pass — friends always play free with zero app downloads.',
  ctaLabel = 'Get a Game Night Pass — $5.99',
  ctaHref = 'https://whisoo.com/pricing',
  unsubUrl = '',
} = {}) {
  const paras = String(body || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const bodyHtml = paras.map((p) => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, '<br/>')}</p>`).join('');
  const text = [headline, ``, body, ``, `${ctaLabel}: ${ctaHref}`, unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '']
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'Zero apps, zero subscriptions — put game night on air in 60 seconds.',
      kicker: 'WHISOO · WEEKEND CUE',
      title: headline,
      bodyHtml,
      ctaLabel,
      ctaHref,
      secondaryLabel: 'Try 1 Night Free',
      secondaryHref: 'https://whisoo.com/?trial=1',
      footerNote: 'Prices in USD excl. applicable VAT. Zero subscriptions — pay only when you host.',
      unsubUrl,
    }),
    text,
  };
}

/** Campaign Template C: Custom Editorial Announcement / Promo */
export function customAnnouncementEmail({
  subject = 'Update from Whisoo',
  kicker = 'WHISOO · STUDIO NOTE',
  headline = 'What’s new on Whisoo',
  body = 'Write your announcement here.',
  ctaLabel = 'Explore Whisoo',
  ctaHref = 'https://whisoo.com',
  unsubUrl = '',
} = {}) {
  const paras = String(body || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const bodyHtml = paras.map((p) => `<p style="margin:0 0 12px">${esc(p).replace(/\n/g, '<br/>')}</p>`).join('');
  const text = [headline, ``, body, ctaLabel && ctaHref ? `\n${ctaLabel}: ${ctaHref}` : '', unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '']
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: paras[0] ? paras[0].slice(0, 120) : headline,
      kicker,
      title: headline,
      bodyHtml,
      ctaLabel,
      ctaHref,
      unsubUrl,
    }),
    text,
  };
}

export const CAMPAIGN_TEMPLATES = Object.freeze([
  {
    id: 'new-game',
    kind: 'marketing',
    label: 'New Game Drop',
    defaults: {
      subject: 'New game on Whisoo: Russian Roulette (+ Tournament Mode)',
      gameTitle: 'Russian Roulette',
      gameTagline: '33% live chambers. Peek, pass, spin — or pull the trigger.',
      body: 'Our newest mind-game just went live — plus built-in Quarterfinal → Grand Final Tournament Batches for big parties across every Whisoo game.',
      highlights:
        'Dynamic ~33% live bullets scaled to your exact table size (6+ players).\n1× Secret Peek, 1× Pass the Gun betrayal, and 1× Spin Cylinder.\nWaiting players see their exact turn status on their phone.',
      ctaLabel: 'Try 1 Night Free',
      ctaHref: 'https://whisoo.com/?trial=1',
    },
  },
  {
    id: 'weekend-nudge',
    kind: 'marketing',
    label: 'Weekend Game Night',
    defaults: {
      subject: 'Got friends coming over this weekend?',
      headline: 'Turn your living-room TV into a game show in 60 seconds.',
      body: 'Skip the 45-minute rulebook setup. Put Whisoo on the TV, let everyone scan the QR code on their phone, and jump straight into bluffing, blind auctions, and hidden-role chaos.\n\nOnly the host needs a pass — friends always play free with zero app downloads.',
      ctaLabel: 'Get a Game Night Pass — $5.99',
      ctaHref: 'https://whisoo.com/pricing',
    },
  },
  {
    id: 'custom',
    kind: 'marketing',
    label: 'Custom Announcement',
    defaults: {
      subject: 'Quick note from Whisoo',
      kicker: 'WHISOO · STUDIO NOTE',
      headline: 'What’s new on Whisoo',
      body: 'Write your message here — use blank lines for paragraphs.',
      ctaLabel: 'Visit Whisoo',
      ctaHref: 'https://whisoo.com',
    },
  },
  {
    id: 'preview-payment',
    kind: 'transactional-preview',
    label: 'Preview: Payment Confirmation',
    defaults: {},
  },
  {
    id: 'preview-trial',
    kind: 'transactional-preview',
    label: 'Preview: Free Host Pass (10p / 14d)',
    defaults: {},
  },
  {
    id: 'preview-day1',
    kind: 'transactional-preview',
    label: 'Preview: Day-1 Lineup Email',
    defaults: {},
  },
  {
    id: 'preview-day4',
    kind: 'transactional-preview',
    label: 'Preview: Day-4 Date-Extension Rescue',
    defaults: {},
  },
  {
    id: 'preview-expiry',
    kind: 'transactional-preview',
    label: 'Preview: T-24h Expiry Reminder',
    defaults: {},
  },
  {
    id: 'preview-followup',
    kind: 'transactional-preview',
    label: 'Preview: Next-Day Post-Night Follow-Up',
    defaults: {},
  },
  {
    id: 'preview-winback',
    kind: 'transactional-preview',
    label: 'Preview: Day-14 Win-Back',
    defaults: {},
  },
  {
    id: 'preview-team-kit',
    kind: 'transactional-preview',
    label: 'Preview: Team Run-of-Show Kit',
    defaults: {},
  },
]);
