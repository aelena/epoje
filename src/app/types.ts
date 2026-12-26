// A passage offered to the model as inspiration, and where it came from
export interface Fragment {
  text: string
  source: string  // an author from the library, or YOUR_RESERVOIR
}

export const YOUR_RESERVOIR = 'your reservoir'

// One call to the oracle: up to 5 alternatives, one of them chosen
export interface OracleRound {
  wisdoms: string[]
  selectedIndex: number
  sources: string[]  // distinct sources of the fragments behind this round
}

export interface OracleRequest {
  situation: string
  previous: string[]  // phrases already shown this session
  temperature: number
  fragments: Fragment[]
}

export interface ReservoirItem {
  id: string  // UUID, generated client-side (web app or extension)
  text: string
  source_url?: string
  source_title?: string
  created_at: string
}

// i18n (future): UI strings are inline English for now; ES planned, see README "Roadmap: Spanish"
export const DEFAULT_TEMP = 0.7
export const MIN_TEMP = 0.3
export const MAX_TEMP = 1.3
export const MAX_CHARS = 280
export const WISDOM_COUNT = 5
export const FRAGMENT_COUNT = 5
