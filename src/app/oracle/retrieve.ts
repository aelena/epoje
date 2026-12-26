// Choosing which fragments colour an answer. Pure functions: no network, no
// model, so they are easy to test.
//
// The oracle should be oblique, not a search engine: instead of the nearest
// passages we sample from a band of related ones, and the band widens with
// heat. Cool stays close to the situation, hot wanders.
import { Fragment, FRAGMENT_COUNT } from '../types'

export interface Candidate extends Fragment {
  score: number  // similarity to the situation; any number when picking at random
}

const MAX_FROM_RESERVOIR = 2
const NARROWEST_BAND = 6
const WIDEST_BAND = 60

type Random = () => number

/** Up to `count` items in random order. */
export function sample<T>(items: T[], count: number, random: Random = Math.random): T[] {
  const pool = [...items]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, count)
}

/** A random few of the `band` best-scoring candidates. */
function fromBand(candidates: Candidate[], band: number, count: number, random: Random): Candidate[] {
  const best = [...candidates].sort((a, b) => b.score - a.score).slice(0, band)
  return sample(best, count, random)
}

/**
 * A few of the user's own fragments (so the reservoir is always felt), the
 * rest from the library. `heat` runs 0..1.
 */
export function pickFragments(
  library: Candidate[],
  reservoir: Candidate[],
  heat: number,
  random: Random = Math.random,
): Fragment[] {
  const band = Math.round(NARROWEST_BAND + Math.max(0, Math.min(1, heat)) * (WIDEST_BAND - NARROWEST_BAND))
  const mine = fromBand(reservoir, Math.max(MAX_FROM_RESERVOIR, Math.ceil(band / 3)), MAX_FROM_RESERVOIR, random)
  const theirs = fromBand(library, band, FRAGMENT_COUNT - mine.length, random)
  return [...mine, ...theirs].map(({ text, source }) => ({ text, source }))
}

export function dot(a: ArrayLike<number>, b: ArrayLike<number>, offset = 0): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[offset + i]!
  return sum
}
