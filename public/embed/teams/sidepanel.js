// Whisoo Phase 3 — Microsoft Teams Meeting Side Panel Adapter
// Connects to `@microsoft/teams-js` v2 (`window.microsoftTeams`), reads the
// live `meeting.id` and client-side user display name, binds hosted Whisoo
// rooms via `/api/embed/teams/meeting-room` (SHA-256 hashed meeting ID),
// pushes the live TV stage onto the Teams Meeting Stage via
// `meeting.shareAppContentToStage`, and auto-joins guests in the same call!

import { detectBase, apiGet, getAuthToken } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';
import { getLang } from '/js/shared/i18n.js';

initTheme();

const launcherEl = document.getElementById('teams-launcher');
const framesWrapEl = document.getElementById('teams-frames');
const frameHostEl = document.getElementById('frame-host');
const frameTvEl = document.getElementById('frame-tv');
const framePlayEl = document.getElementById('frame-play');
const tabsEl = document.getElementById('teams-tabs');
const tabHostEl = document.getElementById('tab-host');
const tabTvEl = document.getElementById('tab-tv');
const tabPlayEl = document.getElementById('tab-play');
const hostBannerEl = document.getElementById('host-banner');
const hostBannerStatusEl = document.getElementById('host-banner-status');
const hostBannerCodeEl = document.getElementById('host-banner-code');
const btnShareStageEl = document.getElementById('btn-share-stage');
const btnPreviewTvEl = document.getElementById('btn-preview-tv');
const guestBannerEl = document.getElementById('guest-banner');
const guestBannerCodeEl = document.getElementById('guest-banner-code');
const btnGuestJoinEl = document.getElementById('btn-guest-join');
const btnGuestTvEl = document.getElementById('btn-guest-tv');
const sdkStatusEl = document.getElementById('teams-sdk-status');

const params = new URLSearchParams(location.search);

let apiBase = '';
let teamsReady = false;
let meetingId = (params.get('meetingId') || '').trim();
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

function extractNameFromTeamsUser(user) {
  if (!user || typeof user !== 'object') return '';
  if (user.displayName) return String(user.displayName).trim().slice(0, 24);
  if (user.userPrincipalName) {
    const local = String(user.userPrincipalName).split('@')[0] || '';
    const cleaned = local.replace(/[._-]+/g, ' ').trim();
    if (cleaned) {
      return cleaned
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
        .slice(0, 24);
    }
  }
  return '';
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
      hostBannerStatusEl.textContent = stageShared ? 'LIVE ON TEAMS STAGE' : 'ROOM READY FOR CALL';
    }
    if (btnShareStageEl) {
      btnShareStageEl.textContent = stageShared ? 'Re-Share TV to Stage' : 'Share TV to Meeting Stage';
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
    const qs = new URLSearchParams({ embed: 'teams', lang });
    const keyParam = (params.get('key') || '').trim();
    if (keyParam) qs.set('key', keyParam);
    const target = `/host?${qs}`;
    if (!frameHostEl.dataset.loaded) {
      frameHostEl.dataset.loaded = '1';
      frameHostEl.src = target;
    }
  } else if (mode === 'tv' && frameTvEl) {
    const qs = new URLSearchParams({ embed: 'teams', lang });
    if (room?.code) qs.set('code', room.code);
    if (room?.tvToken) qs.set('token', room.tvToken);
    const target = `/tv?${qs}`;
    if (frameTvEl.dataset.currentSrc !== target) {
      frameTvEl.dataset.currentSrc = target;
      frameTvEl.src = target;
    }
  } else if (mode === 'play' && framePlayEl) {
    const qs = new URLSearchParams({ embed: 'teams', lang });
    if (room?.code) qs.set('code', room.code);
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
  if (!meetingId || !room?.code) return;
  const token = room.hostToken || getAuthToken('host');
  if (!token) return;
  try {
    await fetch(`${apiBase}/api/embed/teams/meeting-room`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        meetingId,
        code: room.code,
        tvToken: room.tvToken || '',
        sessionName: room.sessionName || '',
      }),
    });
  } catch {}
}

async function unbindMeetingRoom() {
  if (!meetingId) return;
  const token = hostedRoom?.hostToken || getAuthToken('host');
  if (!token) return;
  try {
    await fetch(`${apiBase}/api/embed/teams/meeting-room?meetingId=${encodeURIComponent(meetingId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {}
}

async function lookupMeetingRoom({ autoOpen = false } = {}) {
  if (!meetingId || hostedRoom) return null;
  try {
    const res = await apiGet(apiBase, `/embed/teams/meeting-room?meetingId=${encodeURIComponent(meetingId)}`);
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

function buildStageUrl(room) {
  const qs = new URLSearchParams();
  if (room?.code) qs.set('code', room.code);
  if (room?.tvToken) qs.set('token', room.tvToken);
  if (meetingId) qs.set('meetingId', meetingId);
  return `${location.origin}/embed/teams/stage?${qs.toString()}`;
}

async function shareTvToTeamsStage() {
  if (!hostedRoom?.code) return;
  const stageUrl = buildStageUrl(hostedRoom);
  const teams = window.microsoftTeams;

  if (!teamsReady || !teams?.meeting?.shareAppContentToStage) {
    stageShared = true;
    openSurface('tv', hostedRoom);
    setStatus('Preview mode: showing live TV stage (inside Teams this pushes straight to the Meeting Stage).');
    syncChrome();
    return;
  }

  if (btnShareStageEl) btnShareStageEl.disabled = true;
  try {
    await new Promise((resolve, reject) => {
      teams.meeting.shareAppContentToStage((err, result) => {
        if (err) reject(err);
        else resolve(result);
      }, stageUrl);
    });
    stageShared = true;
    setStatus(`TV Stage live on Microsoft Teams Stage for room ${hostedRoom.code}!`);
  } catch (err) {
    const msg = err?.message || err?.errorCode || 'Teams share error';
    setStatus(`Could not push to Teams Stage (${msg}). Opening TV tab locally instead.`, true);
    openSurface('tv', hostedRoom);
  } finally {
    if (btnShareStageEl) btnShareStageEl.disabled = false;
    syncChrome();
  }
}

async function openExternalUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  const teams = window.microsoftTeams;
  if (teamsReady && teams?.app?.openLink) {
    try {
      await teams.app.openLink(url);
      return;
    } catch {}
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

// Listen for same-origin postMessages from embedded /host?embed=teams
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
btnShareStageEl?.addEventListener('click', shareTvToTeamsStage);
btnPreviewTvEl?.addEventListener('click', () => openSurface('tv', hostedRoom));
btnGuestJoinEl?.addEventListener('click', () => openSurface('play', detectedRoom));
btnGuestTvEl?.addEventListener('click', () => openSurface('tv', detectedRoom));

async function bootTeamsSidePanel() {
  apiBase = await detectBase();

  const teams = window.microsoftTeams;
  if (teams?.app?.initialize) {
    try {
      await teams.app.initialize();
      teamsReady = true;
      const ctx = await teams.app.getContext();
      if (!meetingId && ctx?.meeting?.id) {
        meetingId = String(ctx.meeting.id).trim();
      }
      if (!userScreenName) {
        userScreenName = extractNameFromTeamsUser(ctx?.user);
      }
      // If Teams loads this URL inside the Meeting Stage context, redirect straight to the full-bleed Stage!
      if (ctx?.page?.frameContext === 'meetingStage') {
        const qs = new URLSearchParams();
        if (meetingId) qs.set('meetingId', meetingId);
        location.replace(`/embed/teams/stage${qs.toString() ? `?${qs}` : ''}`);
        return;
      }
      setStatus('Connected to Microsoft Teams.');
    } catch {
      setStatus('Standalone preview mode (open inside a Microsoft Teams meeting for live Stage sharing).');
    }
  } else {
    setStatus('Standalone preview mode (open inside a Microsoft Teams meeting for live Stage sharing).');
  }

  // Direct ?code=CODE deep-link fallback
  const qsCode = (params.get('code') || params.get('session') || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  if (qsCode) {
    detectedRoom = { code: qsCode, tvToken: (params.get('token') || '').trim(), sessionName: '' };
    openSurface('play', detectedRoom);
    return;
  }

  // Auto-detect if a Host already bound a Whisoo room to this Teams meeting
  if (meetingId) {
    await lookupMeetingRoom({ autoOpen: true });
    pollTimer = setInterval(() => {
      if (activeMode !== 'launcher' || hostedRoom) {
        clearInterval(pollTimer);
        pollTimer = null;
        return;
      }
      lookupMeetingRoom({ autoOpen: true });
    }, 4000);
  }
}

bootTeamsSidePanel();
