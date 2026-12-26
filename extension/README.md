# Oblique Angles — Chrome Extension

Collect text from any page into your epoche reservoir, and draw a fragment
from it at random, without opening the site.

- **Capture**: select text → right-click → **Add to reservoir**.
- **Popup**: click the toolbar icon for a random fragment from your
  collection; *another* draws again, *copy* puts it on the clipboard. No
  network and no model key are involved: it is your own collection, shuffled.
- **Sync with the site**: the extension keeps the reservoir in its own storage
  (`chrome.storage.local`). When you open epoche, the page and the extension
  merge: each gets what the other has, and a fragment removed on the site is
  removed here too. The site still works alone, without the extension.

## Install (unpacked)

1. Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**
   and select this folder. After pulling changes, press the reload arrow there.
2. It syncs with epoche on localhost and on <https://aelena.com/epoje/>. For
   another deployment, add its URL to `content_scripts.matches` in
   `manifest.json`; `APP_URL` in `background.js` is the page the popup's
   **open epoche** opens.

## How the sync works

| File | Role |
|---|---|
| `background.js` | Context menu; appends captures to `reservoir` in storage |
| `popup.js` | Random fragment from `reservoir` |
| `bridge.js` | Content script on the epoche site: relays between page and storage |
| `reconcile.js` | The merge itself, a pure function (tested in `src/app/contexts/extensionSync.test.ts`) |

The page posts `epoche:reservoir-state` (its fragments and the ids it has
removed); the bridge merges that with storage and answers
`epoche:reservoir-sync` (fragments to add, ids to drop). Removed ids are kept
(up to 1,000) so a deleted fragment is not resurrected by the other side.
Fragments with the same text count as one.

## Publishing to the Chrome Web Store

Anyone can then install it with one click. What it takes:

1. A developer account at <https://chrome.google.com/webstore/devconsole>
   (one-time US$5 fee).
2. Zip the contents of this folder (not the folder itself; leave out this
   README) and upload it.
3. Listing: name, short description, at least one 1280×800 screenshot, the
   128 px icon (in `icons/`).
4. Privacy tab. Single purpose: "collect text fragments chosen by the user and
   show one at random". Permission reasons: `contextMenus` for the right-click
   item, `storage` to keep the collection on the device, `notifications` to
   confirm a capture, the content script on the epoche site to sync with it.
   Data use: the selected text and the page's address and title are stored
   locally and are not collected or sent anywhere.
5. Submit for review (usually a few days). New versions: raise `version` in
   `manifest.json`, zip, upload.
