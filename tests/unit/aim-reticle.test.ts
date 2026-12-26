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
  expect(aimStatus(ship, gun, ship.pos, [])).toEqual({ progress: 1, disabled: false, warning: '' })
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
  expect(aimStatus(ship, gun, ship.pos, [])).toMatchObject({ disabled: true, warning: '妨害中' })
  gun.ammo = 0
  expect(aimStatus(ship, gun, far, [])).toMatchObject({ disabled: true, warning: '弾切れ' })
})
