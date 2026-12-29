// Whisoo Phase 1 — Google Meet Add-on Side Panel Adapter
// Connects to Google Meet Add-ons SDK 1.1.0, detects active collaborative games
// for guests & late joiners, and lets the Host broadcast Whisoo's TV stage to
// everyone in the call with 1 click via startActivity().

import { detectBase, apiGet } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';
import { t, getLang, onLangChange } from '/js/shared/i18n.js';

initTheme();

const launcherEl = document.getElementById('meet-launcher');
const frameEl = document.getElementById('meet-app-frame');
const tabsEl = document.getElementById('meet-tabs');
const tabHostEl = document.getElementById('tab-host');
const tabPlayEl = document.getElementById('tab-play');
const stageBannerEl = document.getElementById('stage-banner');
const stageStatusEl = document.getElementById('stage-status-label');
const stageCodeEl = document.getElementById('stage-room-code');
const btnBroadcastEl = document.getElementById('btn-broadcast-stage');
const sdkStatusEl = document.getElementById('meet-sdk-status');

const params = new URLSearchParams(location.search);
let sidePanelClient = null;
let meetMode = 'launcher'; // 'launcher' | 'host' | 'play'
let activeRoom = null; // { code, tvToken, sessionName }
let stageLive = false;

export function parseAdditionalData(raw) {
  if (!raw) return null;
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const code = String(obj?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    const tvToken = String(obj?.tvToken || '').trim().slice(0, 128);
    const sessionName = String(obj?.sessionName || '').trim().slice(0, 80);
    if (!code) return null;
    return { code, tvToken, sessionName };
  } catch {
    return null;
  }
}

function setSdkStatus(msg, isError = false) {
  if (!sdkStatusEl) return;
  sdkStatusEl.textContent = msg;
  sdkStatusEl.classList.toggle('is-error', isError);
}

function syncTabs() {
  if (tabsEl) tabsEl.hidden = meetMode === 'launcher';
  tabHostEl?.classList.toggle('is-active', meetMode === 'host');
  tabPlayEl?.classList.toggle('is-active', meetMode === 'play');
}

function syncBroadcastBanner() {
  if (!stageBannerEl) return;
  const hasHostRoom = !!(activeRoom && activeRoom.code && activeRoom.tvToken);
  stageBannerEl.hidden = !hasHostRoom;
  if (!hasHostRoom) return;
  stageBannerEl.classList.toggle('is-live', stageLive);
  if (stageCodeEl) stageCodeEl.textContent = `ROOM ${activeRoom.code}`;
  if (stageStatusEl) {
    stageStatusEl.textContent = stageLive ? t('meet.tvLive') : t('meet.roomReady');
  }
  if (btnBroadcastEl) {
    btnBroadcastEl.textContent = stageLive ? t('meet.resyncBtn') : t('meet.broadcastBtn');
  }
}

onLangChange(() => {
  syncBroadcastBanner();
});

function openSurface(mode, roomCode = '') {
  meetMode = mode;
  if (launcherEl) launcherEl.hidden = true;
  if (frameEl) {
    frameEl.hidden = false;
    const code = roomCode || activeRoom?.code || '';
    const qs = new URLSearchParams({ embed: 'meet', lang: getLang() });
    if (mode === 'play' && code) qs.set('session', code);
    const nameParam = (params.get('name') || '').trim();
    if (nameParam) qs.set('name', nameParam);
    const keyParam = (params.get('key') || '').trim();
    if (mode === 'host' && keyParam) qs.set('key', keyParam);
    const target = mode === 'host' ? `/host?${qs}` : `/play?${qs}`;
    if (frameEl.dataset.currentSrc !== target) {
      frameEl.dataset.currentSrc = target;
      frameEl.src = target;
    }
  }
  syncTabs();
  syncBroadcastBanner();
}

async function broadcastToMainStage() {
  if (!activeRoom?.code || !activeRoom?.tvToken) return;
  if (btnBroadcastEl) {
    btnBroadcastEl.disabled = true;
    btnBroadcastEl.textContent = t('meet.launching');
  }
  const payload = JSON.stringify({
    code: activeRoom.code,
    tvToken: activeRoom.tvToken,
    sessionName: activeRoom.sessionName || '',
  });
  const mainStageUrl = `${location.origin}/embed/meet/mainstage`;
  const sidePanelUrl = `${location.origin}/embed/meet/sidepanel`;

  try {
    if (sidePanelClient && typeof sidePanelClient.startActivity === 'function') {
      await sidePanelClient.startActivity({
        mainStageUrl,
        sidePanelUrl,
        additionalData: payload,
      });
      stageLive = true;
      setSdkStatus(t('meet.broadcasted', { code: activeRoom.code }));
    } else {
      // Preview / standalone browser fallback (outside Google Meet)
      stageLive = true;
      window.open(
        `${mainStageUrl}?code=${encodeURIComponent(activeRoom.code)}&token=${encodeURIComponent(activeRoom.tvToken)}&lang=${encodeURIComponent(getLang())}`,
        '_blank',
        'noopener',
      );
      setSdkStatus(t('meet.previewTab'));
    }
  } catch (err) {
    setSdkStatus(`Could not open Main Stage: ${err?.message || 'Meet SDK error'}`, true);
  } finally {
    if (btnBroadcastEl) btnBroadcastEl.disabled = false;
    syncBroadcastBanner();
  }
}

// Listen for same-origin session updates posted by /host?embed=meet
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  const msg = e.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'whisoo:host-session' && msg.code && msg.tvToken) {
    const changed = !activeRoom || activeRoom.code !== msg.code;
    activeRoom = {
      code: String(msg.code).toUpperCase().slice(0, 6),
      tvToken: String(msg.tvToken).trim(),
      sessionName: String(msg.sessionName || '').trim(),
    };
    if (changed) stageLive = false;
    syncBroadcastBanner();
  } else if (msg.type === 'whisoo:host-session-closed') {
    activeRoom = null;
    stageLive = false;
    syncBroadcastBanner();
  }
});

document.getElementById('btn-open-host')?.addEventListener('click', () => openSurface('host'));
document.getElementById('btn-open-play')?.addEventListener('click', () => openSurface('play'));
tabHostEl?.addEventListener('click', () => openSurface('host'));
tabPlayEl?.addEventListener('click', () => openSurface('play'));
btnBroadcastEl?.addEventListener('click', broadcastToMainStage);

async function bootMeetSidePanel() {
  let cloudProjectNumber = (params.get('project') || '').trim();
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/embed/config');
    if (res.ok && res.json?.meet?.cloudProjectNumber && !cloudProjectNumber) {
      cloudProjectNumber = res.json.meet.cloudProjectNumber;
    }
  } catch {}

  const sdk = window.meet?.addon;
  if (!sdk || typeof sdk.createAddonSession !== 'function') {
    setSdkStatus(t('meet.previewMode'));
    const qsCode = (params.get('session') || params.get('code') || '').trim().toUpperCase();
    if (qsCode) openSurface('play', qsCode);
    return;
  }

  if (!cloudProjectNumber) {
    setSdkStatus('Set GOOGLE_CLOUD_PROJECT_NUMBER in server env to connect Google Meet SDK.', true);
    return;
  }

  try {
    const session = await sdk.createAddonSession({ cloudProjectNumber });
    sidePanelClient = await session.createSidePanelClient();
    setSdkStatus(t('meet.connected'));

    // Auto-join guests/late joiners if a Host already started a Whisoo room in this call
    if (typeof sidePanelClient.getActivityStartingState === 'function') {
      const starting = await sidePanelClient.getActivityStartingState().catch(() => null);
      const parsed = parseAdditionalData(starting?.additionalData);
      if (parsed?.code) {
        activeRoom = { code: parsed.code, tvToken: '', sessionName: parsed.sessionName };
        openSurface('play', parsed.code);
      }
    }
  } catch (err) {
    // Expected when opened directly in a normal browser tab outside Meet
    setSdkStatus(t('meet.standaloneMode'));
    const qsCode = (params.get('session') || params.get('code') || '').trim().toUpperCase();
    if (qsCode) openSurface('play', qsCode);
  }
}

bootMeetSidePanel();
