// Where the oracle's inspiration comes from: a built-in library of
// public-domain passages (public/library.*, see tools/build-library.mjs)
// and the user's reservoir. Everything here runs in the browser.
//
// Fragments are matched to the situation by meaning when the embedding model
// is ready, and picked at random when it is not (first visit on a slow
// connection, offline, old browser). The oracle never waits long for it.
import { Fragment, ReservoirItem, YOUR_RESERVOIR } from '../types'
import { embed, MODEL, warmEmbedder } from './embed'
import { Candidate, dot, pickFragments } from './retrieve'

interface Library {
  passages: Fragment[]
  vectors: Int8Array  // passages.length x dim, unit vectors scaled to int8
  dim: number
}

interface LibraryFile {
  model: string
  dim: number
  sources: { author: string }[]
  passages: { s: number; t: string }[]
}

const EMBED_PATIENCE_MS = 4000
const RESERVOIR_BATCH = 8

let library: Promise<Library | null> | null = null
const reservoirVectors = new Map<string, Float32Array>()  // by item text

function loadLibrary(): Promise<Library | null> {
  library ??= (async () => {
    try {
      const base = import.meta.env.BASE_URL
      const [meta, bin] = await Promise.all([
        fetch(`${base}library.json`).then(r => r.json() as Promise<LibraryFile>),
        fetch(`${base}library.bin`).then(r => r.arrayBuffer()),
      ])
      if (meta.model !== MODEL) throw new Error('library was built with another model: run `npm run library`')
      return {
        passages: meta.passages.map(p => ({ text: p.t, source: meta.sources[p.s]?.author ?? 'the library' })),
        vectors: new Int8Array(bin),
        dim: meta.dim,
      }
    } catch (error) {
      console.warn('epoche: library unavailable, using the reservoir only', error)
      return null
    }
  })()
  return library
}

/** Begin fetching the library and the model. Call on the first sign of intent. */
export function warmUp(): void {
  void loadLibrary()
  warmEmbedder()
}

async function embedReservoir(items: ReservoirItem[]): Promise<void> {
  const missing = items.filter(i => !reservoirVectors.has(i.text))
  if (!missing.length) return
  for (let i = 0; i < missing.length; i += RESERVOIR_BATCH) {
    const batch = missing.slice(i, i + RESERVOIR_BATCH).map(item => item.text)
    const vectors = await embed(batch)
    batch.forEach((text, k) => reservoirVectors.set(text, vectors[k]!))
  }
}

function withPatience<T>(work: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    work.catch(() => null),
    new Promise<null>(resolve => setTimeout(() => resolve(null), ms)),
  ])
}

/** The fragments for one call to the oracle. Never throws. `heat` runs 0..1. */
export async function chooseFragments(
  situation: string,
  reservoir: ReservoirItem[],
  heat: number,
): Promise<Fragment[]> {
  // If the model is slow the work carries on, so a later call finds it ready
  const [lib, vector] = await Promise.all([
    loadLibrary(),
    withPatience(embed([situation]).then(vectors => vectors[0]!), EMBED_PATIENCE_MS),
    withPatience(embedReservoir(reservoir), EMBED_PATIENCE_MS),
  ])

  const mine: Candidate[] = reservoir.map(item => {
    const itemVector = reservoirVectors.get(item.text)
    return {
      text: item.text,
      source: YOUR_RESERVOIR,
      score: vector && itemVector ? dot(vector, itemVector) : Math.random(),
    }
  })
  const theirs: Candidate[] = (lib?.passages ?? []).map((passage, i) => ({
    ...passage,
    score: vector && lib ? dot(vector, lib.vectors, i * lib.dim) : Math.random(),
  }))

  return pickFragments(theirs, mine, heat)
}
