import { Decompress } from 'fzstd'
import { collectionByteLimit } from './importBudget'

// The decoder accepts concatenated frames. Check each frame before passing it
// to the decoder so its history buffer is bounded even on later frames.
export function expandFrames(data: Uint8Array, budget: number): Uint8Array {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const chunks: Uint8Array[] = []
  let offset = 0
  let total = 0
  const invalid = () => new Error('Invalid Zstandard frame.')
  function take(length: number) {
    const start = offset
    offset += length
    if (offset > data.length) throw invalid()
    return start
  }
  if (!data.length) throw invalid()
  while (offset < data.length) {
    const start = offset
    const magic = view.getUint32(take(4), true)
    if (magic >= 0x184d2a50 && magic <= 0x184d2a5f) {
      take(view.getUint32(take(4), true))
      continue
    }
    if (magic !== 0xfd2fb528) throw invalid()
    const flags = data[take(1)]
    if (flags & 8) throw invalid()
    const singleSegment = Boolean(flags & 32)
    let windowSize = 0
    if (!singleSegment) {
      const descriptor = data[take(1)]
      const base = 2 ** (10 + (descriptor >> 3))
      windowSize = base + (base / 8) * (descriptor & 7)
    }
    take([0, 1, 2, 4][flags & 3])
    const sizeBytes = [singleSegment ? 1 : 0, 2, 4, 8][flags >> 6]
    const sizeOffset = take(sizeBytes)
    let contentSize = sizeBytes === 2 ? 256 : 0
    for (let i = 0; i < sizeBytes; ++i) contentSize += data[sizeOffset + i] * 2 ** (8 * i)
    if (singleSegment) windowSize = contentSize
    if (windowSize > collectionByteLimit || contentSize > budget - total)
      throw Error('The Zstandard frame exceeds the import limit.')

    let last = false
    while (!last) {
      const pos = take(3)
      const header = data[pos] | (data[pos + 1] << 8) | (data[pos + 2] << 16)
      const type = (header >> 1) & 3
      const length = header >> 3
      if (type === 3 || length > Math.min(windowSize, 128 * 1024)) throw invalid()
      take(type === 1 ? 1 : length)
      last = Boolean(header & 1)
    }
    if (flags & 4) take(4)
    const previous = total
    new Decompress((chunk) => {
      total += chunk.byteLength
      if (total > budget) throw Error('The package exceeds 256 MiB after decompression.')
      if (chunk.length) chunks.push(chunk.slice())
    }).push(data.subarray(start, offset), true)
    if (sizeBytes && total - previous !== contentSize) throw invalid()
  }
  const output = new Uint8Array(total)
  let written = 0
  for (const chunk of chunks) {
    output.set(chunk, written)
    written += chunk.length
  }
  return output
}
