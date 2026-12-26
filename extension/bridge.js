// Runs inside the epoche web app and keeps its reservoir and the extension's
// in step (see reconcile.js). The page announces its state; we merge, store,
// and tell the page what it is missing or should drop.

function post(add, remove) {
  window.postMessage({ type: 'epoche:reservoir-sync', add, remove }, window.location.origin);
}

window.addEventListener('message', async (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data;
  if (data?.type !== 'epoche:reservoir-state' || !Array.isArray(data.items)) return;

  try {
    const { reservoir = [], removed = [] } = await chrome.storage.local.get(['reservoir', 'removed']);
    const result = reconcile(
      { items: reservoir, removed },
      { items: data.items, removed: Array.isArray(data.removed) ? data.removed.filter((id) => typeof id === 'string') : [] },
    );
    if (result.changed) {
      await chrome.storage.local.set({ reservoir: result.items, removed: result.removed });
    }
    if (result.add.length || result.remove.length) post(result.add, result.remove);
  } catch {
    // The extension was reloaded or removed while this page stayed open
  }
});

// A capture made while the app is open arrives at once (the page skips what it has)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.reservoir) post(changes.reservoir.newValue ?? [], []);
});

// Ask a page that loaded before us to announce itself
window.postMessage({ type: 'epoche:extension-ready' }, window.location.origin);
