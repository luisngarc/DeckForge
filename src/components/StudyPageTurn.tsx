import { useLayoutEffect, useRef } from 'react'

export interface PrintedLeaf {
  from: string
  deck: string
  ink: HTMLElement
  height: number
  back: boolean
  backward: boolean
}

export function printLeaf(slot: HTMLElement | null, from: string, backward = false): PrintedLeaf | null {
  if (
    !slot || document.hidden || document.documentElement.dataset.motion === 'reduce' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) return null
  const card = slot.querySelector<HTMLElement>('.df-study-card')
  const faces = card?.querySelector<HTMLElement>('.df-faces')
  if (!card || !faces) return null

  // Import into a detached document so media can't start while the print is made.
  const ink = document.implementation.createHTMLDocument('').importNode(faces, true)
  ink.className = 'turn-print'
  ink.removeAttribute('aria-live')
  ink.querySelectorAll('audio, video, iframe, button, details').forEach((el) => el.remove())
  ink.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  for (const side of ['question', 'answer']) {
    const source = faces.querySelector<HTMLElement>('.df-' + side)
    const copy = ink.querySelector<HTMLElement>('.df-' + side)
    if (!source || !copy) continue
    copy.classList.replace('df-' + side, 'turn-' + side)
    const style = getComputedStyle(source)
    copy.style.font = style.font
    copy.style.lineHeight = style.lineHeight
    copy.style.letterSpacing = style.letterSpacing
  }
  return {
    from, backward, ink, height: card.offsetHeight,
    back: card.getAttribute('data-face') === 'back',
    deck: card.querySelector('.df-card-meta span')?.textContent?.trim() ?? '',
  }
}

// Only inert printed text travels with the outgoing sheet. The incoming card is
// immediately available to study, including its links, media and keyboard actions.
export default function StudyPageTurn({ leaf, onDone }: { leaf: PrintedLeaf; onDone: () => void }) {
  const turn = useRef<HTMLDivElement>(null)
  const print = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = turn.current
    if (!el) return
    print.current?.replaceChildren(leaf.ink)
    const animations = el.getAnimations({ subtree: true })
    if (!animations.length) {
      onDone()
      return
    }
    let active = true
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (active) onDone()
    })
    return () => { active = false }
  }, [leaf, onDone])
  return (
    <div ref={turn} className="turn-window" data-direction={leaf.backward ? 'backward' : 'forward'} aria-hidden="true" inert>
      <div className="turn-leaf" style={{ height: leaf.height }} data-side={leaf.back ? 'verso' : 'recto'}>
        <span className="turn-running-head">{leaf.deck}</span>
        <div ref={print} className="turn-impression" />
        <span className="turn-tail" />
      </div>
    </div>
  )
}
