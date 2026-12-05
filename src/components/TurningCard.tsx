import { useLayoutEffect, useRef, useState, type MouseEventHandler, type PointerEvent, type ReactNode } from 'react'

import { playStudioCue } from '../engine/studioSound'

type Props = {
  revealed: boolean
  className: string
  children: (showBack: boolean) => ReactNode
  onClick?: MouseEventHandler<HTMLElement>
  fold?: { label: string; turn: () => void }
}

function rotation(angle: number) {
  return { transform: 'perspective(1400px) rotateY(' + angle + 'deg)' }
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce'
}

export default function TurningCard({ revealed, className, children, onClick, fold }: Props) {
  const surface = useRef<HTMLElement>(null)
  const [back, setBack] = useState(revealed)
  const visibleSide = useRef(revealed)
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null)
  const angle = useRef(0)
  const suppressClick = useRef(false)
  const settle = useRef<Animation | null>(null)

  function lift(event: PointerEvent<HTMLButtonElement>) {
    const start = drag.current
    const node = surface.current
    if (!start || start.id !== event.pointerId || !node) return
    const distance = start.x - event.clientX
    start.moved ||= Math.abs(distance) > 5 || Math.abs(start.y - event.clientY) > 5
    if (!start.moved || reducedMotion()) return
    angle.current = Math.min(60, Math.max(0, distance * 0.6)) * (back ? -1 : 1)
    node.style.transform = rotation(angle.current).transform
  }

  function release(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const start = drag.current
    if (!start || event.pointerId !== start.id) return
    drag.current = null
    const distance = start.x - event.clientX
    suppressClick.current = cancelled || start.moved
    if (!cancelled && distance >= 42 && distance > Math.abs(event.clientY - start.y)) {
      suppressClick.current = true
      fold?.turn()
      return
    }
    const node = surface.current
    if (!node) return
    node.style.transform = ''
    if (angle.current && !reducedMotion() && node.animate) {
      settle.current = node.animate([rotation(angle.current), rotation(0)], { duration: 170, easing: 'ease-out' })
    }
    angle.current = 0
  }

  useLayoutEffect(() => {
    const node = surface.current
    if (!node || visibleSide.current === revealed) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    function switchFace() {
      visibleSide.current = revealed
      setBack(revealed)
    }
    const startAngle = angle.current
    angle.current = 0
    drag.current = null
    settle.current?.cancel()
    node.style.transform = ''
    playStudioCue('paper')
    if (reducedMotion() || !node.animate) {
      switchFace()
      return
    }

    // One live face keeps audio, links and cloze answers out of the hidden side.
    const edge = revealed ? 90 : -90
    let animation = node.animate([rotation(startAngle), rotation(edge)], {
      duration: 180 * (1 - Math.abs(startAngle) / 90),
      easing: 'ease-in',
      fill: 'forwards',
    })
    animation.onfinish = () => {
      animation.cancel()
      switchFace()
      animation = node.animate([rotation(-edge), rotation(0)], { duration: 220, easing: 'ease-out' })
    }
    function finishWithoutMotion() {
      if (!motion.matches && document.documentElement.dataset.motion !== 'reduce') return
      animation.onfinish = null
      animation.cancel()
      switchFace()
    }
    motion.addEventListener('change', finishWithoutMotion)
    window.addEventListener('storage', finishWithoutMotion)
    return () => {
      motion.removeEventListener('change', finishWithoutMotion)
      window.removeEventListener('storage', finishWithoutMotion)
      animation.onfinish = null
      animation.cancel()
    }
  }, [revealed])

  return (
    <article ref={surface} className={className} data-face={back ? 'back' : 'front'} onClick={onClick}>
      {children(back)}
      {fold && (
        <button
          type="button"
          className="page-fold"
          aria-label={fold.label}
          title={fold.label}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || !surface.current) return
            settle.current?.cancel()
            suppressClick.current = false
            if (visibleSide.current !== revealed) return
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={lift}
          onPointerUp={(event) => release(event)}
          onPointerCancel={(event) => release(event, true)}
          onLostPointerCapture={(event) => release(event, true)}
          onClick={(event) => {
            event.stopPropagation()
            if (!event.detail || !suppressClick.current) fold.turn()
            suppressClick.current = false
          }}
        />
      )}
    </article>
  )
}
