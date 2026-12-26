// Runs the embedding model off the main thread: loading it compiles a large
// WebAssembly module, which would otherwise freeze typing for seconds.
import { pipeline } from '@huggingface/transformers'
import { MODEL, type EmbedReply, type EmbedRequest } from './embed'

// Starts loading as soon as the worker exists
const extractor = pipeline('feature-extraction', MODEL, { dtype: 'q8' })

addEventListener('message', async (event: MessageEvent<EmbedRequest>) => {
  const { id, texts } = event.data
  let reply: EmbedReply
  try {
    const output = await (await extractor)(texts, { pooling: 'mean', normalize: true })
    const dim = output.dims[1]!
    const data = output.data as Float32Array
    reply = { id, vectors: texts.map((_, i) => data.slice(i * dim, (i + 1) * dim)) }
  } catch (error) {
    reply = { id, error: String(error) }
  }
  postMessage(reply)
})
