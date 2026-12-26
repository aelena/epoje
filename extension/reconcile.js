// Two-way merge between the extension's copy of the reservoir and a page's.
// Pure (no chrome APIs) so it can be tested; loaded before bridge.js.
//
// Both sides end up with the union of their fragments, minus anything either
// side has removed. `removed` is a list of fragment ids (tombstones): without
// it a fragment deleted on one side would come back from the other.

const MAX_REMOVED = 1000;

function reconcile(ext, page) {
  const removed = [...new Set([...ext.removed, ...page.removed])].slice(-MAX_REMOVED);
  const gone = new Set(removed);

  // The page's items go first so that, for the same text held under two ids,
  // both sides keep the page's id.
  const ids = new Set();
  const texts = new Set();
  const items = [];
  for (const item of [...page.items, ...ext.items]) {
    if (!item || typeof item.id !== 'string' || typeof item.text !== 'string' || !item.text.trim()) continue;
    if (gone.has(item.id) || ids.has(item.id) || texts.has(item.text)) continue;
    ids.add(item.id);
    texts.add(item.text);
    items.push(item);
  }

  const pageIds = new Set(page.items.map((i) => i?.id));
  return {
    items,    // what the extension should now hold
    removed,
    add: items.filter((i) => !pageIds.has(i.id)),                             // for the page to add
    remove: page.items.filter((i) => gone.has(i?.id)).map((i) => i.id),       // for the page to drop
    changed:
      removed.length !== ext.removed.length ||
      items.length !== ext.items.length ||
      items.some((item, k) => item.id !== ext.items[k].id),
  };
}
