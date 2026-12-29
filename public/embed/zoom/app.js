// Whisoo Phase 2 — Zoom App Adapter
// Connects to Zoom Apps JS SDK (`window.zoomSdk`), reads server-decrypted
// `x-zoom-app-context` or `zoomSdk.getMeetingUUID()`, binds active Whisoo
// rooms to the live Zoom meeting for zero-code guest auto-join, and powers
// 1-click Collaborate Mode / Share TV Stage / Invite All / External openUrl.

import { detectBase, apiGet, getAuthToken } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';
import { getLang } from '/js/shared/i18n.js';

initTheme();

const launcherEl = document.getElementById('zoom-launcher');
const framesWrapEl = document.getElementById('zoom-frames');
const frameHostEl = document.getElementById('frame-host');
const frameTvEl = document.getElementById('frame-tv');
const framePlayEl = document.getElementById('frame-play');
const tabsEl = document.getElementById('zoom-tabs');
const tabHostEl = document.getElementById('tab-host');
const tabTvEl = document.getElementById('tab-tv');
const tabPlayEl = document.getElementById('tab-play');
const hostBannerEl = document.getElementById('host-banner');
const hostBannerStatusEl = document.getElementById('host-banner-status');
const hostBannerCodeEl = document.getElementById('host-banner-code');
const btnShareStageEl = document.getElementById('btn-share-stage');
const btnInviteAllEl = document.getElementById('btn-invite-all');
const guestBannerEl = document.getElementById('guest-banner');
const guestBannerCodeEl = document.getElementById('guest-banner-code');
const btnGuestJoinEl = document.getElementById('btn-guest-join');
const btnGuestTvEl = document.getElementById('btn-guest-tv');
const installedBannerEl = document.getElementById('zoom-installed-banner');
const sdkStatusEl = document.getElementById('zoom-sdk-status');

const params = new URLSearchParams(location.search);

let apiBase = '';
let zoomConfigured = false;
let zoomCapabilities = new Set();
let meetingUUID = '';
let userScreenName = (params.get('name') || '').trim().slice(0, 24);
let activeMode = 'launcher'; // 'launcher' | 'host' | 'tv' | 'play'
let hostedRoom = null; // { code, tvToken, sessionName, hostToken }
let detectedRoom = null; // { code, tvToken, sessionName }
let stageShared = false;
let pollTimer = null;

function setStatus(msg, isError = false) {
  if (!sdkStatusEl) return;
  sdkStatusEl.textContent = msg;
  sdkStatusEl.classList.toggle('is-error', isError);
}

function readServerZoomCtx() {
  const meta = document.querySelector('meta[name="whisoo-zoom-ctx"]');
  const b64 = meta?.getAttribute('content');
  if (!b64) return null;
  try {
    const json = JSON.parse(atob(b64));
    return json && typeof json === 'object' ? json : null;
  } catch {
    return null;
  }
}

function currentRoom() {
  return hostedRoom || detectedRoom;
}

function syncChrome() {
  const hasHost = !!(hostedRoom && hostedRoom.code);
  const hasGuestDetected = !hasHost && !!(detectedRoom && detectedRoom.code);

  if (tabsEl) tabsEl.hidden = activeMode === 'launcher';
  if (tabTvEl) tabTvEl.hidden = !currentRoom()?.code;
  tabHostEl?.classList.toggle('is-active', activeMode === 'host');
  tabTvEl?.classList.toggle('is-active', activeMode === 'tv');
  tabPlayEl?.classList.toggle('is-active', activeMode === 'play');

  if (hostBannerEl) {
    hostBannerEl.hidden = !hasHost;
    hostBannerEl.classList.toggle('is-live', stageShared);
  }
  if (hasHost) {
    if (hostBannerCodeEl) hostBannerCodeEl.textContent = `ROOM ${hostedRoom.code}`;
    if (hostBannerStatusEl) {
      hostBannerStatusEl.textContent = stageShared ? 'TV STAGE SHARED TO CALL' : 'ROOM READY FOR CALL';
    }
    if (btnShareStageEl) {
      btnShareStageEl.textContent = stageShared ? 'Open TV Stage' : 'Share TV Stage to Call';
    }
  }

  if (guestBannerEl) {
    guestBannerEl.hidden = !hasGuestDetected || activeMode === 'play';
  }
  if (hasGuestDetected && guestBannerCodeEl) {
    guestBannerCodeEl.textContent = `ROOM ${detectedRoom.code}`;
  }
}

function openSurface(mode, roomOverride = null) {
  activeMode = mode;
  if (launcherEl) launcherEl.hidden = true;
  if (framesWrapEl) framesWrapEl.hidden = false;

  const lang = getLang();
  const room = roomOverride || currentRoom();

  if (frameHostEl) frameHostEl.hidden = mode !== 'host';
  if (frameTvEl) frameTvEl.hidden = mode !== 'tv';
  if (framePlayEl) framePlayEl.hidden = mode !== 'play';

  if (mode === 'host' && frameHostEl) {
    const qs = new URLSearchParams({ embed: 'zoom', lang });
    const keyParam = (params.get('key') || '').trim();
    if (keyParam) qs.set('key', keyParam);
    const target = `/host?${qs}`;
    if (!frameHostEl.dataset.loaded) {
      frameHostEl.dataset.loaded = '1';
      frameHostEl.src = target;
    }
  } else if (mode === 'tv' && frameTvEl) {
    const qs = new URLSearchParams({ embed: 'zoom', lang });
    if (room?.code) qs.set('code', room.code);
    if (room?.tvToken) qs.set('token', room.tvToken);
    const target = `/tv?${qs}`;
    if (frameTvEl.dataset.currentSrc !== target) {
      frameTvEl.dataset.currentSrc = target;
      frameTvEl.src = target;
    }
  } else if (mode === 'play' && framePlayEl) {
    const qs = new URLSearchParams({ embed: 'zoom', lang });
    if (room?.code) qs.set('session', room.code);
    if (userScreenName) qs.set('name', userScreenName);
    const target = `/play?${qs}`;
    if (framePlayEl.dataset.currentSrc !== target) {
      framePlayEl.dataset.currentSrc = target;
      framePlayEl.src = target;
    }
  }

  syncChrome();
}

async function bindMeetingRoom(room) {
  if (!meetingUUID || !room?.code) return;
  const token = room.hostToken || getAuthToken('host');
  if (!token) return;
  try {
    await fetch(`${apiBase}/api/embed/zoom/meeting-room`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        meetingUUID,
        code: room.code,
        tvToken: room.tvToken || '',
        sessionName: room.sessionName || '',
      }),
    });
  } catch {}
}

async function unbindMeetingRoom() {
  if (!meetingUUID) return;
  const token = hostedRoom?.hostToken || getAuthToken('host');
  if (!token) return;
  try {
    await fetch(`${apiBase}/api/embed/zoom/meeting-room?meetingUUID=${encodeURIComponent(meetingUUID)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {}
}

async function lookupMeetingRoom({ autoOpen = false } = {}) {
  if (!meetingUUID || hostedRoom) return null;
  try {
    const res = await apiGet(apiBase, `/embed/zoom/meeting-room?meetingUUID=${encodeURIComponent(meetingUUID)}`);
    if (res.ok && res.json?.room?.code) {
      detectedRoom = res.json.room;
      syncChrome();
      if (autoOpen && activeMode === 'launcher') {
        openSurface('play', detectedRoom);
      }
      return detectedRoom;
    }
  } catch {}
  return null;
}

async function shareTvStageToZoom() {
  if (!hostedRoom?.code) return;
  openSurface('tv', hostedRoom);

  const sdk = window.zoomSdk;
  if (!zoomConfigured || !sdk) {
    stageShared = true;
    setStatus('Preview mode: showing live TV stage (inside Zoom this shares directly to the meeting).');
    syncChrome();
    return;
  }

  if (btnShareStageEl) btnShareStageEl.disabled = true;
  try {
    if (zoomCapabilities.has('startCollaborate') && typeof sdk.startCollaborate === 'function') {
      await sdk.startCollaborate({ shareScreen: true });
      stageShared = true;
      setStatus(`Collaborate & TV Stage live for room ${hostedRoom.code}.`);
    } else if (zoomCapabilities.has('shareApp') && typeof sdk.shareApp === 'function') {
      await sdk.shareApp({ action: 'start' });
      stageShared = true;
      setStatus(`Sharing TV Stage for room ${hostedRoom.code}.`);
    } else {
      stageShared = true;
      setStatus('TV Stage open — use Zoom’s Share App button in the top bar to show everyone.');
    }
  } catch (err) {
    // Fallback to shareApp if startCollaborate wasn't permitted for non-host
    try {
      if (typeof sdk.shareApp === 'function') {
        await sdk.shareApp({ action: 'start' });
        stageShared = true;
        setStatus(`Sharing TV Stage for room ${hostedRoom.code}.`);
      } else {
        setStatus(`Could not start Zoom share: ${err?.message || 'Zoom SDK error'}`, true);
      }
    } catch (err2) {
      setStatus(`Could not share TV Stage: ${err2?.message || err?.message || 'Zoom SDK error'}`, true);
    }
  } finally {
    if (btnShareStageEl) btnShareStageEl.disabled = false;
    syncChrome();
  }
}

async function inviteAllParticipants() {
  const sdk = window.zoomSdk;
  if (!zoomConfigured || !sdk || typeof sdk.sendAppInvitationToAllParticipants !== 'function') {
    setStatus('Preview mode: inside a Zoom meeting this prompts every participant to open Whisoo.');
    return;
  }
  if (btnInviteAllEl) btnInviteAllEl.disabled = true;
  try {
    await sdk.sendAppInvitationToAllParticipants();
    setStatus('Invitation sent to everyone in the Zoom meeting!');
  } catch (err) {
    setStatus(`Could not send invite: ${err?.message || 'Zoom SDK error'}`, true);
  } finally {
    if (btnInviteAllEl) btnInviteAllEl.disabled = false;
  }
}

async function openExternalUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  const sdk = window.zoomSdk;
  if (zoomConfigured && sdk && typeof sdk.openUrl === 'function') {
    try {
      await sdk.openUrl({ url });
      return;
    } catch {}
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

// Listen for same-origin postMessages from embedded /host?embed=zoom
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  const msg = e.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'whisoo:host-session' && msg.code && msg.tvToken) {
    const changed = !hostedRoom || hostedRoom.code !== msg.code;
    hostedRoom = {
      code: String(msg.code).toUpperCase().slice(0, 6),
      tvToken: String(msg.tvToken).trim(),
      sessionName: String(msg.sessionName || '').trim(),
      hostToken: String(msg.hostToken || '').trim(),
    };
    if (changed) stageShared = false;
    bindMeetingRoom(hostedRoom);
    syncChrome();
  } else if (msg.type === 'whisoo:host-session-closed') {
    unbindMeetingRoom();
    hostedRoom = null;
    stageShared = false;
    syncChrome();
  } else if (msg.type === 'whisoo:open-external' && msg.url) {
    openExternalUrl(String(msg.url));
  }
});

document.getElementById('btn-open-host')?.addEventListener('click', () => openSurface('host'));
document.getElementById('btn-open-play')?.addEventListener('click', () => openSurface('play'));
tabHostEl?.addEventListener('click', () => openSurface('host'));
tabTvEl?.addEventListener('click', () => openSurface('tv'));
tabPlayEl?.addEventListener('click', () => openSurface('play'));
btnShareStageEl?.addEventListener('click', shareTvStageToZoom);
btnInviteAllEl?.addEventListener('click', inviteAllParticipants);
btnGuestJoinEl?.addEventListener('click', () => openSurface('play', detectedRoom));
btnGuestTvEl?.addEventListener('click', () => openSurface('tv', detectedRoom));

async function bootZoomApp() {
  if (params.get('installed') === '1' && installedBannerEl) {
    installedBannerEl.hidden = false;
  }

  apiBase = await detectBase();

  // 1. Seed meetingUUID from server-decrypted x-zoom-app-context or query param
  const serverCtx = readServerZoomCtx();
  meetingUUID = String(serverCtx?.mid || params.get('meetingUUID') || '').trim();

  // 2. Initialize Zoom Apps JS SDK when running inside the Zoom client
  const sdk = window.zoomSdk;
  if (sdk && typeof sdk.config === 'function') {
    try {
      const requestedCaps = [
        'getMeetingUUID',
        'getMeetingContext',
        'getRunningContext',
        'getUserContext',
        'shareApp',
        'startCollaborate',
        'joinCollaborate',
        'onCollaborateChange',
        'sendAppInvitationToAllParticipants',
        'openUrl',
      ];
      const cfg = await sdk.config({
        version: '0.16',
        popoutSize: { width: 480, height: 720 },
        capabilities: requestedCaps,
      });
      zoomConfigured = true;
      const unsupported = new Set(cfg?.unsupportedApis || []);
      zoomCapabilities = new Set(requestedCaps.filter((c) => !unsupported.has(c)));

      if (!meetingUUID && zoomCapabilities.has('getMeetingUUID') && typeof sdk.getMeetingUUID === 'function') {
        const res = await sdk.getMeetingUUID().catch(() => null);
        if (res?.meetingUUID) meetingUUID = String(res.meetingUUID).trim();
      }
      if (!userScreenName && zoomCapabilities.has('getUserContext') && typeof sdk.getUserContext === 'function') {
        const user = await sdk.getUserContext().catch(() => null);
        if (user?.screenName) userScreenName = String(user.screenName).trim().slice(0, 24);
      }

      if (zoomCapabilities.has('onCollaborateChange') && typeof sdk.onCollaborateChange === 'function') {
        sdk.onCollaborateChange(() => {
          lookupMeetingRoom({ autoOpen: true });
        });
      }

      setStatus('Connected to Zoom.');
    } catch {
      setStatus('Standalone preview mode (open inside a Zoom meeting for Collaborate & Share).');
    }
  } else {
    setStatus('Standalone preview mode (open inside a Zoom meeting for Collaborate & Share).');
  }

  // 3. Direct ?session=CODE deep-link fallback
  const qsCode = (params.get('session') || params.get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (qsCode) {
    detectedRoom = { code: qsCode, tvToken: (params.get('token') || '').trim(), sessionName: '' };
    openSurface('play', detectedRoom);
    return;
  }

  // 4. Auto-detect if a Host already bound a Whisoo room to this Zoom meeting
  if (meetingUUID) {
    await lookupMeetingRoom({ autoOpen: true });
    // Poll lightly while on launcher in case Host launches room seconds later
    pollTimer = setInterval(() => {
      if (activeMode !== 'launcher' || hostedRoom) {
        clearInterval(pollTimer);
        pollTimer = null;
        return;
      }
      lookupMeetingRoom({ autoOpen: false });
    }, 5000);
  }
}

bootZoomApp();
