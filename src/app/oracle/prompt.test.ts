import { describe, expect, it } from 'vitest'
import { buildMessages, normalize, parseWisdoms, stripLine } from './prompt'

describe('stripLine', () => {
  it('removes numbering and wrapping quotes', () => {
    expect(stripLine('1. The river does not push.')).toBe('The river does not push.')
    expect(stripLine('10) "Who is asking?"')).toBe('Who is asking?')
    expect(stripLine('3: “Empty the cup.”')).toBe('Empty the cup.')
  })

  it('leaves unnumbered phrases alone', () => {
    expect(stripLine('  Sit with the knot.  ')).toBe('Sit with the knot.')
  })
})

describe('normalize', () => {
  it('ignores case, punctuation and spacing', () => {
    expect(normalize('  The Obstacle,  is the way! ')).toBe('the obstacle is the way')
    expect(normalize('¿Qué te bloquea?')).toBe('qué te bloquea')
  })
})

describe('parseWisdoms', () => {
  it('drops phrases seen before and duplicates within the batch', () => {
    const raw = '1. Empty the cup.\n2. empty the cup\n3. Who is asking?\n\n4. Be water.'
    expect(parseWisdoms(raw, ['Who is asking'])).toEqual(['Empty the cup.', 'Be water.'])
  })

  it('returns at most five', () => {
    const raw = Array.from({ length: 7 }, (_, i) => `${i + 1}. Phrase number ${'x'.repeat(i + 1)}`).join('\n')
    expect(parseWisdoms(raw, [])).toHaveLength(5)
  })
})

describe('buildMessages', () => {
  it('adds fragments to the system prompt only when there are some', () => {
    const [plain] = buildMessages('stuck', [], [])
    const [coloured] = buildMessages('stuck', [], [{ text: 'Be like water.', source: 'Lao Tzu' }])
    expect(plain!.content).not.toContain('INSPIRATION')
    expect(coloured!.content).toContain('- "Be like water."')
  })

  it('lists previous phrases to avoid', () => {
    const [, user] = buildMessages('stuck', ['Empty the cup.'], [])
    expect(user!.content).toContain('Situation: stuck')
    expect(user!.content).toContain('- Empty the cup.')
  })
})
