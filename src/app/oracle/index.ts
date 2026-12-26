// One app, two ways to reach a model, chosen at build time:
//   default        -> our API holds the key              (npm run dev / build)
//   --mode pages   -> the visitor brings their own key   (npm run dev:pages / build:pages)
import { OracleRequest } from '../types'
import { askWithKey, loadSettings } from './byok'
import { askServer } from './server'

export const BYOK = import.meta.env.MODE === 'pages'

/** Up to five new phrases for the situation. Throws an Error fit to show the user. */
export function ask(request: OracleRequest): Promise<string[]> {
  return BYOK ? askWithKey(request, loadSettings()) : askServer(request)
}
