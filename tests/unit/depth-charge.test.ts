import { expect, it } from 'vitest'
import { createInitialState, makeShipFromTemplate } from '../../src/game/data/masterdata'
import { specifications } from '../../src/game/data/extended-weapons'
import { mountedWeapon } from '../../src/game/data/weapon-catalog'
import { depthChargeRadius, isDepthCharge } from '../../src/game/simulation/depth-charge'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import { stepProjectiles } from '../../src/game/simulation/projectiles'
import { SeededRandom } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import type { BuildingEntity, CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'
import { fireWeaponAtSlot } from '../../src/game/simulation/weapons'

const impact = { x: 8000, y: 8000, z: 0 }
const base: BuildingEntity = {
  id: 'base', kind: 'building', templateId: 'building.enemy.seabed', team: 'enemy',
  pos: { ...impact, y: impact.y + 95 }, hp: 200, maxHp: 200, radius: 30, destroyed: false,
}

function setup(chargeId?: string) {
  const state = chargeId ? createInitialState('destroyer', 1, [
    mountedWeapon(specifications.get(chargeId)!, [
      { x: 0, y: chargeId === 'weapon.torpedo.asw.depth' ? -.94 : .95, barrels: 1, mountHeight: 0 },
    ], 0),
  ]) : createInitialState()
  const player = state.entities.get('ship.player') as ShipEntity
  player.pos = { ...impact, x: impact.x - 480 }
  player.angle = 0
  state.mapObstacles = []
  state.entryPath = []
  state.engagementTick = 0
  state.tick = 8 * TICKS_PER_SECOND
  state.entities = new Map([[player.id, player]])
  state.entities.set(base.id, base)
  const add = (id: string, dx: number, dy: number, templateId = 'hull.enemy.submarine') => {
    const ship = makeShipFromTemplate({ id, templateId, team: 'enemy', x: impact.x + dx, y: impact.y + dy, angle: 0 })
    state.entities.set(id, ship)
    return ship
  }
  return { state, player, add }
}

function advance(state: CombatState, ticks = 1) {
  const rng = new SeededRandom(32)
  for (let i = 0; i < ticks; i++) state = stepProjectiles({ ...state, tick: state.tick + 1 }, rng)
  return state
}

it.each(['depth', 'asw.depth', 'depth.ii'])('detonates %s once at its aimed point and credits only area damage', kind => {
  const weaponId = 'weapon.torpedo.' + kind
  const { state, player, add } = setup(weaponId)
  player.angle = kind === 'asw.depth' ? 0 : Math.PI
  const first = add('a', 0, 0)
  const second = add('b', 0, -55)
  const passing = add('passing', -250, 0)
  const ally = add('escort', -10, 0)
  ally.team = 'player'
  const fired = fireWeaponAtSlot(state, player.id, 0, impact, new SeededRandom(2))
  const shots = [...fired.entities.values()].filter(e => e.kind === 'projectile')
  expect(shots).toHaveLength(1)
  const inFlight = advance(fired, shots[0]!.lifetime - 1)
  for (const ship of [passing, first, second]) expect(inFlight.entities.get(ship.id)).toMatchObject({ hp: ship.maxHp })
  const after = advance(inFlight)
  expect(after.eventLog.filter(e => e.type === 'weapon.missed')).toMatchObject([
    { weaponId, position: impact, blastRadius: depthChargeRadius(weaponId) },
  ])
  expect(after.eventLog.some(e => e.type === 'weapon.hit')).toBe(false)
  for (const target of [first, second, base]) expect(after.entities.get(target.id)).toMatchObject({ destroyed: true, hp: 0 })
  for (const ship of [passing, ally]) expect(after.entities.get(ship.id)).toMatchObject({ hp: ship.maxHp })
  expect(after.metrics.enemiesDestroyed).toBe(2)
  expect(after.metrics.damageByWeapon[weaponId]).toBe(first.hp + second.hp + base.hp)
  expect(after.metrics.hitCountByWeapon[weaponId]).toBeUndefined()
  expect(advance(after).metrics).toEqual(after.metrics)
})

function drop(state: CombatState, weaponId: string, weaponType: ProjectileEntity['weaponType']) {
  state.entities.set('shot', {
    kind: 'projectile', id: 'shot', ownerId: 'ship.player', weaponType, weaponId, damage: 900,
    pos: { ...impact, x: impact.x - 100 }, targetPos: impact, vel: { x: 100, y: 0, z: 0 },
    lifetime: 1, initialLifetime: 1, maxHeight: 0, destroyed: false,
  })
  return advance(state)
}

it('attenuates shock against surface ships, respects the radius and blocks it across land', () => {
  const { state, add } = setup()
  const surface = add('surface', 0, 0, 'hull.enemy.frigate')
  surface.hp = surface.maxHp = 1000
  surface.armor = 0
  const edge = add('edge', 180, 0)
  const hidden = add('hidden', 0, 65)
  state.mapObstacles = [{ id: 'pier', x: impact.x, y: impact.y + 45, rx: 50, ry: 4 }]
  const after = drop(state, 'weapon.torpedo.depth', 'torpedo')
  expect(after.entities.get(surface.id)).toMatchObject({ hp: 775 })
  for (const target of [edge, hidden, base]) expect(after.entities.get(target.id)).toMatchObject({ hp: target.hp })
  state.mapObstacles[0]!.y = impact.y
  const grounded = drop(state, 'weapon.torpedo.depth', 'torpedo')
  expect(grounded.eventLog.at(-1)?.blastRadius).toBeUndefined()
  expect(grounded.entities.get(surface.id)).toMatchObject({ hp: 1000 })
})

it('reserves the seabed for depth charges and does not waste auto fire from other slots', () => {
  const { state, player, add } = setup()
  player.angle = Math.PI
  state.entities.set(base.id, { ...base, pos: impact })
  state.detectedByPlayer = new Set([base.id])
  for (const weapon of player.weapons) weapon.autoFire = true
  const commands = generateAutoFireCommands(state)
  expect(commands).toHaveLength(1)
  expect(isDepthCharge(player.weapons[commands[0]!.value!]!.id)).toBe(true)
  const ship = add('surface', -160, 0, 'hull.enemy.frigate')
  state.detectedByPlayer.add(ship.id)
  expect(generateAutoFireCommands(state).find(c => c.value === commands[0]!.value)?.target).toEqual(impact)
  state.entities.delete(ship.id)
  for (const [id, type] of [['weapon.gun.100mm.l30', 'gun'], ['weapon.gun.laser', 'gun'],
    ['weapon.torpedo.asw.guided', 'torpedo'], ['weapon.missile.asw.vls', 'missile']] as const) {
    expect(drop(state, id, type).entities.get(base.id)).toMatchObject({ hp: 200 })
  }
})
