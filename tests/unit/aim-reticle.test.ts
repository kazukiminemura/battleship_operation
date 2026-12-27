import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { aimStatus } from '../../src/game/rendering/aim-reticle'
import { initialControl } from '../../src/game/simulation/damage-control'
import type { ShipEntity } from '../../src/game/simulation/types'
import { getWeaponConfig } from '../../src/game/simulation/weapon-strategies'

it('tracks each selected weapon independently, including fractional reload ticks', () => {
  const ship = createInitialState().entities.get('ship.player') as ShipEntity
  const gun = ship.weapons[0]!
  const { cooldown } = getWeaponConfig(gun.id, gun.type)
  gun.cooldownTick = cooldown / 2
  expect(aimStatus(ship, gun, ship.pos, []).progress).toBe(.5)
  expect(aimStatus(ship, ship.weapons[1]!, ship.pos, []).progress).toBe(1)
  gun.cooldownTick = .1
  expect(aimStatus(ship, gun, ship.pos, []).progress).toBeLessThan(1)
  gun.cooldownTick = 0
  expect(aimStatus(ship, gun, { ...ship.pos, x: ship.pos.x + 600 }, [])).toMatchObject({ progress: 1, disabled: false, warning: '' })
})

it('keeps target warnings separate from unavailable weapons', () => {
  const ship = createInitialState().entities.get('ship.player') as ShipEntity
  const gun = ship.weapons[0]!
  const far = { ...ship.pos, x: ship.pos.x + 30000 }
  expect(aimStatus(ship, gun, far, [])).toMatchObject({ disabled: false, warning: '射程外' })
  const torpedo = { ...gun, type: 'torpedo' as const }
  ship.weapons.push(torpedo)
  const land = [{ ...ship.pos, id: 'island', rx: 50, ry: 50 }]
  expect(aimStatus(ship, torpedo, ship.pos, land).warning).toBe('陸地')
  ship.damageControl = { ...initialControl(), jam: 10 }
  expect(aimStatus(ship, gun, { ...ship.pos, x: ship.pos.x + 600 }, [])).toMatchObject({ disabled: true, warning: '妨害中' })
  gun.ammo = 0
  expect(aimStatus(ship, gun, far, [])).toMatchObject({ disabled: true, warning: '弾切れ' })
})

it('estimates flight from the working muzzle independently of reload, and suppresses unreachable times', () => {
  const ship = createInitialState().entities.get('ship.player') as ShipEntity
  const gun = ship.weapons[0]!
  ship.angle = 0
  gun.mounts = undefined
  gun.mount = { x: 0, y: 0 }
  gun.muzzle = { heightM: 0, extensionM: 0 }
  const aim = (distance: number) => aimStatus(ship, gun, { ...ship.pos, x: ship.pos.x + distance }, [])
  expect(aim(520).flight).toBe('1300 m/s · 着弾約0.40秒')
  gun.cooldownTick = 10
  expect(aim(521).flight).toBe('1300 m/s · 着弾約0.43秒')
  expect(aim(600).flight).toBe('1300 m/s · 着弾約0.47秒')
  expect(aim(1040).flight).toBe('1300 m/s · 着弾約0.80秒')
  expect(aim(13913).flight).toBeDefined()
  expect(aim(13914).flight).toBeUndefined()
  gun.id = 'weapon.gun.100mm.l55'
  expect(aim(520).flight).toBe('1800 m/s · 着弾約0.30秒')
  gun.id = 'weapon.gun.laser'
  expect(aim(520).flight).toBe('瞬着')
  gun.ammo = 0
  expect(aim(520).flight).toBeUndefined()
})

it('shows why a loaded main gun cannot fire and hides the flight time until clear', () => {
  const state = createInitialState('cruiser', 1, [-.15, -.72].map(y => ({
    id: 'weapon.gun.203mm', type: 'gun' as const, ammo: 10, mount: { x: 0, y },
  })))
  const ship = state.entities.get('ship.player') as ShipEntity
  ship.angle = 0
  const gun = ship.weapons[0]!
  const aim = (dx: number, dy: number) =>
    aimStatus(ship, gun, { x: ship.pos.x + dx, y: ship.pos.y + dy, z: 0 }, [])
  expect(aim(-600, 0)).toMatchObject({ warning: '射角外', flight: undefined })
  expect(aim(600, 0)).toMatchObject({ warning: '射線遮断', flight: undefined })
  expect(aim(0, 600).flight).toContain('1800 m/s')
})
