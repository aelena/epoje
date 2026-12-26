![smalllogo](epoxelogosm.png)

# epoche — Oblique Angles

*ἐποχή* (epokhé): the suspension of judgement; stepping back so a problem can be seen from another angle.

Describe what's blocking you in ≤280 characters; get back five short, cryptic
reframes in the spirit of Brian Eno's *Oblique Strategies*, drawn from Stoic,
Taoist, Zen and Socratic thought. The drop and the flame regenerate cooler or
hotter, the dots flip between the five, *copy* puts situation + phrase on the
clipboard. That is the whole tool: no accounts, no history, no feed.

**Try it:** <https://aelena.com/epoje/> (static build; bring your own model key).

## Where the phrases come from

Each call gives the model five **fragments** as inspiration (it is told to be
coloured by them, never to quote them):

- **The library**: ~1,700 short passages from four public-domain books
  (Marcus Aurelius, *Meditations*, tr. Long; Epictetus, *Enchiridion*, tr.
  Higginson; Lao Tzu, *Tao Te Ching*, tr. Legge; the *Dhammapada*, tr. Müller),
  shipped with the app as `public/library.json` plus precomputed embeddings in
  `public/library.bin` (~1 MB together).
- **Your reservoir**: quotes and fragments you collect, kept in this browser's
  localStorage (add, remove, export/import JSON). Up to two of the five come
  from it. With the Chrome extension (`extension/`) you can capture text from
  any page and draw a random fragment from its popup without visiting the
  site; the extension keeps its own copy and the two merge when the site is open.

Matching happens **in the browser**: a small embedding model
(`all-MiniLM-L6-v2`, ~23 MB, fetched once from the Hugging Face hub and cached)
runs in a Web Worker via transformers.js and embeds your situation; fragments
are then sampled from the passages closest in meaning. There is no vector
database and no key for one. The oracle should be oblique, not a search engine,
so it samples from a *band* of related passages that widens with heat: cool
stays near the situation, hot wanders. Until the model has loaded (first visit,
offline) fragments are simply picked at random, so nothing ever waits on it.

Rebuild the library (other books, another model) with `npm run library`; see
`tools/build-library.mjs`.

## Two builds, one codebase

| | Full (`npm run build`) | Static / BYOK (`npm run build:pages`) |
|---|---|---|
| Model key | Yours, on the server | The visitor's own, in their browser |
| Hosting | One Python process (+ reverse proxy) | GitHub Pages, any static host |
| Limits | Per-IP and global daily caps | None needed: visitors spend their own quota |
| Usage log | SQLite, optional | None |
| Library, reservoir, extension | Same | Same |

The only difference in code is `src/app/oracle/index.ts`, which picks
`server.ts` (calls `/api/generate`) or `byok.ts` (calls an OpenAI-compatible
endpoint directly) from the Vite mode.

## Stack

| Part | Tech |
|---|---|
| Frontend | React 19 + TypeScript 7, Vite 8, hand-written CSS (`src/app`) |
| Retrieval | transformers.js in a Web Worker, static int8 embeddings (`src/app/oracle`) |
| API (full build) | Python 3.12, Sanic 25 (`src/api`) |
| LLM | OpenAI, `gpt-4o-mini` by default (`OPENAI_MODEL`; BYOK: any OpenAI-compatible endpoint) |
| Storage | Browser localStorage (reservoir, theme, BYOK key); SQLite usage log on the server |
| Extension | Chrome MV3: capture, random-fragment popup, two-way sync (`extension/`) |

## Run locally

Static / BYOK, nothing but Node:

```bash
npm install
npm run dev:pages                   # http://localhost:3000, asks for a key under "key"
```

Full version (development mode, no limits):

```bash
cp .env.example src/api/.env        # set OPENAI_API_KEY
pip install -r src/api/requirements.txt
npm install
npm run api                         # API on :8000
npm run dev                         # app on http://localhost:3000 (proxies /api)
```

Checks: `npm run typecheck`, `npm test`, `python -m pytest src/api`.

## Deploy the static version to GitHub Pages

`.github/workflows/pages.yml` tests, builds with `--mode pages` and publishes
`dist-pages/` on every push to `main`. One-time setup: repository **Settings →
Pages → Source: GitHub Actions**. Asset URLs are relative, so it works under
`/<repo>/` without configuration.

What a visitor should know (the *key* screen says so): their key is stored in
their browser's localStorage and sent, with their situation, only to the
endpoint they chose. Any script running on the page could read it, which is why
the app loads no third-party scripts; a key with a spending limit is still the
sensible choice. Under *another provider or model* they can point it at any
OpenAI-compatible endpoint that allows browser calls.

## Deploy the full version

`EPOCHE_ENV=production` turns on per-IP limits (`RATE_LIMIT_PER_MINUTE`,
`RATE_LIMIT_PER_DAY`), a global daily cap (`GLOBAL_DAILY_LIMIT`) as a spending
guard, and makes the API serve the built frontend, so one process is the whole
site:

```bash
npm run build                       # -> dist/
EPOCHE_ENV=production python src/api/server.py   # listens on 127.0.0.1:8000
```

Put a reverse proxy with TLS in front (e.g. Caddy: `example.com { reverse_proxy 127.0.0.1:8000 }`)
and keep `PROXIES_COUNT=1` so limits apply to real client IPs. Limits are
in-memory (single process), which is fine for one small server. Also set a hard
monthly budget on the OpenAI account.

The server logs one row per generation to SQLite (situation, fragments,
phrases; no IPs or ids) to help tune the prompt. Tell your users, or set
`DATABASE_PATH=` (empty) to turn it off.

## Roadmap: Spanish (ES) as an alternate language

The project started in Spanish ("Ángulos Oblicuos")
and was switched to English; ES should come back as a choice, not a fork.
Plan, when picked up:

- **UI strings**: extract the literals in `src/app/components/*.tsx` (and
  `App.tsx` errors) into `src/app/i18n/{en,es}.ts` behind a tiny `t()` hook,
  no library needed for ~40 strings. Language picked from `navigator.language`,
  overridable with a toggle next to the theme one, saved in localStorage
  (same pattern as `useTheme.ts`). Set `<html lang>` accordingly.
- **Oracle language**: send `lang` with `/api/generate`; in `src/api/llm.py`
  (and its twin `src/app/oracle/prompt.ts`) either keep the English system prompt and add "Respond in Spanish", or keep a
  hand-written Spanish prompt (the original Spanish prompt from the first design). Test both: the
  aphoristic tone is the product, so a native prompt is probably worth it.
  Server-side fallbacks/errors in `server.py` need ES too.
- **Mixed situations**: if the user writes in Spanish with the UI in English,
  answering in the situation's language is likely the least surprising default.
- **Extension**: Chrome's `_locales/{en,es}/messages.json` for the menu item,
  notifications and popup.
- **Library**: the four books are English translations and the embedding
  model is English-only. ES needs Spanish public-domain translations and a
  multilingual model (e.g. `multilingual-e5-small`, ~5x the download).
- **Copy to watch**: "contemplate", "new beginning", "reservoir" (→ "reservorio"),
  "save" (→ "guardar"), the 280-char placeholder "What's blocking you?"
  (→ "¿Qué te bloquea?").

