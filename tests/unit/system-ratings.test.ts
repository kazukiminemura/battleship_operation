import { expect, it } from 'vitest'
import { equipmentByPart } from '../../src/designer/equipment-catalog'
import { calculateHLGStats, defaultHLGDesign, equipAuxiliary, HLG_PART_BY_ID } from '../../src/designer/hlg-system'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import { partRatings, systemKeys, systemRatings } from '../../src/game/data/system-ratings'
import { enemyCanDetectPlayer, observerRange, radarRange, stepDetection, torpedoRange } from '../../src/game/simulation/detection'
import { getVeteranLoadout } from './veteran-loadout'
import { SeededRandom } from '../../src/game/simulation/random'
import { TICKS_PER_SECOND } from '../../src/game/simulation/ticker'
import { fireWeaponAtSlot, stepWeaponCooldowns } from '../../src/game/simulation/weapons'
import { generateAutoFireCommands } from '../../src/game/simulation/player-auto-commands'
import type { CombatState, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

const player = (state: CombatState) => state.entities.get('ship.player') as ShipEntity
const hull = HULL_CATALOG.find(h => h.shipType === 'battleship')!
const base = defaultHLGDesign(hull)

it('assigns every research model a combat effect, caps each independent stat and ignores unrelated parts', () => {
  const parts = [...equipmentByPart].filter(([, data]) => data.tree === 'systems').map(([partId]) => ({ partId }))
  expect(parts).toHaveLength(309)
  for (const { partId } of parts) {
    const scores = Object.values(partRatings(partId))
    expect(scores.length, partId).toBeGreaterThan(0)
    expect(scores.every(n => Number.isInteger(n) && n > 0 && n <= 100), partId).toBe(true)
  }
  expect(systemKeys).toHaveLength(17)
  const { dispersionArea, ...additive } = systemRatings(parts)
  expect(dispersionArea).toBe(66)
  expect(Object.values(additive)).toEqual(Array(16).fill(100))
  expect(systemRatings([{ partId: 'unknown' }])).toEqual(systemRatings([]))
})

it.each([[0, 150], [5, 123]] as const)('reloads the 46 cm battery in 2–3 real seconds at 2× with loader γ and reload level %i', (level, ticks) => {
  const design = equipAuxiliary(hull, base, HLG_PART_BY_ID['part.aux.autoload.gamma']!)
  const mission = createInitialState('battleship', 1, getVeteranLoadout('battleship'))
  const progress = initialProgress()
  progress.levels.reload = level
  let state = outfitFleet(mission, progress, design, calculateHLGStats(hull, design))
  const ship = player(state)
  const target = { x: ship.pos.x - 800 * Math.sin(ship.angle), y: ship.pos.y + 800 * Math.cos(ship.angle), z: 0 }
  expect(ship.weapons[0]?.id).toBe('weapon.gun.460mm')
  state = fireWeaponAtSlot(state, ship.id, 0, target, new SeededRandom(42))
  expect(player(state).weapons[0]?.cooldownTick).toBe(11 * TICKS_PER_SECOND)
  for (let i = 0; i < ticks; i++) {
    expect(player(state).weapons[0]!.cooldownTick).toBeGreaterThan(0)
    state = stepWeaponCooldowns(state)
  }
  const ready = player(state).weapons[0]!
  expect(ready.cooldownTick).toBe(0)
  const seconds = (ticks + (ready.autoFireDelayTicks ?? 0)) / (2 * TICKS_PER_SECOND)
  expect(seconds).toBeGreaterThanOrEqual(2)
  expect(seconds).toBeLessThanOrEqual(3)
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
  expect(ship.systems).toMatchObject({ steering: 80, reload: 60, mainGunReload: 90, ammunition: 60, barrier: 50 })
  expect(ship.turnRate * 1000).toBeCloseTo(stats.turnRate)
  expect(ship.barrier).toBe(50)
  const gun = ship.weapons[0]!
  expect(gun.ammo).toBe(original.ammo + Math.round(original.maxAmmo * .3))
  expect(gun.maxAmmo).toBe(gun.ammo)
  gun.cooldownTick = 10
  expect(player(stepWeaponCooldowns(fitted)).weapons[0]!.cooldownTick).toBe(7.8)
  expect(original.cooldownTick).toBe(0)
  expect(player(outfitFleet(mission, p, base)).systems?.reload).toBe(0)
})

it.each([
  ['sonar', 60, 1800, 22000],
  ['sonar.mk2', 65, 1950, 23500],
  ['sonar.mkgamma', 100, 3000, 35000],
] as const)('fits %s alone and detects both above and below water to its rated limits', (model, points, water, surface) => {
  const bare = { ...base, components: base.components.filter(c => !['part.aux.acoustic', 'part.aux.radar'].includes(c.partId)) }
  const design = equipAuxiliary(hull, bare, HLG_PART_BY_ID['part.aux.' + model]!)
  const stats = calculateHLGStats(hull, design)
  expect(stats.canDeploy).toBe(true)
  const state = outfitFleet(createInitialState('battleship'), initialProgress(), design, stats)
  const own = player(state)
  expect(own.systems).toMatchObject({ sonar: points, radar: points })
  expect(torpedoRange(own)).toBe(water)
  expect(radarRange(own, 'clear')).toBe(surface)
  expect(radarRange(own, 'rain')).toBe(surface * .8)
  const target = state.entities.get('ship.enemy.boat.01') as ShipEntity
  target.templateId = 'hull.enemy.battleship'
  const sub = { ...target, id: 'sub', templateId: 'hull.enemy.submarine' }
  state.entities = new Map([[own.id, own], [target.id, target], [sub.id, sub]])
  state.weather = 'clear'
  state.entryPath = []
  state.tick = 342 // Sweep east during the dive phase.
  state.engagementTick = 0
  target.pos = { ...own.pos, x: own.pos.x + surface }
  sub.pos = { ...own.pos, x: own.pos.x + water }
  const seen = stepDetection(state)
  expect([...seen.radarLocks.keys()]).toEqual([target.id])
  expect(seen.detectedByPlayer.has(sub.id)).toBe(true)
  target.pos.x++
  sub.pos.x++
  expect(stepDetection(seen).detectedByPlayer.size).toBe(0)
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
  expect(observerRange(own, 'rain')).toBe(17600)
  target.pos.x = own.pos.x + 501
  expect(enemyCanDetectPlayer(target, own, 'night')).toBe(false)
  target.pos.x--
  expect(enemyCanDetectPlayer(target, own, 'night')).toBe(true)
})

it('uses radar range for missile alerts and automatic interception, clearing departing or friendly contacts', () => {
  const state = createInitialState()
  state.weather = 'clear'
  state.entryPath = []
  const own = player(state)
  own.weapons = [{ ...own.weapons.find(w => w.type === 'aa')!, id: 'weapon.aa.sam.cl', autoFire: true }]
  const shot: ProjectileEntity = {
    kind: 'projectile', weaponType: 'missile', ownerId: 'ship.enemy.boat.01', id: 'incoming',
    pos: { ...own.pos, x: own.pos.x + 1080 }, vel: { x: -22, y: 0, z: 0 }, destroyed: false,
    lifetime: 50, initialLifetime: 50, maxHeight: 380, damage: 60,
  }
  state.entities.set(shot.id, shot)
  state.detectedByPlayer.clear()
  expect(stepDetection(state).missileContact).toBeUndefined()
  expect(generateAutoFireCommands(state)).toHaveLength(0)
  own.systems = systemRatings([{ partId: 'part.aux.radar' }])
  expect(stepDetection(state).missileContact?.distance).toBe(1080)
  expect(generateAutoFireCommands(state)).toHaveLength(1)
  shot.pos.x++
  expect(stepDetection(state).missileContact).toBeUndefined()
  own.systems.radar = 100
  shot.pos.x = own.pos.x + 3000
  const warned = stepDetection(state)
  expect(warned.missileContact?.distance).toBe(3000)
  shot.vel.x = 22
  expect(stepDetection(warned).missileContact).toBeUndefined()
  shot.vel.x = -22
  shot.ownerId = own.id
  expect(stepDetection(state).missileContact).toBeUndefined()
})

it('plots every in-range hostile round but warns only for the closest approaching one of each kind', () => {
  const state = createInitialState()
  const own = player(state)
  own.systems = systemRatings([{ partId: 'part.aux.radar' }, { partId: 'part.aux.acoustic' }])
  const add = (id: string, weaponType: 'missile' | 'torpedo', distance: number, extra: Partial<ProjectileEntity> = {}) =>
    state.entities.set(id, {
      id, kind: 'projectile', weaponType, ownerId: 'ship.enemy.boat.01',
      pos: { ...own.pos, x: own.pos.x + distance }, vel: { x: -22, y: 0, z: 0 },
      lifetime: 60, initialLifetime: 60, maxHeight: 0, damage: 60, destroyed: false, ...extra,
    })
  add('outer', 'missile', 1080)
  add('near', 'missile', 820)
  add('passed', 'torpedo', -100)
  add('closing', 'torpedo', 600)
  add('far', 'missile', 1081)
  add('outside', 'torpedo', 601)
  add('ally', 'missile', 200, { ownerId: own.id })
  add('gone', 'torpedo', 150, { destroyed: true })
  add('mine', 'torpedo', 200, { weaponId: 'weapon.torpedo.mine.contact' })
  const result = stepDetection(state)
  expect(result.detectedThreatIds).toEqual(['outer', 'near', 'passed', 'closing'])
  expect(result.missileContact?.distance).toBe(820)
  expect(result.sonarContact?.distance).toBe(600)
  own.destroyed = true
  expect(stepDetection(result).detectedThreatIds).toEqual([])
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
  own.systems = systemRatings([{ partId: 'part.aux.acoustic' }])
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
