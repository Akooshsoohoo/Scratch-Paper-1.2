'use strict';

document.addEventListener('DOMContentLoaded', () => {
  const defaultTitleInput = document.getElementById('defaultTitleInput');
  const fontSelect        = document.getElementById('fontSelect');
  const themePresets      = document.getElementById('themePresets');
  const saveBtn           = document.getElementById('saveBtn');
  const saveStatus        = document.getElementById('saveStatus');

  let selectedTheme = 'light';

  // ── Theme swatch selection ────────────────────────────────────────────────────
  function selectTheme(theme) {
    selectedTheme = theme;
    themePresets.querySelectorAll('.preset').forEach(btn => {
      btn.classList.toggle('selected', btn.dataset.theme === theme);
    });
    applyPageTheme(theme);
  }

  themePresets.addEventListener('click', e => {
    const btn = e.target.closest('.preset');
    if (btn) selectTheme(btn.dataset.theme);
  });

  // ── Apply theme to this options page (live preview) ──────────────────────────
  const THEME_CLASSES = ['dark', 'warm', 'cool', 'forest', 'rose'];
  function applyPageTheme(theme) {
    document.body.classList.remove(...THEME_CLASSES);
    if (theme !== 'light') document.body.classList.add(theme);
  }

  // ── Load saved settings ───────────────────────────────────────────────────────
  chrome.storage.sync.get(['defaultTitle', 'defaultFont', 'theme'], result => {
    defaultTitleInput.value = result.defaultTitle || 'Untitled Page';

    const storedFont = result.defaultFont || 'Arial';
    for (const opt of fontSelect.options) {
      if (opt.value === storedFont) { fontSelect.value = storedFont; break; }
    }

    selectTheme(result.theme || 'light');
  });

  // ── Google Drive ──────────────────────────────────────────────────────────────
  const driveConnect      = document.getElementById('driveConnect');
  const driveConnected    = document.getElementById('driveConnected');
  const driveSignInBtn    = document.getElementById('driveSignInBtn');
  const driveSignOutBtn   = document.getElementById('driveSignOutBtn');
  const driveAccountName  = document.getElementById('driveAccountName');
  const driveAccountEmail = document.getElementById('driveAccountEmail');
  const driveError        = document.getElementById('driveError');

  function showConnected(user) {
    driveConnect.style.display   = 'none';
    driveConnected.style.display = 'block';
    driveAccountName.textContent  = user.name  || '';
    driveAccountEmail.textContent = user.email || '';
    driveError.style.display = 'none';
  }

  function showDisconnected() {
    driveConnect.style.display   = 'block';
    driveConnected.style.display = 'none';
  }

  // Check connection state on page load (silent — never prompts)
  Drive.getSignedInUser().then(user => user ? showConnected(user) : showDisconnected());

  driveSignInBtn.addEventListener('click', async () => {
    driveSignInBtn.disabled     = true;
    driveSignInBtn.textContent  = 'Connecting…';
    driveError.style.display    = 'none';

    const token = await Drive.signIn();
    if (!token) {
      driveSignInBtn.disabled    = false;
      driveSignInBtn.textContent = 'Connect Google Drive';
      driveError.style.display   = 'block';
      return;
    }
    const user = await Drive.getSignedInUser();
    if (user) {
      showConnected(user);
    } else {
      driveSignInBtn.disabled    = false;
      driveSignInBtn.textContent = 'Connect Google Drive';
      driveError.style.display   = 'block';
    }
  });

  driveSignOutBtn.addEventListener('click', async () => {
    driveSignOutBtn.disabled = true;
    await Drive.signOut();
    showDisconnected();
    driveSignOutBtn.disabled = false;
  });

  // ── Save ──────────────────────────────────────────────────────────────────────
  saveBtn.addEventListener('click', () => {
    const settings = {
      defaultTitle: defaultTitleInput.value.trim() || 'Untitled Page',
      defaultFont:  fontSelect.value,
      theme:        selectedTheme
    };

    chrome.storage.sync.set(settings, () => {
      saveStatus.textContent = '✓ Saved';
      saveStatus.classList.add('visible');
      setTimeout(() => saveStatus.classList.remove('visible'), 2200);
    });
  });
});
