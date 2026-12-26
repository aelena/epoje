import { describe, expect, it } from 'vitest'
import { Candidate, dot, pickFragments, sample } from './retrieve'

const candidates = (n: number, source: string): Candidate[] =>
  // Higher index = lower score, so "the best" are the first ones
  Array.from({ length: n }, (_, i) => ({ text: `${source} ${i}`, source, score: 1 - i / n }))

const indexOf = (text: string) => Number(text.split(' ').pop())

describe('pickFragments', () => {
  it('returns five library fragments when the reservoir is empty', () => {
    const picked = pickFragments(candidates(100, 'lib'), [], 0.4)
    expect(picked).toHaveLength(5)
    expect(new Set(picked.map(f => f.text)).size).toBe(5)
  })

  it('takes at most two from the reservoir and fills up from the library', () => {
    const picked = pickFragments(candidates(100, 'lib'), candidates(20, 'mine'), 0.4)
    expect(picked.filter(f => f.source === 'mine')).toHaveLength(2)
    expect(picked.filter(f => f.source === 'lib')).toHaveLength(3)
  })

  it('stays close when cool and may wander when hot', () => {
    for (let run = 0; run < 50; run++) {
      const cool = pickFragments(candidates(200, 'lib'), [], 0)
      const hot = pickFragments(candidates(200, 'lib'), [], 1)
      expect(Math.max(...cool.map(f => indexOf(f.text)))).toBeLessThan(6)
      expect(Math.max(...hot.map(f => indexOf(f.text)))).toBeLessThan(60)
    }
  })

  it('copes with nothing to pick from', () => {
    expect(pickFragments([], [], 0.5)).toEqual([])
    expect(pickFragments([], candidates(1, 'mine'), 0.5)).toHaveLength(1)
  })
})

describe('sample', () => {
  it('never returns more than there is', () => {
    expect(sample([1, 2], 5)).toHaveLength(2)
  })
})

describe('dot', () => {
  it('reads the second vector from an offset', () => {
    expect(dot([1, 2], [9, 9, 3, 4], 2)).toBe(11)
  })
})
