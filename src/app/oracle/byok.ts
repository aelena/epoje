// Bring-your-own-key oracle: the browser calls an OpenAI-compatible chat
// endpoint directly with a key the visitor supplies. Used by the static
// (GitHub Pages) build, where there is no server to hold a key.
//
// The key is kept in this browser's localStorage and sent only to the
// configured endpoint.
import { OracleRequest } from '../types'
import { buildMessages, parseWisdoms } from './prompt'

export interface KeySettings {
  apiKey: string
  baseUrl: string
  model: string
}

export const DEFAULT_SETTINGS: KeySettings = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
}

const STORAGE_KEY = 'epoche_key'

export function loadSettings(): KeySettings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Partial<KeySettings>
    return {
      apiKey: typeof saved.apiKey === 'string' ? saved.apiKey : '',
      baseUrl: typeof saved.baseUrl === 'string' && saved.baseUrl ? saved.baseUrl : DEFAULT_SETTINGS.baseUrl,
      model: typeof saved.model === 'string' && saved.model ? saved.model : DEFAULT_SETTINGS.model,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

/** Returns false when the browser refuses to store (private mode). */
export function saveSettings(settings: KeySettings): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    return true
  } catch {
    return false
  }
}

export function forgetSettings(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing was stored
  }
}

function explain(status: number, detail: string): string {
  if (status === 401 || status === 403) return 'The key was refused. Check it under “key”.'
  if (status === 404) return 'The endpoint does not know that model. Check it under “key”.'
  if (status === 429) return 'Your provider says: rate limit or quota reached.'
  return `The provider answered ${status}${detail ? `: ${detail}` : ''}`
}

export async function askWithKey(request: OracleRequest, settings: KeySettings): Promise<string[]> {
  if (!settings.apiKey) throw new Error('The oracle needs a key. Add one under “key”.')

  let response: Response
  try {
    response = await fetch(`${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model,
        temperature: request.temperature,
        messages: buildMessages(request.situation, request.previous, request.fragments),
      }),
    })
  } catch {
    // fetch hides the reason: offline, a wrong URL, or an endpoint without CORS
    throw new Error('Could not reach the endpoint. Check your connection and the address under “key”.')
  }

  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(explain(response.status, String(body?.error?.message ?? '').slice(0, 200)))
  }

  const wisdoms = parseWisdoms(String(body?.choices?.[0]?.message?.content ?? ''), request.previous)
  if (!wisdoms.length) throw new Error('The oracle only repeated itself. Try again.')
  return wisdoms
}
