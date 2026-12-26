import { expect, it } from 'vitest'
import { equipmentByPart } from '../../src/designer/equipment-catalog'
import { calculateHLGStats, defaultHLGDesign, equipAuxiliary, HLG_PART_BY_ID } from '../../src/designer/hlg-system'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { partRatings, systemKeys, systemRatings } from '../../src/game/data/system-ratings'
import { enemyCanDetectPlayer, observerRange, stepDetection } from '../../src/game/simulation/detection'
import { stepWeaponCooldowns } from '../../src/game/simulation/weapons'
import type { CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

const player = (state: CombatState) => state.entities.get('ship.player') as ShipEntity
const hull = HULL_CATALOG.find(h => h.shipType === 'battleship')!
const base = defaultHLGDesign(hull)

it('assigns every research model a combat effect, caps each independent stat and ignores unrelated parts', () => {
  const parts = [...equipmentByPart].filter(([, data]) => data.tree === 'systems').map(([partId]) => ({ partId }))
  expect(parts).toHaveLength(264)
  for (const { partId } of parts) {
    const scores = Object.values(partRatings(partId))
    expect(scores.length, partId).toBeGreaterThan(0)
    expect(scores.every(n => Number.isInteger(n) && n > 0 && n <= 100), partId).toBe(true)
  }
  expect(systemKeys).toHaveLength(16)
  const { dispersionArea, ...additive } = systemRatings(parts)
  expect(dispersionArea).toBe(66)
  expect(Object.values(additive)).toEqual(Array(15).fill(100))
  expect(systemRatings([{ partId: 'unknown' }])).toEqual(systemRatings([]))
})

it('applies only fitted models once and carries actual design steering, ammunition, barrier and reload into combat', () => {
  const design = ['steering', 'ammo-magazine', 'em-barrier', 'autoload.gamma'].reduce(
    (d, id) => equipAuxiliary(hull, d, HLG_PART_BY_ID['part.aux.' + id]!), base)
  const stats = calculateHLGStats(hull, design)
  expect(stats.canDeploy).toBe(true)
  const mission = createInitialState('battleship')
  const p = initialProgress()
  const original = player(mission).weapons[0]!
  const fitted = outfitFleet(mission, p, design, stats)
  const ship = player(fitted)
  expect(ship.systems).toMatchObject({ steering: 80, reload: 60, ammunition: 60, barrier: 50 })
  expect(ship.turnRate * 1000).toBeCloseTo(stats.turnRate)
  expect(ship.barrier).toBe(50)
  const gun = ship.weapons[0]!
  expect(gun.ammo).toBe(original.ammo + Math.round(original.maxAmmo * .3))
  expect(gun.maxAmmo).toBe(gun.ammo)
  gun.cooldownTick = 10
  expect(player(stepWeaponCooldowns(fitted)).weapons[0]!.cooldownTick).toBe(8.7)
  expect(original.cooldownTick).toBe(0)
  expect(player(outfitFleet(mission, p, base)).systems?.reload).toBe(0)
})

it('extends radar coverage and hides the flagship at the same night distance', () => {
  const state = createInitialState()
  state.weather = 'night'
  const own = player(state)
  const target = state.entities.get('ship.enemy.boat.01') as ShipEntity
  own.detectionRange = target.detectionRange = 1000
  target.pos = { ...own.pos, x: own.pos.x + 1250 }
  expect(stepDetection(state).detectedByPlayer.has(target.id)).toBe(false)
  own.systems = systemRatings([{ partId: 'part.aux.fantasy-radar' }, { partId: 'part.aux.optical-camo' }])
  expect(stepDetection(state).detectedByPlayer.has(target.id)).toBe(true)
  expect(observerRange(own, 'rain')).toBe(13000)
  target.pos.x = own.pos.x + 501
  expect(enemyCanDetectPlayer(target, own, 'night')).toBe(false)
  target.pos.x--
  expect(enemyCanDetectPlayer(target, own, 'night')).toBe(true)
})

it('warns only for closing enemy torpedoes and clears stale contacts after refitting or passing', () => {
  const state = createInitialState()
  const own = player(state)
  const shot: ProjectileEntity = {
    kind: 'projectile', weaponType: 'torpedo', ownerId: 'ship.enemy.boat.01', id: 'incoming',
    pos: { ...own.pos, x: own.pos.x + 601 }, vel: { x: -7, y: 0, z: 0 }, destroyed: false,
    lifetime: 120, initialLifetime: 120, maxHeight: 0, damage: 100,
  }
  state.entities.set(shot.id, shot)
  own.systems = systemRatings([{ partId: 'part.aux.sonar' }])
  expect(stepDetection(state).sonarContact).toBeUndefined()
  shot.pos.x--
  const warned = stepDetection(state)
  expect(warned.sonarContact?.distance).toBe(600)
  own.systems = systemRatings([])
  expect(stepDetection(warned).sonarContact).toBeUndefined()
  own.systems = systemRatings([{ partId: 'part.aux.sonar.mkgamma' }])
  shot.pos.x += 200
  expect(stepDetection(state).sonarContact?.distance).toBe(800)
  shot.vel.x = 7
  expect(stepDetection(warned).sonarContact).toBeUndefined()
  shot.vel.x = -7
  shot.ownerId = own.id
  expect(stepDetection(state).sonarContact).toBeUndefined()
})
