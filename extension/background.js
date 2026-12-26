// The reservoir lives here, in chrome.storage.local, so capturing and the
// popup work without the site open. Nothing is sent to any server; the site
// syncs with this copy when you visit it (see bridge.js).
const APP_URL = 'https://aelena.com/epoje/';
const MAX_TEXT = 2000;

chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({
    id: 'add-to-reservoir',
    title: 'Add to reservoir',
    contexts: ['selection'],
  });

  // Up to 2.x, captures waited in `pending` for a tab to collect them
  const { pending = [], reservoir = [] } = await chrome.storage.local.get(['pending', 'reservoir']);
  if (pending.length) {
    const held = new Set(reservoir.map((i) => i.text));
    await chrome.storage.local.set({ reservoir: [...pending.filter((i) => !held.has(i.text)), ...reservoir] });
  }
  await chrome.storage.local.remove(['pending', 'last_added']);
});

function notify(title, message) {
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon128.png',
    title,
    message,
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'add-to-reservoir') return;

  const text = (info.selectionText || '').trim().slice(0, MAX_TEXT);
  if (!text) return;

  const { reservoir = [] } = await chrome.storage.local.get('reservoir');
  if (reservoir.some((i) => i.text === text)) {
    notify('Already in your reservoir', text.length > 60 ? `${text.substring(0, 60)}...` : text);
    return;
  }

  const url = info.pageUrl || tab?.url;
  reservoir.unshift({
    id: crypto.randomUUID(),
    text,
    source_url: /^https?:\/\//i.test(url || '') ? url : undefined,
    source_title: tab?.title || undefined,
    created_at: new Date().toISOString(),
  });
  await chrome.storage.local.set({ reservoir });

  notify('Added to reservoir', text.length > 60 ? `${text.substring(0, 60)}...` : text);
});

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.action === 'openApp') {
    chrome.tabs.create({ url: APP_URL });
    sendResponse({ ok: true });
  }
});
