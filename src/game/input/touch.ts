import type { InputAdapter } from './adapter'
import type { CanvasRenderer } from '../rendering/canvas'
import type { ShipEntity } from '../simulation/types'
import { SPEED_LEVEL_LABEL } from '../simulation/movement'
import { TOP_BAR_HEIGHT, WEAPON_LABELS } from '../ui/hud'

export function bindTouchControls(
  canvas: HTMLCanvasElement,
  input: InputAdapter,
  renderer: CanvasRenderer,
  setAutoPilot: (enabled: boolean) => void,
) {
  const bar = document.getElementById('helm')!
  const auto = document.getElementById('auto')!
  const speed = document.getElementById('speed-level')!
  const weapon = document.getElementById('weapon-slot')!
  const previous = document.getElementById('previous-weapon') as HTMLButtonElement
  const next = document.getElementById('next-weapon') as HTMLButtonElement
  let weaponCount = 0
  const held = new Map<number, number>()
  let edge = 0
  let pendingTurn: number | undefined
  let pinch: { distance: number; zoom: number } | undefined

  function updateRudder() {
    const direction = [...held.values()].reduce((sum, turn) => sum + turn, pendingTurn === undefined ? edge : 0)
    input.setTouchRudder(direction)
    document.getElementById('left')!.classList.toggle('turning', direction < 0)
    document.getElementById('right')!.classList.toggle('turning', direction > 0)
  }

  function releaseEdge() {
    window.clearTimeout(pendingTurn)
    pendingTurn = undefined
    edge = 0
    updateRudder()
  }

  function reset() {
    held.clear()
    releaseEdge()
    pinch = undefined
  }

  window.addEventListener('blur', reset)
  document.addEventListener('visibilitychange', reset)
  bar.addEventListener('contextmenu', event => event.preventDefault())
  for (const [id, direction] of [['left', -1], ['right', 1]] as const) {
    const button = document.getElementById(id)!
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      button.setPointerCapture(event.pointerId)
      setAutoPilot(false)
      held.set(event.pointerId, direction)
      updateRudder()
    })
    const release = (event: PointerEvent) => {
      if (held.delete(event.pointerId)) updateRudder()
    }
    button.addEventListener('pointerup', release)
    button.addEventListener('pointercancel', release)
    button.addEventListener('lostpointercapture', release)
  }
  auto.onclick = () => setAutoPilot(auto.getAttribute('aria-pressed') !== 'true')
  for (const [id, direction] of [['slower', 'down'], ['faster', 'up']] as const) {
    document.getElementById(id)!.onclick = () => {
      setAutoPilot(false)
      input.changeSpeed(direction)
    }
  }
  previous.onclick = () => input.cycleWeapon(-1, weaponCount)
  next.onclick = () => input.cycleWeapon(1, weaponCount)
  document.getElementById('in')!.onclick = () => renderer.setZoom(renderer.getZoom() + 0.1)
  document.getElementById('out')!.onclick = () => renderer.setZoom(renderer.getZoom() - 0.1)

  function distance(touches: TouchList) {
    const a = touches[0]!
    const b = touches[1]!
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  }

  canvas.addEventListener('touchstart', event => {
    if (bar.hidden) return
    if (event.targetTouches.length === 1) {
      const touch = event.targetTouches[0]!
      const rect = canvas.getBoundingClientRect()
      if (touch.clientY - rect.top < TOP_BAR_HEIGHT) return
      const x = (touch.clientX - rect.left) / rect.width
      if (x > 0.25 && x < 0.75) return
      event.preventDefault()
      edge = x <= 0.25 ? -1 : 1
      // Allow a second finger to start a pinch before taking over autopilot.
      pendingTurn = window.setTimeout(() => {
        pendingTurn = undefined
        setAutoPilot(false)
        updateRudder()
      }, 80)
      return
    }
    event.preventDefault()
    releaseEdge()
    pinch = { distance: Math.max(1, distance(event.targetTouches)), zoom: renderer.getZoom() }
  }, { passive: false })
  canvas.addEventListener('touchmove', event => {
    if (!pinch || event.targetTouches.length !== 2) return
    event.preventDefault()
    const zoom = pinch.zoom * distance(event.targetTouches) / pinch.distance
    renderer.setZoom(Math.round(zoom * 10) / 10)
  }, { passive: false })
  canvas.addEventListener('touchend', event => {
    if (pinch || edge) event.preventDefault()
    if (edge) {
      if (pendingTurn !== undefined) {
        setAutoPilot(false)
        input.tapRudder(edge)
      }
      releaseEdge()
    }
    if (!event.targetTouches.length) pinch = undefined
  }, { passive: false })
  canvas.addEventListener('touchcancel', () => {
    releaseEdge()
    pinch = undefined
  })

  return (player?: ShipEntity) => {
    const visible = !!player
    if (bar.hidden === visible) {
      bar.hidden = !visible
      if (!visible) reset()
    }
    if (!player) return
    const automatic = String(!!player.autoPilot)
    if (auto.getAttribute('aria-pressed') !== automatic) {
      auto.setAttribute('aria-pressed', automatic)
    }
    weaponCount = player.weapons.length
    const slot = input.getWeaponMode()
    const selected = player.weapons[slot]
    const label = selected ? `${slot + 1} ${WEAPON_LABELS[selected.type]}` : '未装備'
    if (weapon.textContent !== label) weapon.textContent = label
    if (previous.disabled !== (weaponCount === 0)) previous.disabled = next.disabled = !weaponCount
    const level = SPEED_LEVEL_LABEL[player.speedLevel]
    if (speed.textContent !== level) speed.textContent = level
  }
}
