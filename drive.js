'use strict';

// ── Setup instructions ────────────────────────────────────────────────────────
// Before Drive sync works, complete this one-time setup:
//  1. console.cloud.google.com → create a project
//  2. Enable Google Drive API (APIs & Services → Library)
//  3. OAuth consent screen → External, add scope "drive.file"
//  4. Credentials → Create OAuth 2.0 Client ID → Chrome Extension
//  5. Load this extension at chrome://extensions, copy its Extension ID
//  6. Paste the Extension ID into the credential's "Application ID" field
//  7. Copy the generated client_id into manifest.json → oauth2.client_id
// ─────────────────────────────────────────────────────────────────────────────

const Drive = (() => {
  const DRIVE_API  = 'https://www.googleapis.com/drive/v3';
  const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
  const FILE_NAME  = 'scratch-paper-notes.json';
  const MIME_JSON  = 'application/json';
  const TIMEOUT_MS = 8000;

  // ── Auth ────────────────────────────────────────────────────────────────────

  function getToken(interactive = false) {
    return new Promise(resolve => {
      chrome.identity.getAuthToken({ interactive }, token => {
        resolve(chrome.runtime.lastError || !token ? null : token);
      });
    });
  }

  async function getSignedInUser() {
    const token = await getToken(false);
    if (!token) return null;
    try {
      const res = await withTimeout(fetch(
        'https://www.googleapis.com/oauth2/v3/userinfo',
        { headers: { Authorization: `Bearer ${token}` } }
      ));
      if (!res || !res.ok) return null;
      const d = await res.json();
      return { email: d.email || '', name: d.name || d.email || '' };
    } catch { return null; }
  }

  async function signIn() { return getToken(true); }

  async function signOut() {
    const token = await getToken(false);
    if (token) {
      await new Promise(r => chrome.identity.removeCachedAuthToken({ token }, r));
      fetch(`https://accounts.google.com/o/oauth2/revoke?token=${token}`).catch(() => {});
    }
    chrome.storage.local.remove('driveFileId');
  }

  // ── HTTP helper with 401 retry ──────────────────────────────────────────────

  function withTimeout(promise) {
    return Promise.race([
      promise,
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), TIMEOUT_MS))
    ]);
  }

  async function driveRequest(url, opts, token) {
    try {
      let res = await withTimeout(fetch(url, {
        ...opts,
        headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` }
      }));
      if (res && res.status === 401) {
        await new Promise(r => chrome.identity.removeCachedAuthToken({ token }, r));
        const fresh = await getToken(false);
        if (!fresh) return null;
        res = await withTimeout(fetch(url, {
          ...opts,
          headers: { ...(opts.headers || {}), Authorization: `Bearer ${fresh}` }
        }));
      }
      return res || null;
    } catch { return null; }
  }

  // ── File management ─────────────────────────────────────────────────────────

  async function findFile(token) {
    const q   = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
    const res = await driveRequest(
      `${DRIVE_API}/files?q=${q}&fields=files(id,modifiedTime)&spaces=drive`,
      {}, token
    );
    if (!res || !res.ok) return null;
    try {
      const d = await res.json();
      return (d.files && d.files.length > 0) ? d.files[0] : null;
    } catch { return null; }
  }

  async function createFile(token, content) {
    const bound    = 'SP_BOUNDARY_314159';
    const metadata = JSON.stringify({ name: FILE_NAME, mimeType: MIME_JSON });
    const body     = [
      `--${bound}`,
      'Content-Type: application/json; charset=UTF-8', '',
      metadata,
      `--${bound}`,
      `Content-Type: ${MIME_JSON}`, '',
      content || '{}',
      `--${bound}--`
    ].join('\r\n');

    const res = await driveRequest(
      `${UPLOAD_API}/files?uploadType=multipart&fields=id`,
      { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary="${bound}"` }, body },
      token
    );
    if (!res || !res.ok) return null;
    try { const d = await res.json(); return d.id || null; }
    catch { return null; }
  }

  async function findOrCreateFile(token, initialContent) {
    const local  = await new Promise(r => chrome.storage.local.get('driveFileId', r));
    let   fileId = local.driveFileId || null;

    if (fileId) {
      const check = await driveRequest(`${DRIVE_API}/files/${fileId}?fields=id`, {}, token);
      if (!check || !check.ok) fileId = null;
    }
    if (!fileId) {
      const found = await findFile(token);
      fileId = found ? found.id : await createFile(token, initialContent);
      if (fileId) chrome.storage.local.set({ driveFileId: fileId });
    }
    return fileId;
  }

  // ── Upload / Download ───────────────────────────────────────────────────────

  async function uploadToDrive(pages, folders) {
    const token = await getToken(false);
    if (!token) return false;

    const payload = { lastModified: new Date().toISOString(), pages, folders };
    const content = JSON.stringify(payload);
    const fileId  = await findOrCreateFile(token, content);
    if (!fileId) return false;

    const res = await driveRequest(
      `${UPLOAD_API}/files/${fileId}?uploadType=media&fields=id`,
      { method: 'PATCH', headers: { 'Content-Type': MIME_JSON }, body: content },
      token
    );
    if (res && res.ok) {
      chrome.storage.local.set({ lastModified: payload.lastModified });
      return true;
    }
    return false;
  }

  async function downloadFromDrive() {
    const token = await getToken(false);
    if (!token) return null;

    const fileId = await findOrCreateFile(token, null);
    if (!fileId) return null;

    const res = await driveRequest(`${DRIVE_API}/files/${fileId}?alt=media`, {}, token);
    if (!res || !res.ok) return null;
    try {
      const text = await res.text();
      if (!text || text.trim() === '' || text.trim() === '{}' || text.trim() === 'null') return null;
      return JSON.parse(text);
    } catch { return null; }
  }

  return { getToken, getSignedInUser, signIn, signOut, uploadToDrive, downloadFromDrive };
})();
