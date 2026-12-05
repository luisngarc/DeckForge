export type StudioCue = 'book' | 'paper' | 'stamp' | 'chime'
export const soundKey = 'deckforge-studio-sounds'
export const volumeKey = 'deckforge-studio-volume'

export function studioVolume() {
  const stored = localStorage.getItem(volumeKey)
  const value = stored === null ? 40 : Number(stored)
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 40
}

let audio: AudioContext | undefined
let grain: AudioBuffer | undefined

function renderCue(ctx: AudioContext, cue: StudioCue, level: number) {
  const now = ctx.currentTime
  const master = ctx.createGain()
  master.gain.value = level * 0.34
  master.connect(ctx.destination)
  let sources = 0
  function envelope(
    source: AudioScheduledSourceNode,
    signal: AudioNode,
    at: number,
    duration: number,
    peak: number,
    attack: number,
  ) {
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(peak, at + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    signal.connect(gain)
    gain.connect(master)
    sources++
    source.onended = () => {
      source.disconnect()
      if (source !== signal) signal.disconnect()
      gain.disconnect()
      if (--sources === 0) master.disconnect()
    }
    source.start(at)
    source.stop(at + duration + 0.01)
  }
  function tone(hz: number, end: number, offset: number, duration: number, peak: number) {
    const source = ctx.createOscillator()
    source.frequency.setValueAtTime(hz, now + offset)
    source.frequency.exponentialRampToValueAtTime(end, now + offset + duration)
    envelope(source, source, now + offset, duration, peak, 0.008)
  }
  function rustle(hz: number, end: number, offset: number, duration: number, peak: number) {
    if (!grain) {
      grain = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.5), ctx.sampleRate)
      const samples = grain.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    }
    const source = ctx.createBufferSource()
    source.buffer = grain
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 0.85
    filter.frequency.setValueAtTime(hz, now + offset)
    filter.frequency.exponentialRampToValueAtTime(end, now + offset + duration)
    source.connect(filter)
    envelope(source, filter, now + offset, duration, peak, 0.025)
  }
  switch (cue) {
    case 'book':
      rustle(950, 370, 0, 0.24, 0.63)
      tone(145, 75, 0.14, 0.12, 0.48)
      break
    case 'paper':
      rustle(1450, 3600, 0, 0.16, 0.63)
      rustle(3000, 1200, 0.08, 0.14, 0.31)
      break
    case 'stamp':
      tone(230, 85, 0, 0.09, 0.63)
      rustle(1500, 650, 0, 0.065, 0.31)
      break
    case 'chime':
      tone(660, 658, 0, 0.28, 0.26)
      tone(880, 879, 0.12, 0.34, 0.22)
      break
  }
}

// Call only for a user action or its successful completion. The studio stays silent on page load.
export function playStudioCue(cue: StudioCue) {
  try {
    if (document.hidden || localStorage.getItem(soundKey) !== 'on' || !studioVolume()) return
    const ctx = (audio ??= new AudioContext())
    const play = () => {
      if (!document.hidden && localStorage.getItem(soundKey) === 'on')
        renderCue(ctx, cue, studioVolume() / 100)
    }
    if (ctx.state === 'running') play()
    else
      void ctx
        .resume()
        .then(play)
        .catch(() => {})
  } catch {
    /* Audio availability never blocks study or saving. */
  }
}
