export interface MediaScope {
  resolve(filename: string): Promise<string | undefined>
  release(): void
}

type LoadMedia = (filename: string) => Promise<string | undefined>

/** Share a blob URL across faces until its last cached or pending render releases it. */
export function createMediaScopes(load: LoadMedia, revoke = (url: string) => URL.revokeObjectURL(url)) {
  const entries = new Map<string, { url: Promise<string | undefined>; owners: number }>()
  return function createScope(): MediaScope {
    const held = new Set<string>()
    let closed = false
    return {
      resolve(filename: string) {
        if (closed) return Promise.resolve(undefined)
        let entry = entries.get(filename)
        if (!entry) {
          entry = { url: load(filename), owners: 0 }
          entries.set(filename, entry)
        }
        if (!held.has(filename)) {
          held.add(filename)
          entry.owners++
        }
        return entry.url
      },
      release() {
        closed = true
        for (const filename of held) {
          const entry = entries.get(filename)!
          if (--entry.owners > 0) continue
          entries.delete(filename)
          void entry.url.then(
            (url) => {
              if (url) revoke(url)
            },
            () => {},
          )
        }
        held.clear()
      },
    }
  }
}
