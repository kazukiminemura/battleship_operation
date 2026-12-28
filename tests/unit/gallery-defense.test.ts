import { describe, expect, it } from 'vitest'
import { findNearestValidCell, hlgGridSpec, makeComponent, HLG_PART_BY_ID, calculateHLGStats, defaultHLGDesign, normalizeHLGDesign, designLayoutFromHLG, hlgDesignToLoadout, validateHLGDesign } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { combatModelScale } from '../../src/game/data/ship-dimensions'
import { systemRatings } from '../../src/game/data/system-ratings'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { combatStep } from '../../src/game/simulation/combat'
import { stepGalleryDefense } from '../../src/game/simulation/gallery-defense'
import { createRngStreams } from '../../src/game/simulation/random'
import type { AircraftEntity, CombatState, ShipEntity } from '../../src/game/simulation/types'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
const design = defaultHLGDesign(hull)
const layout = designLayoutFromHLG(hull, design)
const start = withTurretGeometry(createInitialState('battleship', 1, hlgDesignToLoadout(hull, design), hull.templateId, 0, undefined, layout))
const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity

function encounter(range: number, initial = start) {
  const ship = { ...player(initial), angle: 0, autoPilot: false, systems: systemRatings(design.components),
    weapons: player(initial).weapons.map(w => ({ ...w, autoFire: false })) }
  const plane: AircraftEntity = {
    kind: 'aircraft', id: 'plane', pos: { x: ship.pos.x + 175, y: ship.pos.y + range, z: 150 },
    vel: { x: 0, y: -8, z: 0 }, angle: -Math.PI / 2, hp: 28, maxHp: 28, team: 'enemy',
    destroyed: false, phase: 'attack', bornTick: 0, homeId: 'base',
  }
  const state: CombatState = { ...initial, entities: new Map(), detectedByPlayer: new Set([plane.id]),
    radarLocks: new Map([[plane.id, initial.tick]]) }
  state.entities.set(ship.id, ship)
  state.entities.set(plane.id, plane)
  return state
}

describe('Yamato gallery air defence', () => {
  it.each([-1, 1])('keeps forward-facing galleries on their own broadside at side %i', side => {
    let state = encounter(650)
    const ship = player(state)
    ship.angle = Math.PI / 2
    // Rotate both guns forward so their mechanical arcs overlap across the bow.
    ship.gallery = ship.gallery!.slice(0, 2).map(g => ({ ...g, bearing: 0 }))
    ship.traverse = { ...ship.traverse!, structures: [] }
    const plane = state.entities.get('plane') as AircraftEntity
    plane.pos.x = ship.pos.x - side * 175
    const rng = createRngStreams(3)
    for (let tick = 0; tick < 60; tick++) state = stepGalleryDefense({ ...state, tick }, rng.combat)
    const guns = player(state).gallery!
    expect(guns.find(g => g.z * side > 0)?.spent).toBe(2)
    expect(guns.find(g => g.z * side < 0)).toMatchObject({ spent: 0, ready: 0 })
  })

  it('holds fire behind a deckhouse and selects the next clear aircraft without wasting a salvo', () => {
    let state = encounter(650)
    const ship = player(state)
    const gun = ship.gallery!.find(g => g.type === 'twin' && g.z > 0)!
    ship.gallery = [gun]
    ship.traverse = { ...ship.traverse!, structures: [
      { x: gun.x, z: gun.z + .6, halfX: .1, halfZ: .1, bottom: 0, top: gun.height + .5 },
    ] }
    const plane = state.entities.get('plane') as AircraftEntity
    plane.pos.x = ship.pos.x + gun.x * combatModelScale(ship.templateId)
    const rng = createRngStreams(3)
    for (let tick = 0; tick < 60; tick++) state = stepGalleryDefense({ ...state, tick }, rng.combat)
    expect(player(state).gallery![0]).toMatchObject({ spent: 0, ready: 0 })
    expect(state.metrics.playerAmmoSpent).toBe(0)

    const clear = { ...plane, id: 'clear', pos: { ...plane.pos, x: plane.pos.x + 400 }, vel: { x: 0, y: 0, z: 0 } }
    state.entities.set(clear.id, clear)
    state.detectedByPlayer.add(clear.id)
    state.radarLocks.set(clear.id, state.tick)
    for (let tick = 60; tick < 120; tick++) state = stepGalleryDefense({ ...state, tick }, rng.combat)
    expect(state.eventLog.filter(e => e.type === 'weapon.fired')).toMatchObject([{ targetPosition: clear.pos, salvoCount: 2 }])
    expect(state.metrics.playerAmmoSpent).toBe(2)
  })

  it.each([[0, 30], [50, 15], [100, 0]])('waits after gallery reload at command %i', (command, delay) => {
    let state = encounter(2000)
    player(state).systems!.command = command
    const rng = createRngStreams(3)
    for (let tick = 0; tick < 60; tick++) {
      state = stepGalleryDefense({ ...state, tick }, rng.combat)
    }
    const gun = player(state).gallery!.find(g => g.spent > 0)!
    expect(gun.spent).toBe(2)
    const index = player(state).gallery!.indexOf(gun)
    const fireTick = gun.ready + delay
    state = stepGalleryDefense({ ...state, tick: fireTick - 1 }, rng.combat)
    expect(player(state).gallery![index]!.spent).toBe(2)
    state = stepGalleryDefense({ ...state, tick: fireTick }, rng.combat)
    expect(player(state).gallery![index]!.spent).toBe(4)
  })

  it.each(['hull.cruiser.player', 'hull.cl.heavy', 'hull.ca.elite'])('fires both researched batteries on %s', id => {
    const cruiser = HULL_CATALOG.find(h => h.templateId === id)!
    const refit = defaultHLGDesign(cruiser)
    // Clear the two stacks and the adjacent pair of secondary guns on the prototype.
    refit.components = refit.components.filter(c => c.category !== 'bridge' && c.category !== 'funnel'
      && !(c.partId.endsWith('secondary.127mm.dual') && c.cell.r === 90))
    const spec = hlgGridSpec(cruiser)
    for (const [partId, position] of [['part.bridge.bb.aa', .42], ['part.funnel.large.aa', .55]] as const) {
      const part = HLG_PART_BY_ID[partId]!
      const cell = findNearestValidCell(cruiser, refit, part, { c: spec.centerC, r: Math.round(spec.rows * position) }, 0)
      expect(cell).toBeTruthy()
      refit.components.push(makeComponent(part, cell!, 0))
    }
    const saved = normalizeHLGDesign(cruiser, refit)
    expect(calculateHLGStats(cruiser, saved)).toMatchObject({ canDeploy: true, galleryPower: 180 })
    const launch = createInitialState('cruiser', 1, hlgDesignToLoadout(cruiser, saved),
      id, 0, undefined, designLayoutFromHLG(cruiser, saved))
    let state = encounter(2000, withTurretGeometry(launch))
    expect(player(state).gallery).toHaveLength(32)
    const rng = createRngStreams(3)
    for (let tick = 0; tick < 90; tick++) state = stepGalleryDefense({ ...state, tick }, rng.combat)
    expect(player(state).gallery!.some(g => g.spent > 0)).toBe(true)
  })

  it('keeps the selected bridge and funnel models when AA is enabled', () => {
    for (const id of ['part.bridge.ca', 'part.bridge.bb.front.jp.mk2', 'part.funnel.large.us.3']) {
      const base = HLG_PART_BY_ID[id]!
      const option = HLG_PART_BY_ID[id + '.aa']!
      expect(option).toMatchObject({ weight: base.weight, footprint: base.footprint, provides: base.provides })
      expect(systemRatings([option])).toEqual(systemRatings([base]))
    }
    expect(HLG_PART_BY_ID['part.bridge.bb.rear.jp.aa']).toBeUndefined()
    expect(HLG_PART_BY_ID['part.funnel.small.aa']).toBeUndefined()
  })

  it('retains researched AA through saving and sortie without relying on prototype flags', () => {
    const refit = defaultHLGDesign(hull)
    for (const part of refit.components) {
      if (!part.factoryGallery) continue
      part.partId += '.aa'
      delete part.factoryGallery
    }
    const saved = normalizeHLGDesign(hull, JSON.parse(JSON.stringify(refit)))
    expect(validateHLGDesign(hull, saved)).toEqual([])
    expect(calculateHLGStats(hull, saved).galleryPower).toBe(180)
    expect(systemRatings(saved.components)).toEqual(systemRatings(design.components))
    const launch = createInitialState('battleship', 1, hlgDesignToLoadout(hull, saved),
      hull.templateId, 0, undefined, designLayoutFromHLG(hull, saved))
    expect(player(withTurretGeometry(launch)).gallery).toHaveLength(32)
  })

  it('keeps ordinary replacements unarmed after reloading the prototype and launching', () => {
    const refit = defaultHLGDesign(hull)
    expect(refit.components.filter(c => c.factoryGallery).map(c => c.category)).toEqual(['bridge', 'funnel'])
    for (const c of refit.components) delete c.factoryGallery
    const saved = normalizeHLGDesign(hull, JSON.parse(JSON.stringify(refit)))
    expect(calculateHLGStats(hull, saved).galleryPower).toBe(0)
    const launch = createInitialState('battleship', 1, hlgDesignToLoadout(hull, saved),
      hull.templateId, 0, undefined, designLayoutFromHLG(hull, saved))
    expect(player(withTurretGeometry(launch)).gallery).toEqual([])
  })

  it('fits the starter bridge and funnel without granting battleship gallery guns', () => {
    const starter = structuredClone(design)
    starter.components.find(c => c.category === 'bridge')!.partId = 'part.bridge.dd'
    starter.components.find(c => c.category === 'funnel')!.partId = 'part.funnel.small'
    const layout = designLayoutFromHLG(hull, starter)
    const model = buildShip({ hull, armorBonus: 0, towerMount: { x: 0, y: 0 }, ...layout })
    expect(model.getObjectByName('national-bridge')?.userData.hullKind).toBe('destroyer')
    expect(model.getObjectByName('national-funnel')?.userData.hullKind).toBe('destroyer')
    const state = createInitialState('battleship', 1, hlgDesignToLoadout(hull, starter), hull.templateId, 0, undefined, layout)
    expect(player(withTurretGeometry(state)).gallery).toEqual([])
  })

  it('matches the selected upperworks and includes their salvo in both ratings', () => {
    expect(validateHLGDesign(hull, design)).toEqual([])
    expect(player(start).gallery).toHaveLength(32)
    const stats = calculateHLGStats(hull, design)
    const reduced = { ...design, components: design.components.filter(c => c.partId !== 'part.funnel.large') }
    const other = calculateHLGStats(hull, reduced)
    expect(stats.galleryPower).toBe(180)
    expect(stats.totalAntiAir - other.totalAntiAir).toBe(96)
    expect(stats.totalFirepower - other.totalFirepower).toBe(96)
    const reducedState = withTurretGeometry(createInitialState('battleship', 1, hlgDesignToLoadout(hull, reduced), hull.templateId, 0, undefined, designLayoutFromHLG(hull, reduced)))
    expect(player(reducedState).gallery).toHaveLength(14)
  })

  it('tracks, leads and shoots down an attacking aircraft without any other guns', () => {
    const rng = createRngStreams(42)
    let state = encounter(650)
    const fired = new Set<string>()
    let shots = 0
    for (let i = 0; i < 80; i++) {
      state = combatStep(state, [], rng, STATIC_DATA)
      for (const event of state.eventLog) {
        if (event.type !== 'weapon.fired') continue
        fired.add(event.weaponId!)
        shots += event.salvoCount!
        expect(event.position!.z).toBeGreaterThan(0)
      }
      if (!i) {
        expect(shots).toBe(0)
        expect(player(state).gallery!.some(m => m.yaw !== 0 && m.pitch !== m.rest)).toBe(true)
      }
      if ((state.entities.get('plane') as AircraftEntity).destroyed) break
    }
    expect(fired).toEqual(new Set(['weapon.aa.yamato.127mm', 'weapon.aa.yamato.25mm']))
    expect((state.entities.get('plane') as AircraftEntity).phase).toBe('crashing')
    expect(state.metrics.damageByWeapon.aa).toBe(28)
    expect(state.metrics.playerAmmoSpent).toBe(shots)
    expect(state.metrics.shotCountByWeapon.aa).toBe(shots)
    expect(player(state).gallery!.every(m => m.bearing > 0 || m.spent === 0)).toBe(true)
    expect(player(start).gallery!.every(m => m.spent === 0)).toBe(true)
  })

  it('keeps machine guns out of long-range salvos and respects reload time', () => {
    let state = encounter(2000)
    const rng = createRngStreams(1)
    for (let i = 0; i < 60; i++) state = stepGalleryDefense({ ...state, tick: i }, rng.combat)
    const guns = player(state).gallery!
    expect(guns.filter(g => g.spent)).toHaveLength(6)
    expect(guns.every(g => !g.spent || (g.type === 'twin' && g.spent === 2))).toBe(true)
    expect(state.metrics.playerAmmoSpent).toBe(12)
  })

  it('holds fire beyond range, without detection or radar lock and after sinking', () => {
    const rng = createRngStreams(2)
    for (const mode of ['range', 'hidden', 'visual-only', 'sunk']) {
      let state = encounter(mode === 'range' ? 9800 : 430)
      if (mode === 'hidden') state.detectedByPlayer.clear()
      if (mode === 'visual-only') state.radarLocks.clear()
      if (mode === 'sunk') state.entities.set('ship.player', { ...player(state), destroyed: true })
      for (let i = 0; i < 80; i++) state = stepGalleryDefense({ ...state, tick: i }, rng.combat)
      expect(state.metrics.playerAmmoSpent).toBe(0)
    }
  })
})
