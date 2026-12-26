// Builds the oracle's library: short passages from public-domain books plus
// their embeddings, shipped as static files so the browser can search them
// with no server and no key.
//
//   npm run library     ->  public/library.json  (passages + sources)
//                           public/library.bin   (int8 embeddings, N x DIM)
//
// Texts come from Project Gutenberg and are cached in corpus/.cache/.
// The embedding model must match src/app/oracle/embed.ts.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { env, pipeline } from '@huggingface/transformers'

const MODEL = 'Xenova/all-MiniLM-L6-v2'
const CACHE = new URL('../corpus/.cache/', import.meta.url)
const OUT = new URL('../public/', import.meta.url)

// Use a copy of the model in corpus/.cache/models/ when there is one (handy
// when Node's fetch can't reach the hub); otherwise it is downloaded.
env.localModelPath = fileURLToPath(new URL('models/', CACHE))

const MIN_CHARS = 70
const MAX_CHARS = 280

// start/end: first line matching each regex bounds the usable text.
// dropIndented: indented paragraphs are footnotes (not verse) in that edition.
const BOOKS = [
  {
    id: 15877, author: 'Marcus Aurelius', work: 'Meditations', translator: 'George Long',
    start: /^II\.$/, end: /^INDEXES\.$/, dropIndented: true,
  },
  {
    id: 45109, author: 'Epictetus', work: 'Enchiridion', translator: 'T. W. Higginson',
    start: /^\s+THE ENCHIRIDION$/, end: /^\s+Footnotes$/, dropIndented: false,
  },
  {
    id: 216, author: 'Lao Tzu', work: 'Tao Te Ching', translator: 'James Legge',
    start: /^PART 1\.$/, end: /^\*\*\* END OF/, dropIndented: false,
  },
  {
    id: 2017, author: 'The Buddha', work: 'Dhammapada', translator: 'F. Max Müller',
    start: /^Chapter I\. /, end: /^\*\*\* END OF/, dropIndented: false,
  },
]

async function fetchText(id) {
  const file = new URL(`pg${id}.txt`, CACHE)
  if (existsSync(file)) return readFile(file, 'utf8')
  const res = await fetch(`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`)
  if (!res.ok) throw new Error(`Gutenberg ${id}: HTTP ${res.status}`)
  const text = await res.text()
  await mkdir(CACHE, { recursive: true })
  await writeFile(file, text)
  return text
}

function clean(paragraph) {
  return paragraph
    .replace(/\[[A-Z0-9]{1,3}\]/g, '')          // footnote markers [A], [12]
    .replace(/[[\]()_+]/g, '')                   // translators' brackets, italics, cruxes
    .replace(/^(Ch\. )?(\d+\. ){1,2}/, '')       // "Ch. 1. 1. ", "12. "
    .replace(/--/g, '—')
    .replace(/\s+/g, ' ')
    .replace(/ ([,;:.?!])/g, '$1')
    .trim()
}

function sentences(text) {
  return text.split(/(?<=[.?!]["”’']?)\s+(?=["“‘']?[A-Z])/)
}

// Greedily pack whole sentences into passages of MIN..MAX characters.
function passagesOf(paragraph) {
  const out = []
  let current = ''
  const flush = () => {
    if (current.length >= MIN_CHARS) out.push(current)
    current = ''
  }
  for (const sentence of sentences(paragraph)) {
    if (sentence.length > MAX_CHARS) { flush(); continue }  // unwieldy: skip it
    if (current && current.length + 1 + sentence.length > MAX_CHARS) flush()
    current = current ? `${current} ${sentence}` : sentence
  }
  flush()
  return out
}

function extract(book, raw) {
  const lines = raw.replace(/\r/g, '').split('\n')
  const from = lines.findIndex(l => book.start.test(l))
  const to = lines.findIndex((l, i) => i > from && book.end.test(l))
  if (from < 0 || to < 0) throw new Error(`${book.work}: start/end markers not found`)

  const paragraphs = lines.slice(from + 1, to).join('\n').split(/\n\s*\n/)
  const seen = new Set()
  const out = []
  for (const p of paragraphs) {
    if (book.dropIndented && /^ {3,}/.test(p)) continue
    const text = clean(p)
    // Headings, numerals, bibliography, footnote references
    if (!/[a-z]{3}/.test(text) || /\b(Vol\.|pp\.|ibid|cf\.)/i.test(text)) continue
    for (const passage of passagesOf(text)) {
      if (!/[.?!"”’]$/.test(passage) || seen.has(passage)) continue
      seen.add(passage)
      out.push(passage)
    }
  }
  return out
}

const passages = []
const sources = BOOKS.map(({ author, work, translator, id }) => ({
  author, work, translator, url: `https://www.gutenberg.org/ebooks/${id}`,
}))
for (const [index, book] of BOOKS.entries()) {
  const found = extract(book, await fetchText(book.id))
  console.log(`${book.author}, ${book.work}: ${found.length} passages`)
  for (const text of found) passages.push({ s: index, t: text })
}

console.log(`Embedding ${passages.length} passages with ${MODEL}...`)
const embed = await pipeline('feature-extraction', MODEL, { dtype: 'q8' })
let dim = 0
let vectors
const BATCH = 32
for (let i = 0; i < passages.length; i += BATCH) {
  const batch = passages.slice(i, i + BATCH).map(p => p.t)
  const output = await embed(batch, { pooling: 'mean', normalize: true })
  dim ||= output.dims[1]
  vectors ||= new Int8Array(passages.length * dim)
  // Unit vectors -> int8. Ranking by dot product survives the rounding.
  for (let k = 0; k < output.data.length; k++) {
    vectors[i * dim + k] = Math.max(-127, Math.min(127, Math.round(output.data[k] * 127)))
  }
}

await mkdir(OUT, { recursive: true })
await writeFile(new URL('library.json', OUT), JSON.stringify({ model: MODEL, dim, sources, passages }))
await writeFile(new URL('library.bin', OUT), vectors)
console.log(`Wrote public/library.json and public/library.bin (${passages.length} x ${dim})`)
