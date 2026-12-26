// The oracle's prompt and output parsing, for the browser-only (BYOK) build.
// The server build keeps its own copy in src/api/llm.py: change both together.
import { Fragment, WISDOM_COUNT } from '../types'

const SYSTEM_PROMPT = `You are a minimalist philosophical oracle. Your purpose is to offer unexpected angles, intellectual provocations, and reframes based on classical philosophy, Stoicism, Taoism, Zen Buddhism, and Socratic thought.

STRICT RULES:
- Each perspective is ONE short phrase (maximum 15 words)
- Do NOT explain, contextualize, or give direct advice
- Be cryptic but profound, like a koan or Stoic aphorism
- Never use modern motivational clichés
- Draw inspiration from: Marcus Aurelius, Epictetus, Seneca, Lao Tzu, Heraclitus, Socrates, the Stoics, the Tao Te Ching
- The phrase must provoke reflection, not provide answers
- Vary your tone: sometimes imperative, sometimes interrogative, sometimes paradoxical
- NEVER repeat or paraphrase previous phrases

Given the user's problem or situation, generate oblique perspectives that invite seeing from another angle.`

const FRAGMENTS_ADDENDUM = `

INSPIRATION:
Let the following fragments subtly influence your response, finding unexpected connections between them and the user's situation. Do not quote them directly, but allow their spirit to inform your oblique perspectives.

`

const AVOID_LIST_SIZE = 30  // older phrases are still filtered in parseWisdoms
const EXTRA_CANDIDATES = 2  // ask for a few more so filtering repeats still leaves enough
const REQUESTED = WISDOM_COUNT + EXTRA_CANDIDATES
const FRAGMENT_MAX_CHARS = 300

export interface ChatMessage {
  role: 'system' | 'user'
  content: string
}

export function buildMessages(situation: string, previous: string[], fragments: Fragment[]): ChatMessage[] {
  let system = SYSTEM_PROMPT
  if (fragments.length) {
    system += FRAGMENTS_ADDENDUM + fragments
      .map(f => `- "${f.text.length > FRAGMENT_MAX_CHARS ? `${f.text.slice(0, FRAGMENT_MAX_CHARS)}...` : f.text}"`)
      .join('\n')
  }

  let user = `Situation: ${situation}`
  if (previous.length) {
    const avoid = previous.slice(-AVOID_LIST_SIZE).map(w => `- ${w}`).join('\n')
    user += `\n\nPrevious phrases (do NOT repeat or paraphrase):\n${avoid}`
  }
  user += `\n\nGenerate ${REQUESTED} different oblique perspectives, each on its own line. Number them 1-${REQUESTED}.`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

/** Lowercase letters and digits only, so near-identical phrases compare equal. */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean).join(' ')
}

/** Remove numbering like "1.", "1)", "1:" and wrapping quotes. */
export function stripLine(line: string): string {
  let text = line.trim().replace(/^\d{1,2}[.):]\s*/, '')
  for (const [open, close] of [['"', '"'], ['«', '»'], ['“', '”']] as const) {
    if (text.length > 1 && text.startsWith(open) && text.endsWith(close)) text = text.slice(1, -1)
  }
  return text.trim()
}

/**
 * The model's numbered lines as phrases, minus anything already seen this
 * session (it doesn't always obey) and duplicates within the batch.
 */
export function parseWisdoms(raw: string, previous: string[]): string[] {
  const seen = new Set(previous.map(normalize))
  const wisdoms: string[] = []
  for (const line of raw.split('\n')) {
    const phrase = stripLine(line)
    const key = normalize(phrase)
    if (key && !seen.has(key)) {
      seen.add(key)
      wisdoms.push(phrase)
    }
  }
  return wisdoms.slice(0, WISDOM_COUNT)
}
