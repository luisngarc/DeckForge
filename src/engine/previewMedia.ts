import type { Media } from '../db/types'
import { mediaFromFile } from './mediaFile'

const passiveType = /^(?:image\/(?:png|jpeg|webp|gif|avif)|audio\/(?:mpeg|ogg|wav|mp4|aac|flac))$/

export async function previewMediaUrl(asset: Media): Promise<string | undefined> {
  const inferred = mediaFromFile(asset.filename, asset.data).mime_type
  const type = inferred === 'application/octet-stream' ? asset.mime_type : inferred
  if (passiveType.test(type))
    return URL.createObjectURL(new Blob([new Uint8Array(asset.data)], { type }))
  if (type !== 'image/svg+xml') return

  // Keep the original SVG bytes in the vault, but expose a raster preview.
  // Opening the displayed image in its own tab should only open an image.
  const source = URL.createObjectURL(new Blob([new Uint8Array(asset.data)], { type }))
  try {
    const image = new Image()
    image.src = source
    await image.decode()
    if (!image.naturalWidth || !image.naturalHeight) return
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const preview = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (preview) return URL.createObjectURL(preview)
  } catch {
    // Invalid or unrenderable media falls back to the attachment label.
    return
  } finally {
    URL.revokeObjectURL(source)
  }
}
