import { flushSync } from 'react-dom'
import './dock-transition.css'

const destinations = {
  port: ['母港', 'HOME PORT'], design: ['艦船設計', 'SHIP DESIGN'],
  fleet: ['艦隊編成', 'FLEET'], tech: ['技術開発', 'RESEARCH'], sea: ['作戦海図', 'OPERATION CHART'],
  briefing: ['作戦説明', 'BRIEFING'], combat: ['出撃', 'SORTIE'], results: ['戦果', 'RESULTS'],
  title: ['タイトル', 'TITLE'],
} as const

export type Destination = keyof typeof destinations

export function dockLabel(destination: Destination): string {
  return destinations[destination][0]
}

export async function enterDock(destination: Destination, changeScreen: () => void,
  playDoor: (action: 'close' | 'open') => void, short: boolean): Promise<void> {
  const [label, english] = destinations[destination]
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    changeScreen()
    return
  }

  const gate = document.createElement('dialog')
  gate.className = 'dock-transition'
  if (short) gate.classList.add('is-short')
  gate.setAttribute('aria-label', label + 'へ移動中')
  gate.innerHTML = `
    <div class="dock-door"></div><div class="dock-door"></div>
    <div class="dock-seal" aria-hidden="true">
      <svg viewBox="-60 -60 120 120" fill="none" stroke="currentColor">
        <circle r="56" stroke-width="2" stroke-dasharray="1 4.864"/>
        <circle r="50"/><circle r="46" opacity=".45"/>
        <g stroke-width="5">
          <circle cy="-26" r="7"/><path d="M0 -19V34M-19 -11H19M-31 5Q-26 25 0 32Q26 25 31 5"/>
        </g>
        <path fill="currentColor" d="M-35 18L-33 0L-20 11ZM35 18L33 0L20 11Z"/>
      </svg>
      <strong>${label}</strong>
      <span>${english}</span>
    </div>`

  let skipped = false
  function skip() {
    skipped = true
    for (const animation of gate.getAnimations({ subtree: true })) animation.finish()
  }
  // Both doors move together. Listen to just one, including when a skip finishes the animation.
  const door = gate.querySelector<HTMLElement>('.dock-door')!
  door.onanimationend = event => {
    if (!skipped && event.animationName === 'dock-slide') playDoor('close')
  }
  gate.onclick = skip
  gate.oncancel = event => { event.preventDefault(); skip() }
  gate.onkeydown = event => {
    event.stopPropagation()
    if (event.code === 'Enter' || event.code === 'Space') {
      event.preventDefault()
      if (!event.repeat) skip()
    }
  }
  const waitForMotion = () => Promise.allSettled(
    gate.getAnimations({ subtree: true }).map(animation => animation.finished),
  )
  document.body.append(gate)
  try {
    gate.showModal()
    await waitForMotion()
    // Restore focus before mounting a new modal, then put the doors back
    // above it in the same frame so the opening animation stays visible.
    gate.close()
    flushSync(changeScreen)
    if (!skipped) {
      gate.classList.add('is-opening')
      gate.showModal()
      playDoor('open')
      await waitForMotion()
    }
  } finally {
    gate.close()
    gate.remove()
  }
}
