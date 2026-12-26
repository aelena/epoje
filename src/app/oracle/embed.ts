// Sentence embeddings computed in the browser (transformers.js, ONNX on
// WebAssembly, in a Web Worker). The model (~23 MB) is downloaded once from
// the Hugging Face hub and cached by the browser; nothing the user writes
// leaves the page.
//
// MODEL must match tools/build-library.mjs, or the library's vectors and
// the situation's vector live in different spaces.
export const MODEL = 'Xenova/all-MiniLM-L6-v2'

export interface EmbedRequest {
  id: number
  texts: string[]
}

export type EmbedReply =
  | { id: number; vectors: Float32Array[] }
  | { id: number; error: string }

interface Pending {
  resolve: (vectors: Float32Array[]) => void
  reject: (error: Error) => void
}

let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, Pending>()

function getWorker(): Worker {
  if (worker) return worker
  const created = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' })

  // Give up on this worker; a later call starts a fresh one (and retries the download)
  const fail = (reason: string) => {
    for (const { reject } of pending.values()) reject(new Error(reason))
    pending.clear()
    created.terminate()
    if (worker === created) worker = null
  }

  created.onmessage = (event: MessageEvent<EmbedReply>) => {
    const reply = event.data
    if ('error' in reply) return fail(reply.error)
    pending.get(reply.id)?.resolve(reply.vectors)
    pending.delete(reply.id)
  }
  created.onerror = event => fail(event.message || 'embedding worker failed')

  worker = created
  return created
}

/** Start loading the model without waiting for it. */
export function warmEmbedder(): void {
  try {
    getWorker()
  } catch {
    // No worker support: the oracle falls back to random fragments
  }
}

/** One unit vector per text. Rejects if the model cannot be loaded. */
export function embed(texts: string[]): Promise<Float32Array[]> {
  return new Promise((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject })
    try {
      getWorker().postMessage({ id, texts } satisfies EmbedRequest)
    } catch (error) {
      pending.delete(id)
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
}
