import { useLayoutEffect, useRef, useState } from 'react'

// Navigation belongs to this page visit, never to the campaign save.
export function researchChoice<T>() {
  const choices = new Map<string, T>()
  return function useChoice(initial: T, key = '') {
    const [choice, setChoice] = useState(() => choices.get(key) ?? initial)
    useLayoutEffect(() => { choices.set(key, choice) }, [key, choice])
    return [choice, setChoice] as const
  }
}

const positions = new Map<string, [number, number]>()

export function focusResearchCard(card: HTMLElement) {
  card.focus({ preventScroll: true })
  const target = card.querySelector('[data-develop]') ?? card
  target.scrollIntoView({ block: 'center', inline: 'center' })
}

export function useResearchScroll(key: string, ancestor?: string) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const view = ancestor ? ref.current?.closest<HTMLElement>(ancestor) : ref.current
    if (!key || !view) return
    const position = positions.get(key)
    // The parent dialog can still be hidden during its children's layout effects.
    const frame = position && requestAnimationFrame(() => {
      // A prerequisite link explicitly targets a different card.
      if (!view.querySelector('[data-candidate]:focus-within')) view.scrollTo(...position)
    })
    const remember = () => positions.set(key, [view.scrollLeft, view.scrollTop])
    // A dialog can close before the next scroll event. Read it while still visible.
    const beforeToggle = (event: ToggleEvent) => {
      if (event.newState === 'closed') remember()
    }
    view.addEventListener('scroll', remember)
    if (ancestor) view.addEventListener('beforetoggle', beforeToggle)
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      view.removeEventListener('scroll', remember)
      if (ancestor) view.removeEventListener('beforetoggle', beforeToggle)
    }
  }, [key, ancestor])
  return ref
}
