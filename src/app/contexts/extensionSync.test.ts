// The extension's scripts are plain browser scripts (no modules), so they are
// run here in a sandbox with a fake `chrome` and `window`.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

interface Item { id: string; text: string }
interface Side { items: Item[]; removed: string[] }
interface Result { items: Item[]; removed: string[]; add: Item[]; remove: string[]; changed: boolean }

const read = (name: string) => readFileSync(new URL(`../../../extension/${name}`, import.meta.url), 'utf8')

const reconcile = runInNewContext(`${read('reconcile.js')}; reconcile`) as (ext: Side, page: Side) => Result

const item = (id: string, text = `text of ${id}`): Item => ({ id, text })
const ids = (items: Item[]) => items.map(i => i.id)

describe('reconcile', () => {
  it('gives each side what the other has', () => {
    const result = reconcile({ items: [item('captured')], removed: [] }, { items: [item('typed')], removed: [] })
    expect(ids(result.items).sort()).toEqual(['captured', 'typed'])
    expect(ids(result.add)).toEqual(['captured'])
    expect(result.remove).toEqual([])
    expect(result.changed).toBe(true)
  })

  it('does not bring back what the page removed', () => {
    const result = reconcile({ items: [item('a'), item('b')], removed: [] }, { items: [item('b')], removed: ['a'] })
    expect(ids(result.items)).toEqual(['b'])
    expect(result.add).toEqual([])
    expect(result.removed).toEqual(['a'])
  })

  it('tells a page to drop what was removed elsewhere', () => {
    const result = reconcile({ items: [], removed: ['a'] }, { items: [item('a'), item('b')], removed: [] })
    expect(result.remove).toEqual(['a'])
    expect(ids(result.items)).toEqual(['b'])
  })

  it('treats the same text under two ids as one fragment, keeping the page id', () => {
    const result = reconcile({ items: [item('ext', 'same')], removed: [] }, { items: [item('page', 'same')], removed: [] })
    expect(ids(result.items)).toEqual(['page'])
    expect(result.add).toEqual([])
  })

  it('reports no change once both sides agree', () => {
    const both = [item('a'), item('b')]
    const result = reconcile({ items: both, removed: ['x'] }, { items: both, removed: ['x'] })
    expect(result).toMatchObject({ changed: false, add: [], remove: [] })
  })

  it('ignores malformed items', () => {
    const junk = [null, { id: 1, text: 'x' }, { id: 'e', text: '  ' }] as unknown as Item[]
    expect(reconcile({ items: junk, removed: [] }, { items: [item('a')], removed: [] }).items).toEqual([item('a')])
  })
})

describe('bridge', () => {
  // A page and an extension store wired through bridge.js
  function setup(stored: { reservoir?: Item[]; removed?: string[] }) {
    const store: Record<string, unknown> = { ...stored }
    const posted: { type: string; add?: Item[]; remove?: string[] }[] = []
    let onMessage: (event: unknown) => Promise<void> = async () => {}
    let onChanged: (changes: Record<string, { newValue: unknown }>, area: string) => void = () => {}
    const window = {
      location: { origin: 'https://example.test' },
      postMessage: (message: { type: string }) => posted.push(message),
      addEventListener: (_: string, listener: typeof onMessage) => { onMessage = listener },
    }
    const chrome = {
      storage: {
        local: {
          get: async (keys: string[]) => Object.fromEntries(keys.filter(k => k in store).map(k => [k, store[k]])),
          set: async (values: Record<string, unknown>) => {
            Object.assign(store, values)
            onChanged(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { newValue: v }])), 'local')
          },
        },
        onChanged: { addListener: (listener: typeof onChanged) => { onChanged = listener } },
      },
    }
    runInNewContext(`${read('reconcile.js')}\n${read('bridge.js')}`, { window, chrome })
    const announce = (items: Item[], removed: string[] = []) =>
      onMessage({ source: window, origin: window.location.origin, data: { type: 'epoche:reservoir-state', items, removed } })
    return { store, posted, announce, onMessage, window }
  }

  it('asks the page to announce itself', () => {
    expect(setup({}).posted).toEqual([{ type: 'epoche:extension-ready' }])
  })

  it('stores the page fragments and hands over captured ones', async () => {
    const { store, posted, announce } = setup({ reservoir: [item('captured')] })
    await announce([item('typed')])
    expect(ids(store.reservoir as Item[]).sort()).toEqual(['captured', 'typed'])
    const sync = posted.find(m => m.type === 'epoche:reservoir-sync' && m.add?.length === 1)
    expect(ids(sync!.add!)).toEqual(['captured'])
  })

  it('drops from the store what the page removed', async () => {
    const { store, announce } = setup({ reservoir: [item('a'), item('b')] })
    await announce([item('b')], ['a'])
    expect(ids(store.reservoir as Item[])).toEqual(['b'])
    expect(store.removed).toEqual(['a'])
  })

  it('ignores messages from other origins', async () => {
    const { store, onMessage, window } = setup({ reservoir: [] })
    await onMessage({ source: window, origin: 'https://evil.test', data: { type: 'epoche:reservoir-state', items: [item('x')] } })
    expect(store.reservoir).toEqual([])
  })
})
