// Draws a fragment at random from the reservoir held by the extension.
// No network, no key: the oracle itself lives on the site.
const fragmentEl = document.getElementById('fragment');
const sourceEl = document.getElementById('source');
const countEl = document.getElementById('count');
const anotherEl = document.getElementById('another');
const copyEl = document.getElementById('copy');

let reservoir = [];
let current = null;

function hostname(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function draw() {
  // Never the same fragment twice in a row when there is a choice
  const others = reservoir.length > 1 ? reservoir.filter((i) => i !== current) : reservoir;
  current = others[Math.floor(Math.random() * others.length)] ?? null;

  const empty = !current;
  document.body.classList.toggle('empty', empty);
  fragmentEl.textContent = empty ? 'Nothing collected yet.' : current.text;
  sourceEl.textContent = empty ? '' : current.source_title || hostname(current.source_url);
  anotherEl.hidden = reservoir.length < 2;
  copyEl.hidden = empty;
  copyEl.textContent = 'copy';
  countEl.textContent = empty
    ? 'select text on any page · right-click · add to reservoir'
    : `${reservoir.length} ${reservoir.length === 1 ? 'fragment' : 'fragments'} in your reservoir`;
}

async function load() {
  ({ reservoir = [] } = await chrome.storage.local.get('reservoir'));
  draw();
}

anotherEl.addEventListener('click', draw);

copyEl.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(current.text);
    copyEl.textContent = 'copied ✓';
  } catch {
    copyEl.textContent = 'clipboard blocked';
  }
});

document.getElementById('open').addEventListener('click', () => {
  chrome.runtime.sendMessage({ action: 'openApp' });
  window.close();
});

load();
