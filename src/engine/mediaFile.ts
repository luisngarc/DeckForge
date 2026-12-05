import type { Media } from '../db/types'

export function validatePath(path: string) {
  if (
    !path ||
    path.split('/').some((part) => !part || part === '.' || part === '..' || /[\\:\u0000-\u001f]/.test(part))
  ) {
    throw new Error('Invalid vault path: ' + path)
  }
  return path
}

const mimeTypes: Record<string, string> = {
  pdf: 'application/pdf',
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  opus: 'audio/ogg',
}
export function mediaFromFile(filename: string, data: Uint8Array): Media {
  if (filename.includes('/')) throw new Error('Invalid attachment filename.')
  validatePath(filename)
  return {
    filename,
    mime_type: mimeTypes[filename.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream',
    data,
  }
}
