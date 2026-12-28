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

  const keysHtml = keyList
    .map((k, i) => {
      const link = `${base}/host?key=${encodeURIComponent(k.id)}`;
      return `
        <div style="margin:0 0 10px;padding:12px 14px;background:#161412;border:1px solid rgba(244,239,228,0.16);border-left:3px solid #E6A83A;border-radius:6px">
          <div style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#9B9286;margin-bottom:4px">Host Key #${i + 1}${keyList.length > 1 ? ` of ${keyList.length}` : ''} · Single-use</div>
          <div style="font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#E6A83A;word-break:break-all;margin-bottom:8px">${esc(k.id)}</div>
          <a href="${esc(link)}" style="font-size:13px;font-weight:700;color:#F4EFE4;text-decoration:underline">Open Host Dashboard with Key #${i + 1} →</a>
        </div>`;
    })
    .join('');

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
        <td align="right" style="padding:10px 14px;font-size:13px;color:#E6A83A;font-weight:700">${keyList.length} key${keyList.length === 1 ? '' : 's'} (valid ${esc(validText)})</td>
      </tr>
    </table>
    ${keysHtml}
    <p style="margin:16px 0 6px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#9B9286;font-weight:700">60-SECOND RUN OF SHOW</p>
    <ol style="margin:0;padding-left:20px;color:#DDD5C7;font-size:14px;line-height:1.55">
      <li>Tap your host link above and set an optional <strong>4-digit Recovery PIN</strong>.</li>
      <li>Open the private <strong>TV screen link</strong> on your TV or HDMI laptop (protected by TV Pairing Lock).</li>
      <li>Friends scan the QR code on the TV and jump straight into Round 1.</li>
    </ol>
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
      footerNote:
        'Keep this email safe — each key works once. Technical hiccup or unused key within 14 days? Reply to this email or write <a href="mailto:hello@whisoo.com" style="color:#E6A83A">hello@whisoo.com</a> and we’ll make it right.',
    }),
    text,
  };
}

/** Free Host Pass Instant Delivery */
export function trialPassEmail({
  keyId = '',
  expiresAt = null,
  hostBaseUrl = 'https://play.whisoo.com',
  unsubUrl = '',
  gameCount = null,
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const hostLink = `${base}/host?key=${encodeURIComponent(keyId)}`;
  const expDate = expiresAt ? new Date(expiresAt).toUTCString().replace(/ GMT$/, ' UTC') : '7 days';
  const gamesText = gameCount ? `all ${gameCount} games` : 'every Whisoo game';

  const bodyHtml = `
    <p style="margin:0 0 12px">Tap the button below when you’re ready to host. Your free night unlocks <strong>${esc(gamesText)}</strong> for <strong>up to 8 players</strong> (12-hour live room — friends always join free on their phones, no app required).</p>
    <p style="margin:0 0 8px;font-size:13px;color:#9B9286">Or paste this single-use host key at <code>play.whisoo.com/host</code>:</p>
    <p style="margin:0 0 14px;padding:11px 14px;background:#161412;border:1px solid rgba(244,239,228,0.16);border-left:3px solid #E6A83A;border-radius:6px;font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#E6A83A;word-break:break-all">${esc(keyId)}</p>
  `;

  const subject = `Your free Whisoo Host Pass (${gamesText}, up to 8 players)`;
  const text = [
    `WHISOO — FREE HOST PASS`,
    ``,
    `Your free game night is ready (${gamesText}, up to 8 players, 12-hour room).`,
    `Open Host Dashboard: ${hostLink}`,
    `Single-use key: ${keyId}`,
    `Valid until: ${expDate}`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: `Tap to open your free Whisoo Host Dashboard (${gamesText}, up to 8 players).`,
      kicker: 'WHISOO · FREE HOST PASS',
      title: 'Your free game night is ready',
      bodyHtml,
      ctaLabel: 'Open Host Dashboard',
      ctaHref: hostLink,
      footerNote: `Key valid until ${esc(expDate)} (works once). Tip: set a 4-digit Recovery PIN when creating your room so you can switch devices mid-night.`,
      unsubUrl,
    }),
    text,
  };
}

/** Day-6 Unused Free Host Pass Expiry Reminder */
export function trialExpiryReminderEmail({
  keyId = '',
  hostBaseUrl = 'https://play.whisoo.com',
  unsubUrl = '',
  gameCount = null,
} = {}) {
  const base = String(hostBaseUrl || 'https://play.whisoo.com').replace(/\/$/, '');
  const hostLink = `${base}/host?key=${encodeURIComponent(keyId)}`;
  const gamesText = gameCount ? `all ${gameCount} games` : 'every Whisoo game';

  const bodyHtml = `
    <p style="margin:0 0 12px">Your single-use Free Host Pass (<strong>${esc(gamesText)}</strong>, up to 8 players) hasn’t been used yet and expires in <strong>24 hours</strong>.</p>
    <p style="margin:0">Got friends coming over tonight or tomorrow? Open the link below on your laptop or TV to put game night on air in 60 seconds.</p>
  `;

  const subject = 'Your free Whisoo game night expires tomorrow';
  const text = [
    `WHISOO — REMINDER`,
    ``,
    `Your Free Host Pass (${gamesText}, up to 8 players) expires in 24 hours.`,
    `Start your free night: ${hostLink}`,
    `Host key: ${keyId}`,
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

/** Next-Day (~20h) Post-Session Feedback + Upgrade Follow-Up */
export function trialPostNightFollowupEmail({
  marketingUrl = 'https://whisoo.com',
  unsubUrl = '',
} = {}) {
  const site = String(marketingUrl || 'https://whisoo.com').replace(/\/$/, '');
  const bodyHtml = `
    <p style="margin:0 0 12px">Hope your table had a blast! Just hit <strong>Reply</strong> and tell me in one honest sentence: which game landed best, and did anything feel clunky?</p>
    <div style="margin:16px 0;padding:16px;background:#F4EFE4;color:#0C0B0A;border-radius:6px">
      <div style="font-size:11px;font-family:ui-monospace,Menlo,monospace;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#4C463F;margin-bottom:6px">READY FOR ROUND 2?</div>
      <div style="font-size:17px;font-weight:800;margin-bottom:6px">Host up to 12 players (or 40 for parties) — zero subscriptions.</div>
      <div style="font-size:14px;color:#4C463F;line-height:1.5"><strong>Game Night Pass — $5.99</strong> (12h room, 12 players) · <strong>5-Night Bundle — $15.99</strong> (~$3.20/night, 5 shareable keys valid 12 months). Friends still play free.</div>
    </div>
  `;

  const subject = 'How was your Whisoo game night?';
  const text = [
    `HOW WAS YOUR WHISOO GAME NIGHT?`,
    ``,
    `Hit Reply and tell me in one honest sentence: which game landed best, and did anything feel clunky?`,
    ``,
    `Ready to run it back with up to 12 players?`,
    `- Game Night Pass: $5.99 (one-time, 12 players)`,
    `- 5-Night Bundle: $15.99 (5 shareable keys, valid 12 months)`,
    `See prepaid passes: ${site}/#pricing`,
    unsubUrl ? `\nUnsubscribe: ${unsubUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject,
    headers: unsubHeaders(unsubUrl),
    html: emailShell({
      preheader: 'Quick question from the founder — plus passes for your next game night.',
      kicker: 'WHISOO · HOW DID IT GO?',
      title: 'How was your game night?',
      bodyHtml,
      ctaLabel: 'See Prepaid Passes — from $5.99',
      ctaHref: `${site}/#pricing`,
      footerNote: 'Prices in USD excl. applicable VAT (calculated at checkout).',
      unsubUrl,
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
      secondaryHref: 'https://whisoo.com/#pricing',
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
  ctaHref = 'https://whisoo.com/#pricing',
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
      ctaHref: 'https://whisoo.com/#pricing',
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
    label: 'Preview: Free Host Pass',
    defaults: {},
  },
  {
    id: 'preview-expiry',
    kind: 'transactional-preview',
    label: 'Preview: Day-6 Expiry Reminder',
    defaults: {},
  },
  {
    id: 'preview-followup',
    kind: 'transactional-preview',
    label: 'Preview: Next-Day Follow-Up',
    defaults: {},
  },
]);
