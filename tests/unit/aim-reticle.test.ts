import { expect, it } from 'vitest'
import { createInitialState } from '../../src/game/data/masterdata'
import { WAVE_BEAM_TICKS, WAVE_CANNON_ID, WAVE_CHARGE_TICKS } from '../../src/game/data/extended-weapons'
import { aimStatus, drawReticle } from '../../src/game/rendering/aim-reticle'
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

it('shows charge duration, locked countdown and post-shot reload as distinct reticle states', () => {
  const ship = createInitialState().entities.get('ship.player') as ShipEntity
  const gun = ship.weapons[0]!
  gun.id = WAVE_CANNON_ID
  ship.angle = 0
  const target = { ...ship.pos, x: ship.pos.x + 600 }
  const aim = (tick: number) => aimStatus(ship, gun, target, [], tick)
  const draw = (tick: number) => {
    const labels: string[] = []
    const drawing = {
      canvas: { width: 1280, height: 720 },
      measureText: (text: string) => ({ width: text.length * 10 }),
      fillText: (text: string) => labels.push(text),
    }
    const ctx = new Proxy(drawing, { get: (obj, key) => obj[key as keyof typeof obj] ?? (() => {}) })
    drawReticle(ctx as unknown as CanvasRenderingContext2D, [600, 400], [600, 200], aim(tick), true, 688)
    return labels
  }
  expect(draw(90)).toEqual(['装填完了', '1.2秒チャージ（自艦は強制停止）'])
  const fireAt = 90 + WAVE_CHARGE_TICKS
  gun.waveCharge = { target, startedAt: 90, fireAt }
  expect(aim(90).progress).toBe(0)
  expect(aim(90 + WAVE_CHARGE_TICKS / 2).progress).toBe(.5)
  expect(draw(90 + WAVE_CHARGE_TICKS / 2)).toEqual(['チャージ 50%', '強制停止中　発射まで 0.6秒'])
  expect(draw(fireAt - 1)).toEqual(['チャージ 97%', '強制停止中　発射まで 0.1秒'])
  gun.waveCharge = undefined
  const endsAt = fireAt + WAVE_BEAM_TICKS
  gun.waveBeam = { startedAt: fireAt, endsAt, aimDistance: 600, emitters: [] }
  gun.ammo = 0
  gun.cooldownTick = getWeaponConfig(gun.id, gun.type).cooldown
  expect(aim(fireAt)).toMatchObject({ progress: 1, disabled: false })
  expect(draw(fireAt + WAVE_BEAM_TICKS / 2)).toEqual(['照射中', '貫通・継続ダメージ　残り 0.6秒'])
  expect(aim(endsAt - 1).progress).toBeCloseTo(1 / WAVE_BEAM_TICKS)
  expect(draw(endsAt)).toEqual(['弾切れ'])
  gun.waveBeam = undefined
  gun.ammo = 1
  expect(draw(endsAt)).toEqual(['装填 0%'])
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
  expect(aim(288).flight).toBe('720 m/s · 着弾約0.40秒')
  gun.cooldownTick = 10
  expect(aim(289).flight).toBe('720 m/s · 着弾約0.43秒')
  expect(aim(600).flight).toBe('720 m/s · 着弾約0.83秒')
  expect(aim(1040).flight).toBe('720 m/s · 着弾約1.47秒')
  expect(aim(13913).flight).toBeDefined()
  expect(aim(13914).flight).toBeUndefined()
  gun.id = 'weapon.gun.100mm.l55'
  expect(aim(520).flight).toBe('920 m/s · 着弾約0.57秒')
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
  expect(aim(0, 600).flight).toContain('870 m/s')
})
