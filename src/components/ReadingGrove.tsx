import { useEffect, useRef, useState } from 'react'
import { readTrees, watchGrove } from '../engine/readingGrove'

function noise(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

// Draw from the trunk outwards. New whorls emerge as the focus block advances.
function drawFir(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  seed: number,
  detail: boolean,
) {
  const rand = noise(seed)
  ctx.save()
  ctx.translate(x, y)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-height * 0.017, 0)
  ctx.quadraticCurveTo(-height * 0.003, -height * 0.58, height * 0.013, -height)
  ctx.lineTo(height * 0.012, 0)
  ctx.fill()
  const tiers = Math.max(4, Math.floor(height / (detail ? 6 : 8)))
  for (let k = 1; k <= tiers; k++) {
    const t = k / (tiers + 1)
    const base = -height + t * height * 0.85
    for (const sign of [-1, 1]) {
      const length = height * (0.025 + 0.21 * t) * (0.8 + rand() * 0.35)
      const dip = height * (0.035 + 0.075 * t)
      ctx.beginPath()
      ctx.moveTo(0, base - height * 0.026)
      ctx.quadraticCurveTo(sign * length * 0.53, base + dip, sign * length, base + dip * 0.62)
      for (let i = 9; i >= 0; i--) {
        const f = i / 10
        ctx.lineTo(sign * length * f, base + dip * (0.58 + f * 0.24) + rand() * height * 0.033)
        ctx.lineTo(sign * length * (f - 0.04), base + dip * 0.44)
      }
      ctx.fill()
      if (detail) {
        ctx.beginPath()
        ctx.moveTo(0, base)
        ctx.quadraticCurveTo(sign * length * 0.5, base + dip * 0.63, sign * length * 0.91, base + dip * 0.62)
        ctx.strokeStyle = '#b2a27b77'
        ctx.lineWidth = Math.max(0.45, height / 420)
        ctx.stroke()
      }
    }
  }
  ctx.restore()
}

function drawLandscape(canvas: HTMLCanvasElement, progress: number, trees: number[], resting: boolean) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = 640,
    h = 320
  const scale = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = w * scale
  canvas.height = h * scale
  ctx.scale(scale, scale)
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#131c22')
  sky.addColorStop(0.63, '#455052')
  sky.addColorStop(1, '#6d6c5a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  const stars = noise(72)
  for (let i = 0; i < 75; i++) {
    const x = stars() * w,
      y = stars() * 174
    ctx.fillStyle = i % 4 ? '#bcbba66b' : '#ded4a9ae'
    ctx.fillRect(x, y, 1.1, 1.1)
  }
  const moon = ctx.createRadialGradient(397, 79, 10, 406, 87, 62)
  moon.addColorStop(0, '#e1d7b8')
  moon.addColorStop(0.7, '#cec4a5')
  moon.addColorStop(0.73, '#cdc7ab33')
  moon.addColorStop(1, '#c7c7af00')
  ctx.fillStyle = moon
  ctx.fillRect(340, 20, 135, 135)
  for (let layer = 0; layer < 3; layer++) {
    const base = 193 + layer * 27,
      shift = layer * 1.2
    const ridge = (x: number) => base + 14 * Math.sin(x / 83 + shift) + 11 * Math.sin(x / 49 + shift)
    const rand = noise(200 + layer)
    ctx.fillStyle = ['#414a49', '#33403f', '#202f2d'][layer]
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x <= w; x += 2) ctx.lineTo(x, ridge(x))
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.fill()
    for (let x = -6; x < w + 6; x += 5 + rand() * 8)
      drawFir(ctx, x, ridge(x) + 3, 10 + rand() * (16 + layer * 7), Math.floor(rand() * 10000), false)
  }
  ctx.fillStyle = '#152321'
  ctx.beginPath()
  ctx.moveTo(0, 291)
  ctx.bezierCurveTo(180, 249, 462, 279, 640, 248)
  ctx.lineTo(w, h)
  ctx.lineTo(0, h)
  ctx.fill()
  trees.slice(-14).forEach((stamp, i) => {
    const rand = noise(stamp)
    const x = (i % 2 ? 413 : 38) + rand() * (i % 2 ? 189 : 190)
    ctx.fillStyle = '#81907c'
    drawFir(ctx, x, 281 + rand() * 11, 35 + rand() * 44, stamp, true)
  })
  if (!resting) {
    ctx.fillStyle = '#a4ae91'
    drawFir(ctx, 326, 282, 27 + 202 * progress, 9182, true)
  }
  const hatch = noise(171)
  for (let i = 0; i < 180; i++) {
    const x = hatch() * w,
      y = 292 + hatch() * 28
    ctx.strokeStyle = '#8c927524'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + 2 + hatch() * 5, y - 2)
    ctx.stroke()
  }
}

export default function ReadingGrove({
  es,
  progress,
  resting,
}: {
  es: boolean
  progress: number
  resting: boolean
}) {
  const [trees, setTrees] = useState(readTrees)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => watchGrove(() => setTrees(readTrees())), [])
  const step = Math.max(0, Math.min(100, Math.floor(progress * 100)))
  useEffect(() => {
    if (canvas.current) drawLandscape(canvas.current, step / 100, trees, resting)
  }, [step, trees, resting])
  const stage = resting
    ? es
      ? 'Bosque en reposo'
      : 'Forest at rest'
    : step === 100
      ? es
        ? 'Abeto adulto'
        : 'Mature fir'
      : step > 52
        ? es
          ? 'Abeto joven'
          : 'Young fir'
        : step > 10
          ? es
            ? 'Plantón'
            : 'Sapling'
          : es
            ? 'Brote de abeto'
            : 'Fir seedling'
  return (
    <figure className="reading-grove" aria-label={es ? 'Bosque de concentración' : 'Focus forest'}>
      <canvas ref={canvas} width="640" height="320" aria-hidden="true" />
      <figcaption>
        <span>
          {stage}
          {!resting && ' · ' + step + '%'}
        </span>
        <span>
          {trees.length}{' '}
          {es
            ? trees.length === 1
              ? 'árbol cultivado'
              : 'árboles cultivados'
            : trees.length === 1
              ? 'tree grown'
              : 'trees grown'}
        </span>
      </figcaption>
    </figure>
  )
}
