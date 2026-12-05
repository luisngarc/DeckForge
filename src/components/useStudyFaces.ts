import { useEffect, useEffectEvent, useState } from 'react'
import type { StudyCard } from '../db/types'
import type { MediaScope } from '../engine/mediaUrls'
import { LruCache } from '../engine/studySession'
import { createCardMediaScopes, renderFaces, type Faces } from './studyCommon'

const cacheKey = (card: StudyCard) => card.id + '/' + card.note.content_hash

export function useStudyFaces(
  current: StudyCard | undefined,
  next: StudyCard | undefined,
  onError: (message: string) => void,
) {
  const [createScope] = useState(createCardMediaScopes)
  const [cache] = useState(
    () => new LruCache<{ faces: Faces; scope: MediaScope }>(30, (entry) => entry.scope.release()),
  )
  const [pending] = useState(() => new Map<string, MediaScope>())
  const [, refresh] = useState(0)
  const currentKey = current && cacheKey(current)
  const showFaces = useEffectEvent((key: string) => {
    if (key === currentKey) refresh((count) => count + 1)
  })
  const reportFailure = useEffectEvent((key: string, error: unknown) => {
    if (key === currentKey) onError(String(error))
  })

  useEffect(() => {
    return () => {
      for (const scope of pending.values()) scope.release()
      pending.clear()
      cache.clear()
    }
  }, [cache, pending])

  useEffect(() => {
    const nextKey = next && cacheKey(next)
    for (const [key, scope] of pending) {
      if (key === currentKey || key === nextKey) continue
      pending.delete(key)
      scope.release()
    }

    for (const card of [current, next]) {
      if (!card) continue
      const key = cacheKey(card)
      if (pending.has(key) || cache.get(key)) continue
      const scope = createScope()
      pending.set(key, scope)
      renderFaces(card.note, card.ordinal, scope.resolve).then(
        (faces) => {
          if (pending.get(key) !== scope) return
          pending.delete(key)
          cache.set(key, { faces, scope })
          showFaces(key)
        },
        (error) => {
          if (pending.get(key) !== scope) return
          pending.delete(key)
          scope.release()
          reportFailure(key, error)
        },
      )
    }
  }, [cache, createScope, current, currentKey, next, pending])

  return currentKey ? cache.get(currentKey)?.faces : undefined
}
