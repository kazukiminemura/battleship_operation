import { afterEach, describe, expect, it, vi } from 'vitest'
import { InputAdapter } from '../../src/game/input/adapter'
import type { CanvasRenderer } from '../../src/game/rendering/canvas'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { systemRatings } from '../../src/game/data/system-ratings'
import { combatStep } from '../../src/game/simulation/combat'
import { createRngStreams } from '../../src/game/simulation/random'
import type { ShipEntity } from '../../src/game/simulation/types'

afterEach(() => { vi.unstubAllGlobals() })

function setup() {
  const windowEvents = new EventTarget()
  vi.stubGlobal('window', windowEvents)
  const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 10, top: 20 }) })
  let cameraOffset = 0
  const input = new InputAdapter(canvas as unknown as HTMLCanvasElement, {
    s2w: (x: number, y: number) => [x + cameraOffset, y],
  } as CanvasRenderer, {
    canFireAt: (x, y) => x > 0 && y > 0,
    touchTurnAt: (x, y) => y > 0 ? undefined : x < 0 ? 'left' : 'right',
  })
  input.selectWeaponMode(0)
  const pointer = (type: string, clientX = 110, clientY = 220, extra = {}) => {
    const event = Object.assign(new Event(type), { clientX, clientY, button: 0, isPrimary: true, detail: 1, ...extra })
    ;(type === 'pointerup' || type === 'pointercancel' ? windowEvents : canvas).dispatchEvent(event)
  }
  return { input, pointer, windowEvents, moveCamera: () => { cameraOffset = 1000 } }
}

describe('maneuvering while firing', () => {
  it('clears queued and held shots when the selected slot is pressed again', () => {
    const { input, pointer } = setup()
    pointer('pointerdown')
    input.selectWeaponMode(0)
    expect(input.getWeaponMode()).toBe(-1)
    expect(input.getAimPoint()).toBeNull()
    expect(input.pollCommands(1)).toEqual([])
    pointer('pointerdown')
    expect(input.pollCommands(2)).toEqual([])
    input.selectWeaponMode(1)
    expect(input.pollCommands(3)).toMatchObject([{ type: 'aim.slot', value: 1 }])
  })

  it.each([true, false])('keeps both fingers independent with helm first = %s', helmFirst => {
    const { input, pointer } = setup()
    const helm = { pointerType: 'touch', pointerId: 7, isPrimary: helmFirst }
    const aim = { pointerType: 'touch', pointerId: 8, isPrimary: !helmFirst }
    const steer = () => pointer('pointerdown', 5, 15, helm)
    const fire = () => pointer('pointerdown', 110, 220, aim)
    if (helmFirst) { steer(); fire() } else { fire(); steer() }
    for (const tick of [1, 2]) {
      expect(input.pollCommands(tick)).toMatchObject([
        { type: 'rotate', value: -0.04 },
        { type: 'fire.slot', target: { x: 100, y: 200 } },
      ])
    }
    pointer('pointermove', 210, 320, aim)
    pointer('pointermove', 4, 12, helm)
    expect(input.getAimPoint()).toEqual({ x: 200, y: 300, z: 0 })
    pointer('pointerup', 5, 15, helm)
    pointer('pointerleave', 5, 15, helm)
    expect(input.pollCommands(3)).toMatchObject([{ type: 'fire.slot', target: { x: 200, y: 300 } }])
    pointer('pointerup', 210, 320, aim)
    expect(input.pollCommands(4)).toEqual([])
  })

  it('keeps short steering taps and stops cancelled or drifting helm touches without firing', () => {
    const { input, pointer } = setup()
    const helm = { pointerType: 'touch', pointerId: 4 }
    pointer('pointerdown', 110, 15, helm)
    pointer('pointerup', 110, 15, helm)
    expect(input.pollCommands(1)).toMatchObject([{ type: 'rotate', value: 0.04 }])
    pointer('pointerdown', 110, 15, helm)
    pointer('pointercancel', 110, 15, helm)
    expect(input.pollCommands(2)).toEqual([])
    pointer('pointerdown', 110, 15, helm)
    pointer('pointermove', 110, 220, helm)
    expect(input.pollCommands(3)).toEqual([])
    expect(input.getAimPoint()).toBeNull()
  })

  it('retains helm after a cancelled shot and clears both fingers on pause or blur', () => {
    const { input, pointer, windowEvents } = setup()
    const aim = { pointerType: 'touch', pointerId: 1 }
    const helm = { pointerType: 'touch', pointerId: 2, isPrimary: false }
    pointer('pointerdown', 110, 220, aim)
    pointer('pointerdown', 110, 15, helm)
    pointer('pointercancel', 110, 220, aim)
    expect(input.pollCommands(1)).toMatchObject([{ type: 'rotate', value: 0.04 }])
    pointer('pointerdown', 110, 220, aim)
    input.setSuspended(true)
    input.setSuspended(false)
    expect(input.pollCommands(2)).toEqual([])
    pointer('pointerdown', 110, 15, helm)
    pointer('pointerdown', 110, 220, aim)
    windowEvents.dispatchEvent(new Event('blur'))
    expect(input.pollCommands(3)).toEqual([])
  })

  it('fires once per tick while held, follows the pointer and camera, and switches weapons', () => {
    const { input, pointer, moveCamera } = setup()
    pointer('pointerdown')
    expect(input.pollCommands(1)).toEqual([{ tick: 1, actorId: 'ship.player', type: 'fire.slot', value: 0, target: { x: 100, y: 200, z: 0 } }])
    moveCamera()
    expect(input.getAimPoint()).toEqual({ x: 1100, y: 200, z: 0 })
    expect(input.pollCommands(2)[0]!.target).toEqual({ x: 1100, y: 200, z: 0 })
    input.selectWeaponMode(2)
    pointer('pointermove', 210, 320)
    expect(input.pollCommands(3)[0]).toMatchObject({ value: 2, target: { x: 1200, y: 300, z: 0 } })
    pointer('pointerup')
    expect(input.pollCommands(4)).toMatchObject([{ type: 'aim.slot', value: 2, target: { x: 1200, y: 300 } }])
    pointer('pointerleave')
    expect(input.pollCommands(5)).toEqual([])
  })

  it('stops firing when the left mouse button is released before the middle button', () => {
    const { input, pointer } = setup()
    const mouse = (type: string, button: number, buttons: number) =>
      pointer(type, 110, 220, { pointerType: 'mouse', button, buttons })
    mouse('pointerdown', 0, 1)
    expect(input.pollCommands(1)).toMatchObject([{ type: 'fire.slot' }])
    mouse('pointermove', 1, 5)
    expect(input.pollCommands(2)).toMatchObject([{ type: 'fire.slot' }])
    mouse('pointermove', 0, 4)
    expect(input.pollCommands(3)).toMatchObject([{ type: 'aim.slot' }])
    mouse('pointerup', 1, 0)
    expect(input.pollCommands(4)).toMatchObject([{ type: 'aim.slot' }])
  })

  it('preserves a brief tap without duplicating the subsequent click', () => {
    const { input, pointer } = setup()
    pointer('pointerdown'); pointer('pointerup'); pointer('click')
    expect(input.pollCommands(1)).toHaveLength(1)
    expect(input.pollCommands(2)).toMatchObject([{ type: 'aim.slot' }])
    pointer('click', 110, 220, { detail: 0 })
    expect(input.pollCommands(3)).toHaveLength(1)
  })

  it('does not shoot through HUD space or retain a trigger after cancellation, pause or blur', () => {
    const { input, pointer, windowEvents } = setup()
    pointer('pointerdown', 0, 0)
    expect(input.pollCommands(1)).toEqual([])
    pointer('pointerdown'); input.pollCommands(2)
    pointer('pointermove', 0, 0)
    expect(input.pollCommands(3)).toEqual([])
    pointer('pointermove')
    expect(input.pollCommands(4)).toHaveLength(1)
    pointer('pointercancel')
    expect(input.pollCommands(5)).toEqual([])
    pointer('pointerdown'); input.setSuspended(true); input.setSuspended(false)
    expect(input.pollCommands(6)).toEqual([])
    pointer('pointerdown'); windowEvents.dispatchEvent(new Event('blur'))
    expect(input.pollCommands(7)).toEqual([])
  })

  it('gives manual aim priority over automatic targeting for the selected slot', () => {
    const initial = createInitialState('destroyer')
    const player = initial.entities.get('ship.player') as ShipEntity
    const enemy = [...initial.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy') as ShipEntity
    const state = { ...initial, mapObstacles: [], entities: new Map(initial.entities) }
    state.entities.set(player.id, { ...player, pos: { x: 1000, y: 1000, z: 0 }, autoPilot: false,
      systems: systemRatings([{ partId: 'part.aux.radar' }]) })
    state.entities.set(enemy.id, { ...enemy, pos: { x: 1600, y: 1000, z: 0 } })
    const normal = combatStep(state, [], createRngStreams(42), STATIC_DATA)
    expect(normal.eventLog.some(e => e.type === 'weapon.fired' && e.sourceId === player.id && e.weaponId === player.weapons[0]!.id)).toBe(true)
    const manual = combatStep(state, [{ tick: 1, actorId: player.id, type: 'fire.slot', value: 0, target: { x: 15000, y: 15000, z: 0 } }], createRngStreams(42), STATIC_DATA)
    // A distant click now fires to the range limit in the manual direction.
    const shots = manual.eventLog.filter(e => e.type === 'weapon.fired' && e.sourceId === player.id && e.weaponId === player.weapons[0]!.id)
    expect(shots).toHaveLength(1)
    const endpoint = shots[0]!.targetPosition!
    const muzzle = shots[0]!.position!
    const fraction = (endpoint.x - muzzle.x) / (15000 - muzzle.x)
    expect(fraction).toBeGreaterThan(0)
    expect(fraction).toBeLessThan(1)
    expect(endpoint.y).toBeCloseTo(muzzle.y + fraction * (15000 - muzzle.y))
  })
})
