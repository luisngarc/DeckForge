export const collectionByteLimit = 256 * 1024 * 1024

export function checkImportSize(bytes: number, es = false) {
  if (bytes > collectionByteLimit)
    throw Error(es ? 'El límite de importación es 256 MiB.' : 'The import size limit is 256 MiB.')
}

// fflate extracts stored entries using their compressed size. The byte counts
// must agree in such entries, and a name must identify just one accepted file.
export function zipEntryFilter(accept: (path: string) => boolean) {
  const names = new Set<string>()
  let count = 0
  let total = 0
  return (entry: { name: string; size: number; originalSize: number; compression: number }) => {
    if (++count > 100_000) throw Error('Too many files in the archive.')
    if (!accept(entry.name)) return false
    if (names.has(entry.name)) throw Error('Duplicate file in the archive.')
    if (entry.compression === 0 && entry.size !== entry.originalSize)
      throw Error('Invalid stored ZIP entry size.')
    names.add(entry.name)
    total += entry.originalSize
    checkImportSize(total)
    return true
  }
}
