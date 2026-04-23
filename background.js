'use strict';

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'saveToKeep') {
    saveNoteToKeep(msg.title, msg.content)
      .then(ok => sendResponse({ ok }))
      .catch(() => sendResponse({ ok: false }));
    return true; // keep the message channel open for the async response
  }
});

async function saveNoteToKeep(title, content) {
  // Reuse an existing Keep tab or open one in the background
  const existing = await chrome.tabs.query({ url: 'https://keep.google.com/*' });
  let tab = existing[0] || null;

  if (!tab) {
    tab = await chrome.tabs.create({ url: 'https://keep.google.com/', active: false });
    await waitForTabLoad(tab.id);
  } else if (tab.status !== 'complete') {
    await waitForTabLoad(tab.id);
  }

  // Give Keep's SPA a moment to finish rendering after load
  await new Promise(r => setTimeout(r, 800));

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: createKeepNote,
      args: [title, content]
    });
    return results?.[0]?.result === true;
  } catch {
    return false;
  }
}

function waitForTabLoad(tabId) {
  return new Promise(resolve => {
    function listener(updatedId, info) {
      if (updatedId === tabId && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
}

// Injected into the keep.google.com tab — uses ARIA labels / placeholder text,
// not minified class names, for maximum stability across Keep updates.
async function createKeepNote(title, plainText) {
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  // 1. Find the "Take a note…" input trigger
  const triggerSelectors = [
    '[placeholder="Take a note…"]',
    '[aria-label="Take a note…"]',
    '[data-placeholder="Take a note…"]',
  ];
  let trigger = null;
  for (const sel of triggerSelectors) {
    trigger = document.querySelector(sel);
    if (trigger) break;
  }
  if (!trigger) return false;

  trigger.click();
  await sleep(500);

  // 2. Set the title
  const titleSelectors = [
    '[placeholder="Title"]',
    '[aria-label="Title"]',
    '[data-placeholder="Title"]',
  ];
  for (const sel of titleSelectors) {
    const el = document.querySelector(sel);
    if (el) {
      el.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, title);
      break;
    }
  }

  await sleep(150);

  // 3. Set the note body
  const bodySelectors = [
    '[aria-label="Take a note…"][contenteditable="true"]',
    '[placeholder="Take a note…"][contenteditable="true"]',
    '[aria-multiline="true"]:not([aria-label="Title"]):not([placeholder="Title"])',
  ];
  let contentSet = false;
  for (const sel of bodySelectors) {
    const el = document.querySelector(sel);
    if (el && el !== trigger) {
      el.focus();
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, plainText);
      contentSet = true;
      break;
    }
  }
  if (!contentSet && trigger.contentEditable === 'true') {
    trigger.focus();
    document.execCommand('insertText', false, plainText);
  }

  await sleep(300);

  // 4. Save by clicking the Close / Done button, or clicking outside
  const closeSelectors = [
    '[aria-label="Close"]',
    '[aria-label="Done"]',
    'button[aria-label="Close"]',
  ];
  for (const sel of closeSelectors) {
    const el = document.querySelector(sel);
    if (el) { el.click(); return true; }
  }
  // Fallback: click outside the note card
  document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  document.body.click();
  return true;
}
