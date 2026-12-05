import initSqlite from '@sqlite.org/sqlite-wasm'
import { readAnkiPackage } from './apkgImporter'

self.onmessage = async (event: MessageEvent<ArrayBuffer>) => {
  try {
    const result = readAnkiPackage(new Uint8Array(event.data), await initSqlite(), (phase) =>
      self.postMessage({ phase }),
    )
    self.postMessage(
      { result },
      { transfer: [...new Set(result.media.map((asset) => asset.data.buffer as ArrayBuffer))] },
    )
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
