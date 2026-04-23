'use strict';

const MAX_PAGES = 6;
const THEME_CLASSES = ['dark', 'warm', 'cool', 'forest', 'rose'];
const THEME_OPTIONS = [
  { id: 'light',  label: 'Light',  color: '#f8f9fa', border: 'rgba(0,0,0,0.15)' },
  { id: 'dark',   label: 'Dark',   color: '#1a1a1a', border: '#555' },
  { id: 'warm',   label: 'Warm',   color: '#fdf6e3', border: 'rgba(0,0,0,0.12)' },
  { id: 'cool',   label: 'Cool',   color: '#edf2f9', border: 'rgba(0,0,0,0.12)' },
  { id: 'forest', label: 'Forest', color: '#eef5ee', border: 'rgba(0,0,0,0.12)' },
  { id: 'rose',   label: 'Rose',   color: '#f9f0f2', border: 'rgba(0,0,0,0.12)' },
];

let currentPageId     = null;
let currentFolderId   = null;
let currentTheme      = 'light';
let cachedPages       = [];
let cachedFolders     = [];
let defaultTitle      = 'Untitled Page';
let defaultFont       = 'Arial';
let saveTimer         = null;
let localLastModified = null;
let driveEnabled      = false;

let titleInput, textArea, addPageBtn, deletePageBtn, syncBtn, keepBtn;
let noteSquaresEl, folderSquaresEl, themeToggleBtn, settingsBtn, addFolderBtn, contextMenu, themePicker;

// ── Helpers ───────────────────────────────────────────────────────────────────

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function truncate(str, max) {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

function applyTheme(theme) {
  document.body.classList.remove(...THEME_CLASSES);
  if (theme !== 'light') document.body.classList.add(theme);
  currentTheme = theme;
  themeToggleBtn.title = `Theme: ${theme.charAt(0).toUpperCase() + theme.slice(1)} — click to change`;
  if (themePicker) {
    themePicker.querySelectorAll('.theme-option').forEach(el => {
      el.classList.toggle('active', el.dataset.theme === theme);
    });
  }
}

function applySettings() {
  document.body.style.fontFamily = defaultFont;
}

function migratePlainContent(content) {
  if (!content) return '';
  if (/<[a-z][\s\S]*>/i.test(content)) return content;
  return content
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

function updatePlaceholder() {
  textArea.classList.toggle('is-empty', textArea.textContent.trim() === '');
}

function updateToolbarState() {
  document.getElementById('fmtBold').classList.toggle('active', document.queryCommandState('bold'));
  document.getElementById('fmtItalic').classList.toggle('active', document.queryCommandState('italic'));
  document.getElementById('fmtUnderline').classList.toggle('active', document.queryCommandState('underline'));
  document.getElementById('fmtStrike').classList.toggle('active', document.queryCommandState('strikeThrough'));
}

function clearEditor() {
  titleInput.value       = defaultTitle;
  textArea.innerHTML     = '';
  applySettings();
  updatePlaceholder();
  currentPageId          = null;
  deletePageBtn.disabled = true;
}

function saveCurrentPageInMemory() {
  if (currentPageId === null) return;
  const page = cachedPages.find(p => p.id === currentPageId);
  if (page) {
    page.title   = titleInput.value || defaultTitle;
    page.content = textArea.innerHTML;
  }
}

function persistAll(opts, callback) {
  const ts   = new Date().toISOString();
  const data = { pages: cachedPages, folders: cachedFolders, lastModified: ts };
  if (opts && 'activePageId' in opts) data.activePageId = opts.activePageId;
  chrome.storage.local.set(data, callback);
}

function triggerDriveSync() {
  if (!driveEnabled || typeof Drive === 'undefined') return;
  setSyncState('syncing');
  Drive.uploadToDrive(cachedPages, cachedFolders)
    .then(ok => setSyncState(ok ? 'idle' : 'error'));
}

function debouncedSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (currentPageId !== null) persistAll(null, () => triggerDriveSync());
  }, 400);
}

function setSyncState(state) {
  if (!syncBtn) return;
  const MAP = {
    idle:         { title: 'Drive sync: up to date',    text: '☁' },
    syncing:      { title: 'Drive sync: syncing…',      text: '↻' },
    error:        { title: 'Drive sync: offline/error', text: '☁' },
    disconnected: { title: 'Connect Google Drive',      text: '☁' },
  };
  const s = MAP[state] || MAP.idle;
  syncBtn.title         = s.title;
  syncBtn.textContent   = s.text;
  syncBtn.dataset.state = state;
}

async function initDriveSync() {
  if (typeof Drive === 'undefined') return;
  const token = await Drive.getToken(false);
  if (!token) { setSyncState('disconnected'); return; }
  driveEnabled = true;
  setSyncState('syncing');

  const driveData = await Drive.downloadFromDrive();
  if (!driveData) { setSyncState('error'); return; }

  const localTs = localLastModified ? new Date(localLastModified).getTime() : 0;
  const driveTs = driveData.lastModified ? new Date(driveData.lastModified).getTime() : 0;

  if (driveTs > localTs) {
    cachedPages       = driveData.pages   || [];
    cachedFolders     = driveData.folders || [];
    localLastModified = driveData.lastModified;
    chrome.storage.local.set({
      pages: cachedPages, folders: cachedFolders, lastModified: driveData.lastModified
    });
    const stillActive = cachedPages.find(p => p.id === currentPageId);
    if (!stillActive) {
      if (cachedPages.length > 0) {
        const first = cachedPages[0];
        currentPageId          = first.id;
        titleInput.value       = first.title;
        textArea.innerHTML     = migratePlainContent(first.content);
        updatePlaceholder();
        deletePageBtn.disabled = false;
      } else {
        clearEditor();
      }
    }
    renderNoteSquares(cachedPages, currentFolderId);
    renderFolderSquares(cachedFolders);
  } else if (driveTs < localTs) {
    Drive.uploadToDrive(cachedPages, cachedFolders);
  }
  setSyncState('idle');
}

function stripHtml(html) {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.textContent || div.innerText || '';
}

function saveCurrentPageToKeep(pageId) {
  const id   = pageId || currentPageId;
  const page = cachedPages.find(p => p.id === id);
  if (!page || !keepBtn) return;
  keepBtn.disabled    = true;
  keepBtn.textContent = '…';
  chrome.runtime.sendMessage(
    { action: 'saveToKeep', title: page.title, content: stripHtml(page.content) },
    res => {
      keepBtn.disabled    = false;
      keepBtn.textContent = '📌';
      keepBtn.title       = (res && res.ok) ? '✓ Saved to Keep!' : '✗ Save failed — check Keep tab';
      setTimeout(() => { keepBtn.title = 'Save to Google Keep'; }, 2500);
    }
  );
}

// ── Theme picker ──────────────────────────────────────────────────────────────

function buildThemePicker() {
  themePicker = document.getElementById('themePicker');
  THEME_OPTIONS.forEach(opt => {
    const el  = document.createElement('div');
    el.className    = 'theme-option' + (opt.id === currentTheme ? ' active' : '');
    el.dataset.theme = opt.id;

    const dot = document.createElement('div');
    dot.className        = 'theme-dot';
    dot.style.background = opt.color;
    dot.style.border     = `1px solid ${opt.border}`;

    const lbl = document.createElement('span');
    lbl.textContent = opt.label;

    el.appendChild(dot);
    el.appendChild(lbl);
    el.onclick = e => {
      e.stopPropagation();
      applyTheme(opt.id);
      chrome.storage.sync.set({ theme: opt.id });
      hideThemePicker();
    };
    themePicker.appendChild(el);
  });
}

function showThemePicker() { themePicker.classList.add('open'); }
function hideThemePicker() { themePicker.classList.remove('open'); }
function toggleThemePicker() {
  themePicker.classList.contains('open') ? hideThemePicker() : showThemePicker();
}

// ── Render ────────────────────────────────────────────────────────────────────

function renderNoteSquares(pages, filterFolderId) {
  noteSquaresEl.innerHTML = '';

  const visible = filterFolderId !== null
    ? pages.filter(p => p.folderId === filterFolderId)
    : pages.filter(p => !p.folderId);

  if (visible.length === 0) {
    const hint = document.createElement('div');
    hint.className   = 'empty-hint';
    hint.textContent = filterFolderId !== null
      ? 'No pages in this folder'
      : pages.length > 0
        ? 'All pages are in folders'
        : 'Click "New Page" to get started';
    noteSquaresEl.appendChild(hint);
  }

  visible.forEach(page => {
    const sq = document.createElement('div');
    sq.className     = 'note-square' + (page.id === currentPageId ? ' active' : '');
    sq.textContent   = truncate(page.title || 'Untitled Page', 18);
    sq.title         = page.title || 'Untitled Page';
    sq.onclick       = () => switchPage(page.id);
    sq.oncontextmenu = e => { e.preventDefault(); showNoteContextMenu(page.id, e.clientX, e.clientY); };
    noteSquaresEl.appendChild(sq);
  });

  deletePageBtn.disabled = (currentPageId === null);
}

function renderFolderSquares(folders) {
  folderSquaresEl.innerHTML = '';

  if (currentFolderId !== null) {
    const chip = document.createElement('div');
    chip.className   = 'folder-square all-notes';
    chip.textContent = '✕ All Notes';
    chip.title       = 'Show all pages';
    chip.onclick     = () => {
      currentFolderId = null;
      renderNoteSquares(cachedPages, null);
      renderFolderSquares(cachedFolders);
    };
    folderSquaresEl.appendChild(chip);
  }

  if (folders.length === 0) {
    const hint = document.createElement('div');
    hint.className   = 'empty-hint';
    hint.textContent = 'No folders yet';
    folderSquaresEl.appendChild(hint);
    return;
  }

  folders.forEach(folder => {
    const sq = document.createElement('div');
    sq.className     = 'folder-square' + (folder.id === currentFolderId ? ' active' : '');
    sq.textContent   = '📁 ' + truncate(folder.name, 14);
    sq.title         = folder.name + ' (double-click to rename, right-click for options)';
    sq.onclick       = () => setFolderFilter(folder.id);
    sq.ondblclick    = e => { e.preventDefault(); inlineRenameFolder(folder.id); };
    sq.oncontextmenu = e => { e.preventDefault(); showFolderContextMenu(folder.id, e.clientX, e.clientY); };
    folderSquaresEl.appendChild(sq);
  });
}

// ── Page navigation ───────────────────────────────────────────────────────────

function switchPage(newId) {
  if (newId === currentPageId) return;

  if (currentPageId !== null) {
    const cur = cachedPages.find(p => p.id === currentPageId);
    if (cur) { cur.title = titleInput.value || defaultTitle; cur.content = textArea.innerHTML; }
  }

  persistAll({ activePageId: newId }, () => {
    currentPageId = newId;
    const page    = cachedPages.find(p => p.id === newId);
    if (page) {
      titleInput.value   = page.title;
      textArea.innerHTML = migratePlainContent(page.content);
    }
    updatePlaceholder();
    applySettings();
    deletePageBtn.disabled = false;
    renderNoteSquares(cachedPages, currentFolderId);
    triggerDriveSync();
  });
}

// ── Page CRUD ─────────────────────────────────────────────────────────────────

function createNewPage() {
  if (addPageBtn.disabled) return;

  const currentTitle   = titleInput.value.trim() || defaultTitle;
  const currentContent = textArea.innerHTML;
  const hasDraft       = currentPageId === null
    && (textArea.textContent.trim() !== '' || currentTitle !== defaultTitle);

  if (hasDraft) {
    if (cachedPages.length >= MAX_PAGES) { alert(`Maximum of ${MAX_PAGES} pages reached.`); return; }
    cachedPages.push({ id: generateId(), title: currentTitle, content: currentContent, folderId: currentFolderId });
  } else if (currentPageId !== null) {
    const idx = cachedPages.findIndex(p => p.id === currentPageId);
    if (idx !== -1) { cachedPages[idx].title = currentTitle; cachedPages[idx].content = currentContent; }
  }

  if (cachedPages.length >= MAX_PAGES) {
    if (hasDraft) {
      const draftId = cachedPages[cachedPages.length - 1].id;
      persistAll({ activePageId: draftId }, () => {
        currentPageId          = draftId;
        deletePageBtn.disabled = false;
        renderNoteSquares(cachedPages, currentFolderId);
        triggerDriveSync();
      });
    } else {
      alert(`Maximum of ${MAX_PAGES} pages reached.`);
    }
    return;
  }

  addPageBtn.disabled = true;
  let newTitle = defaultTitle, count = 2;
  while (cachedPages.some(p => p.title === newTitle)) newTitle = `${defaultTitle} (${count++})`;

  const newPage = { id: generateId(), title: newTitle, content: '', folderId: currentFolderId };
  cachedPages.push(newPage);

  persistAll({ activePageId: newPage.id }, () => {
    addPageBtn.disabled    = false;
    currentPageId          = newPage.id;
    titleInput.value       = newPage.title;
    textArea.innerHTML     = '';
    updatePlaceholder();
    applySettings();
    deletePageBtn.disabled = false;
    renderNoteSquares(cachedPages, currentFolderId);
    triggerDriveSync();
  });
}

function deletePage() {
  if (currentPageId === null) return;
  const page = cachedPages.find(p => p.id === currentPageId);
  if (!confirm(`Delete "${page ? page.title : 'this page'}"?`)) return;

  cachedPages = cachedPages.filter(p => p.id !== currentPageId);
  persistAll({ activePageId: null }, () => {
    clearEditor();
    renderNoteSquares(cachedPages, currentFolderId);
    triggerDriveSync();
  });
}

// ── Folders ───────────────────────────────────────────────────────────────────

function setFolderFilter(folderId) {
  currentFolderId = (currentFolderId === folderId) ? null : folderId;
  renderNoteSquares(cachedPages, currentFolderId);
  renderFolderSquares(cachedFolders);
}

function createNewFolder() {
  const name = prompt('Folder name:');
  if (!name || !name.trim()) return;
  cachedFolders.push({ id: generateId(), name: name.trim() });
  persistAll(null, () => { renderFolderSquares(cachedFolders); triggerDriveSync(); });
}

function inlineRenameFolder(folderId) {
  const folder = cachedFolders.find(f => f.id === folderId);
  if (!folder) return;
  const newName = prompt('Rename folder:', folder.name);
  if (newName === null || !newName.trim()) return;
  folder.name = newName.trim();
  persistAll(null, () => { renderFolderSquares(cachedFolders); triggerDriveSync(); });
}

function deleteFolder(folderId) {
  const folder = cachedFolders.find(f => f.id === folderId);
  if (!folder) return;
  if (!confirm(`Delete folder "${folder.name}"?\nPages inside will become unassigned.`)) return;
  cachedPages.forEach(p => { if (p.folderId === folderId) p.folderId = null; });
  cachedFolders = cachedFolders.filter(f => f.id !== folderId);
  if (currentFolderId === folderId) currentFolderId = null;
  persistAll(null, () => {
    renderNoteSquares(cachedPages, currentFolderId);
    renderFolderSquares(cachedFolders);
    triggerDriveSync();
  });
}

function assignPageToFolder(pageId, folderId) {
  const page = cachedPages.find(p => p.id === pageId);
  if (!page) return;
  page.folderId = (page.folderId === folderId) ? null : folderId;
  persistAll(null, () => { renderNoteSquares(cachedPages, currentFolderId); triggerDriveSync(); });
}

// ── Context menu ──────────────────────────────────────────────────────────────

function showNoteContextMenu(pageId, x, y) {
  const items = [];
  items.push({
    label: '📌 Save to Keep',
    onClick: () => saveCurrentPageToKeep(pageId)
  });
  if (cachedFolders.length > 0) {
    items.push({ separator: true });
    const page = cachedPages.find(p => p.id === pageId);
    cachedFolders.forEach(folder => {
      const assigned = page && page.folderId === folder.id;
      items.push({
        label:   (assigned ? '✓ ' : '') + '📁 ' + folder.name,
        onClick: () => assignPageToFolder(pageId, folder.id)
      });
    });
  }
  items.push({ separator: true });
  items.push({
    label: '✕ Delete', danger: true,
    onClick: () => {
      if (pageId === currentPageId) {
        deletePage();
      } else {
        const p = cachedPages.find(pg => pg.id === pageId);
        if (!p || !confirm(`Delete "${p.title}"?`)) return;
        cachedPages = cachedPages.filter(pg => pg.id !== pageId);
        persistAll(null, () => { renderNoteSquares(cachedPages, currentFolderId); triggerDriveSync(); });
      }
    }
  });
  showContextMenu(items, x, y);
}

function showFolderContextMenu(folderId, x, y) {
  showContextMenu([
    { label: '✏ Rename',        onClick: () => inlineRenameFolder(folderId) },
    { separator: true },
    { label: '✕ Delete folder', danger: true, onClick: () => deleteFolder(folderId) }
  ], x, y);
}

function showContextMenu(items, x, y) {
  contextMenu.innerHTML = '';
  items.forEach(item => {
    if (item.separator) {
      const sep = document.createElement('div');
      sep.className = 'ctx-separator';
      contextMenu.appendChild(sep);
    } else {
      const el = document.createElement('div');
      el.className   = 'ctx-item' + (item.danger ? ' ctx-danger' : '');
      el.textContent = item.label;
      el.onclick     = e => { e.stopPropagation(); hideContextMenu(); item.onClick(); };
      contextMenu.appendChild(el);
    }
  });
  contextMenu.style.display = 'block';
  const mw = 170, mh = contextMenu.scrollHeight || items.length * 30;
  const bw = document.body.offsetWidth, bh = window.innerHeight;
  contextMenu.style.left = (x + mw > bw ? bw - mw - 4 : x) + 'px';
  contextMenu.style.top  = (y + mh > bh ? bh - mh - 4 : y) + 'px';
}

function hideContextMenu() {
  contextMenu.style.display = 'none';
}

// ── Init ──────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  titleInput      = document.getElementById('titleInput');
  textArea        = document.getElementById('scratchPad');
  addPageBtn      = document.getElementById('addPageBtn');
  deletePageBtn   = document.getElementById('deletePageBtn');
  noteSquaresEl   = document.getElementById('noteSquares');
  folderSquaresEl = document.getElementById('folderSquares');
  themeToggleBtn  = document.getElementById('themeToggleBtn');
  settingsBtn     = document.getElementById('settingsBtn');
  addFolderBtn    = document.getElementById('addFolderBtn');
  contextMenu     = document.getElementById('contextMenu');
  syncBtn         = document.getElementById('syncBtn');
  keepBtn         = document.getElementById('keepBtn');

  buildThemePicker();

  // Apply theme before first render (prevents flash)
  chrome.storage.sync.get(['theme'], syncResult => {
    applyTheme(syncResult.theme || 'light');

    chrome.storage.sync.get(['defaultTitle', 'defaultFont'], settingsResult => {
      if (settingsResult.defaultTitle) defaultTitle = settingsResult.defaultTitle;
      if (settingsResult.defaultFont)  defaultFont  = settingsResult.defaultFont;

      chrome.storage.local.get(['pages', 'folders', 'activePageId', 'lastModified'], localResult => {
        cachedPages       = localResult.pages   || [];
        cachedFolders     = localResult.folders || [];
        localLastModified = localResult.lastModified || null;

        const savedId = localResult.activePageId;
        const active  = savedId ? cachedPages.find(p => p.id === savedId) : null;

        if (active) {
          currentPageId          = active.id;
          titleInput.value       = active.title;
          textArea.innerHTML     = migratePlainContent(active.content);
          applySettings();
          updatePlaceholder();
          deletePageBtn.disabled = false;
        } else {
          clearEditor();
        }

        renderNoteSquares(cachedPages, currentFolderId);
        renderFolderSquares(cachedFolders);

        // Drive sync — async, never blocks initial render
        initDriveSync();
      });
    });
  });

  syncBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
  keepBtn.addEventListener('click', () => saveCurrentPageToKeep());

  textArea.addEventListener('input', () => {
    updatePlaceholder();
    saveCurrentPageInMemory();
    debouncedSave();
  });

  document.addEventListener('selectionchange', () => {
    if (document.activeElement === textArea) updateToolbarState();
  });

  function execFormat(cmd, value) {
    textArea.focus();
    document.execCommand(cmd, false, value || null);
    updateToolbarState();
    saveCurrentPageInMemory();
    debouncedSave();
  }

  document.getElementById('fmtBold').addEventListener('mousedown',      e => { e.preventDefault(); execFormat('bold'); });
  document.getElementById('fmtItalic').addEventListener('mousedown',    e => { e.preventDefault(); execFormat('italic'); });
  document.getElementById('fmtUnderline').addEventListener('mousedown', e => { e.preventDefault(); execFormat('underline'); });
  document.getElementById('fmtStrike').addEventListener('mousedown',    e => { e.preventDefault(); execFormat('strikeThrough'); });
  document.getElementById('fmtBullet').addEventListener('mousedown',    e => { e.preventDefault(); execFormat('insertUnorderedList'); });
  document.getElementById('fmtOrdered').addEventListener('mousedown',   e => { e.preventDefault(); execFormat('insertOrderedList'); });

  titleInput.addEventListener('input', () => {
    saveCurrentPageInMemory();
    renderNoteSquares(cachedPages, currentFolderId);
    debouncedSave();
  });

  titleInput.addEventListener('blur', () => {
    if (currentPageId === null) return;
    let title = titleInput.value.trim() || defaultTitle;
    if (!titleInput.value.trim()) titleInput.value = defaultTitle;
    let candidate = title, count = 2;
    while (cachedPages.some(p => p.id !== currentPageId && p.title === candidate)) {
      candidate = `${title} (${count++})`;
    }
    if (candidate !== title) {
      titleInput.value = candidate;
      saveCurrentPageInMemory();
      renderNoteSquares(cachedPages, currentFolderId);
    }
    debouncedSave();
  });

  addPageBtn.addEventListener('click', createNewPage);
  deletePageBtn.addEventListener('click', deletePage);
  addFolderBtn.addEventListener('click', createNewFolder);
  settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());

  themeToggleBtn.addEventListener('click', e => {
    e.stopPropagation();
    toggleThemePicker();
  });

  document.addEventListener('click', e => {
    if (contextMenu.style.display === 'block' && !contextMenu.contains(e.target)) {
      hideContextMenu();
    }
    if (themePicker.classList.contains('open')
        && !themePicker.contains(e.target)
        && e.target !== themeToggleBtn) {
      hideThemePicker();
    }
  });
});
