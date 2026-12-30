// Whisoo Phase 3 — Microsoft Teams Pre-Meeting Tab Configuration
// Enables the Teams "Save" button immediately so organizers add Whisoo in 1 click.

import { initTheme } from '/js/shared/theme.js';

initTheme();

const statusEl = document.getElementById('config-status');

function setStatus(msg, isError = false) {
  if (!statusEl) return;
  statusEl.textContent = msg;
  statusEl.classList.toggle('is-error', isError);
}

async function bootConfig() {
  const teams = window.microsoftTeams;
  if (!teams?.app?.initialize) {
    setStatus('Preview mode: inside Microsoft Teams, clicking Save pins Whisoo to the meeting.');
    return;
  }
  try {
    await teams.app.initialize();
    teams.pages.config.registerOnSaveHandler((saveEvent) => {
      const origin = location.origin.replace(/\/+$/, '');
      teams.pages.config
        .setConfig({
          entityId: 'whisoo-meeting-stage',
          suggestedDisplayName: 'Whisoo',
          contentUrl: `${origin}/embed/teams/sidepanel`,
          websiteUrl: 'https://whisoo.com',
        })
        .then(() => saveEvent.notifySuccess())
        .catch((err) => saveEvent.notifyFailure(String(err?.message || err || 'save_failed')));
    });
    teams.pages.config.setValidityState(true);
    setStatus('Connected to Microsoft Teams — click Save to add Whisoo.');
  } catch {
    setStatus('Preview mode: open from Microsoft Teams to add Whisoo to a meeting.');
  }
}

bootConfig();
