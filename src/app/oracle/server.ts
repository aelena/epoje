// Oracle behind our own API (src/api): the server holds the key and the prompt.
import { OracleRequest } from '../types'

// Relative by default: Vite proxies /api in dev, the API serves the app in prod
const API_BASE_URL = import.meta.env.VITE_API_URL || ''

export async function askServer(request: OracleRequest): Promise<string[]> {
  const response = await fetch(`${API_BASE_URL}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      situation: request.situation,
      previous_wisdoms: request.previous,
      temperature: request.temperature,
      fragments: request.fragments.map(f => f.text),
    }),
  })

  const body = await response.json().catch(() => null)
  if (!response.ok || !Array.isArray(body?.wisdoms)) {
    // No JSON body in dev usually means the Vite proxy couldn't reach the API
    const fallback = import.meta.env.DEV
      ? `[dev] API not reachable (HTTP ${response.status}): is \`npm run api\` running on :8000?`
      : 'The oracle is silent. Try again.'
    throw new Error(body?.error || fallback)
  }
  return body.wisdoms
}
