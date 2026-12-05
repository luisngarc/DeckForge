import { useEffect, useRef, useState } from 'react'

export function useRoomRain(active: boolean) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  function stop() {
    audio.current?.pause()
    setPlaying(false)
  }
  useEffect(() => {
    if (!active) {
      stop()
      setFailed(false)
    }
    const onVisibility = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [active])
  async function toggle() {
    const player = audio.current
    if (!active || !player) return
    if (!player.paused) {
      stop()
      return
    }
    setFailed(false)
    player.volume = 0.45
    try {
      await player.play()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setFailed(true)
    }
  }
  return { audio, playing, setPlaying, failed, toggle }
}
export type RoomRain = Pick<ReturnType<typeof useRoomRain>, 'playing' | 'failed' | 'toggle'>
