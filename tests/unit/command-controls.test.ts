import { afterEach, describe, expect, it, vi } from 'vitest'
import { commandLayout } from '../../src/game/ui/command-layout'
import { InputAdapter } from '../../src/game/input/adapter'
import type { CanvasRenderer } from '../../src/game/rendering/canvas'
import { calculateHLGStats, defaultHLGDesign, hlgDesignToLoadout } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { playerWeaponIndex, selectedWeapon, toggleWeaponAutoFire } from '../../src/game/simulation/player-commands'

afterEach(() => { vi.unstubAllGlobals() })

describe('clickable command controls', () => {
  it.each([320, 375, 640, 900, 1440])('keeps every button in bounds at width %i', width => {
    const layout = commandLayout(width)
    expect(layout.buttons).toHaveLength(6)
    expect(layout.buttons.map(b => b.id)).not.toContain('command:sim')
    expect(layout.buttons.map(b => b.id)).not.toContain('command:return')
    if (width >= 540) expect(layout.buttons.at(-1)!.x + layout.buttons.at(-1)!.w).toBeCloseTo(width - 4)
    for (const button of layout.buttons) {
      expect(button.x).toBeGreaterThanOrEqual(0)
      expect(button.x + button.w).toBeLessThanOrEqual(width)
      expect(button.y + button.h).toBeLessThanOrEqual(layout.height)
    }
  })

  it.each([1000, 1440])('fits helm and fleet commands on one row at width %i', width => {
    for (const escorts of [false, true]) {
      const layout = commandLayout(width, escorts)
      expect(layout.height).toBe(38)
      expect(layout.buttons.every(b => b.y === 4 && b.y + b.h === layout.height - 4)).toBe(true)
      const last = layout.buttons.at(-1)!
      expect(last.x + last.w).toBeCloseTo(width - (escorts ? 250 : 4))
    }
  })

  function makeInput(weaponIndex?: (slot: number) => number) {
    vi.stubGlobal('window', { addEventListener: vi.fn() })
    const canvas = { addEventListener: vi.fn() } as unknown as HTMLCanvasElement
    return new InputAdapter(canvas, {} as CanvasRenderer, { weaponIndex })
  }

  it('skips empty slots and cycles through no selection before restarting', () => {
    const slots = new Set([0, 4])
    const input = makeInput(slot => slots.has(slot) ? slot : -1)
    expect(input.getWeaponMode()).toBe(-1)
    input.performControl('weapon.previous')
    expect(input.getWeaponMode()).toBe(4)
    input.performControl('weapon.previous')
    expect(input.getWeaponMode()).toBe(0)
    input.performControl('weapon.previous')
    expect(input.getWeaponMode()).toBe(-1)
    input.performControl('weapon.next')
    expect(input.getWeaponMode()).toBe(0)
    input.performControl('weapon.next')
    expect(input.getWeaponMode()).toBe(4)
    input.performControl('weapon.next')
    expect(input.getWeaponMode()).toBe(-1)
    input.performControl('weapon.next')
    expect(input.getWeaponMode()).toBe(0)
    slots.clear()
    input.performControl('weapon.next')
    expect(input.getWeaponMode()).toBe(-1)
  })

  it('keeps designer slot numbers across gaps while aiming and firing by combat index', () => {
    const hull = HULL_CATALOG.find(h => h.templateId === 'hull.destroyer.basic')!
    const design = defaultHLGDesign(hull)
    for (const component of design.components) if (component.weaponSlot === 0) component.weaponSlot = 7
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
    const loadout = hlgDesignToLoadout(hull, design)
    const state = createInitialState(hull.shipType, 1, loadout, hull.templateId)
    expect(selectedWeapon(state, 0)).toBeUndefined()
    expect(selectedWeapon(state, 1)?.type).toBe('torpedo')
    expect(selectedWeapon(state, 7)?.type).toBe('gun')
    const manual = toggleWeaponAutoFire(state, 7)
    expect(selectedWeapon(manual, 7)?.autoFire).toBe(false)
    expect(selectedWeapon(manual, 1)?.autoFire).toBe(true)

    vi.stubGlobal('window', new EventTarget())
    const canvas = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 0, top: 0 }) })
    const renderer = { s2w: () => [10, 20] } as unknown as CanvasRenderer
    const input = new InputAdapter(canvas as unknown as HTMLCanvasElement, renderer, {
      weaponIndex: slot => playerWeaponIndex(manual, slot),
    })
    input.selectWeaponMode(0)
    expect(input.getWeaponMode()).toBe(-1)
    input.performControl('weapon.next')
    expect(input.getWeaponMode()).toBe(1)
    input.selectWeaponMode(7)
    canvas.dispatchEvent(new Event('pointermove'))
    const index = loadout.findIndex(w => w.instanceId === 'slot.7')
    expect(input.pollCommands(1)).toMatchObject([{ type: 'aim.slot', value: index }])
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0 }))
    expect(input.pollCommands(2)).toMatchObject([{ type: 'fire.slot', value: index }])
  })

  it('queues speed and steering commands, never accidental shots', () => {
    const input = makeInput()
    for (const action of ['speed.up', 'speed.down', 'turn.left', 'turn.right']) input.performControl(action)
    const commands = input.pollCommands(10)
    expect(commands.map(c => c.type)).toEqual(['speed.up', 'speed.down', 'rotate', 'rotate'])
    expect(commands[2]!.value).toBeLessThan(0)
    expect(commands[3]!.value).toBeGreaterThan(0)
  })

  it('selects and cycles weapons and suppresses controls while suspended', () => {
    const input = makeInput()
    input.selectWeaponMode(7)
    input.performControl('weapon.next')
    expect(input.getWeaponMode()).toBe(-1)
    input.performControl('weapon.next')
    expect(input.getWeaponMode()).toBe(0)
    input.setSuspended(true)
    input.performControl('speed.up')
    input.performControl('turn.left')
    expect(input.pollCommands(1)).toEqual([])
  })
})
