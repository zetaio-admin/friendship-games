// Whisoo Phase 1 — Google Meet Add-on Main Stage Adapter
// Boots inside Meet's Main Stage, reads the Host's shared { code, tvToken }
// from getActivityStartingState().additionalData, and renders Whisoo's full-bleed
// /tv?embed=meet broadcast stage directly for every participant in the call.

import { detectBase, apiGet } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';

initTheme();

const standbyEl = document.getElementById('meet-standby');
const standbyTitleEl = document.getElementById('standby-title');
const standbyCopyEl = document.getElementById('standby-copy');
const tvFrameEl = document.getElementById('meet-tv-frame');

const params = new URLSearchParams(location.search);

function parseAdditionalData(raw) {
  if (!raw) return null;
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const code = String(obj?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    const tvToken = String(obj?.tvToken || '').trim().slice(0, 128);
    if (!code) return null;
    return { code, tvToken };
  } catch {
    return null;
  }
}

function mountTvStage({ code, tvToken }) {
  if (!tvFrameEl || !code) return;
  const qs = new URLSearchParams({ embed: 'meet', code });
  if (tvToken) qs.set('token', tvToken);
  tvFrameEl.src = `/tv?${qs}`;
  tvFrameEl.hidden = false;
  if (standbyEl) standbyEl.hidden = true;
}

async function bootMeetMainStage() {
  // Direct query param fallback for local QA & standalone browser preview
  const directCode = (params.get('code') || params.get('session') || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const directToken = (params.get('token') || '').trim();
  if (directCode) {
    mountTvStage({ code: directCode, tvToken: directToken });
    return;
  }

  let cloudProjectNumber = (params.get('project') || '').trim();
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/embed/config');
    if (res.ok && res.json?.meet?.cloudProjectNumber && !cloudProjectNumber) {
      cloudProjectNumber = res.json.meet.cloudProjectNumber;
    }
  } catch {}

  const sdk = window.meet?.addon;
  if (!sdk || typeof sdk.createAddonSession !== 'function' || !cloudProjectNumber) {
    if (standbyTitleEl) standbyTitleEl.textContent = 'Waiting for host broadcast';
    if (standbyCopyEl) {
      standbyCopyEl.textContent = !cloudProjectNumber
        ? 'Set GOOGLE_CLOUD_PROJECT_NUMBER in the server environment to enable Google Meet Main Stage.'
        : 'Open Whisoo from the Google Meet Activities side panel to start a live game.';
    }
    return;
  }

  try {
    const session = await sdk.createAddonSession({ cloudProjectNumber });
    const mainStageClient = await session.createMainStageClient();
    const starting = await mainStageClient.getActivityStartingState();
    const parsed = parseAdditionalData(starting?.additionalData);
    if (parsed?.code) {
      mountTvStage(parsed);
      return;
    }
    if (standbyTitleEl) standbyTitleEl.textContent = 'Room not started yet';
    if (standbyCopyEl) {
      standbyCopyEl.textContent = 'Ask the host to click “Broadcast TV to Everyone in Call” in the Side Panel.';
    }
  } catch {
    if (standbyTitleEl) standbyTitleEl.textContent = 'Open inside Google Meet';
    if (standbyCopyEl) {
      standbyCopyEl.textContent = 'This stage runs automatically when launched from the Whisoo Google Meet Add-on.';
    }
  }
}

bootMeetMainStage();
