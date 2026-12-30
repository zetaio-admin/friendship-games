// Whisoo Phase 3 — Microsoft Teams Meeting Stage Adapter
// Renders the full-bleed live animated Whisoo TV Stage (`/tv?embed=teams`) inside
// the Microsoft Teams shared Meeting Stage for every participant in the call.

import { detectBase, apiGet } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';
import { getLang } from '/js/shared/i18n.js';

initTheme();

const standbyEl = document.getElementById('teams-standby');
const standbyTitleEl = document.getElementById('standby-title');
const standbyCopyEl = document.getElementById('standby-copy');
const tvFrameEl = document.getElementById('teams-tv-frame');

const params = new URLSearchParams(location.search);

let apiBase = '';
let meetingId = (params.get('meetingId') || '').trim();
let mountedCode = '';
let pollTimer = null;

function mountTv({ code, tvToken }) {
  if (!code || !tvFrameEl) return;
  const cleanCode = String(code).trim().toUpperCase().slice(0, 6);
  if (mountedCode === cleanCode) return;
  mountedCode = cleanCode;
  const qs = new URLSearchParams({ embed: 'teams', lang: getLang(), code: cleanCode });
  if (tvToken) qs.set('token', tvToken);
  tvFrameEl.src = `/tv?${qs.toString()}`;
  tvFrameEl.hidden = false;
  if (standbyEl) standbyEl.hidden = true;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function resolveFromMeeting() {
  if (!meetingId || mountedCode) return;
  try {
    const res = await apiGet(apiBase, `/embed/teams/meeting-room?meetingId=${encodeURIComponent(meetingId)}`);
    if (res.ok && res.json?.room?.code) {
      mountTv(res.json.room);
    }
  } catch {}
}

async function bootStage() {
  apiBase = await detectBase();

  const teams = window.microsoftTeams;
  if (teams?.app?.initialize) {
    try {
      await teams.app.initialize();
      const ctx = await teams.app.getContext();
      if (!meetingId && ctx?.meeting?.id) {
        meetingId = String(ctx.meeting.id).trim();
      }
    } catch {}
  }

  // 1. Direct query params from `shareAppContentToStage(stageUrl)`
  const code = (params.get('code') || params.get('session') || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const tvToken = (params.get('token') || '').trim();
  if (code) {
    mountTv({ code, tvToken });
    return;
  }

  // 2. Fallback: look up the room bound to this Teams meeting
  if (meetingId) {
    if (standbyTitleEl) standbyTitleEl.textContent = 'Waiting for the Host to open a room…';
    await resolveFromMeeting();
    if (!mountedCode) {
      pollTimer = setInterval(resolveFromMeeting, 3000);
    }
  } else {
    if (standbyTitleEl) standbyTitleEl.textContent = 'Open Whisoo from the Side Panel';
    if (standbyCopyEl) {
      standbyCopyEl.textContent =
        'Start a session in the Microsoft Teams Side Panel and click “Share TV to Meeting Stage” to launch the live broadcast.';
    }
  }
}

bootStage();
