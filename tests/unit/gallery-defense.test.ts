import { describe, expect, it } from 'vitest'
import { calculateHLGStats, defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout, validateHLGDesign } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { withTurretGeometry } from '../../src/game/rendering/turret-geometry'
import { buildShip } from '../../src/game/rendering/three-ship-designer-renderer'
import { combatStep } from '../../src/game/simulation/combat'
import { stepGalleryDefense } from '../../src/game/simulation/gallery-defense'
import { createRngStreams } from '../../src/game/simulation/random'
import type { AircraftEntity, CombatState, ShipEntity } from '../../src/game/simulation/types'

const hull = HULL_CATALOG.find(h => h.templateId === 'hull.battleship.basic')!
const design = defaultHLGDesign(hull)
// Gallery batteries come with the battleship bridge and large funnel.
for (const component of design.components) {
  if (component.category === 'bridge') component.partId = 'part.bridge.bb'
  if (component.category === 'funnel') component.partId = 'part.funnel.large'
}
const layout = designLayoutFromHLG(hull, design)
const start = withTurretGeometry(createInitialState('battleship', 1, hlgDesignToLoadout(hull, design), hull.templateId, 0, undefined, layout))
const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity

function encounter(range: number) {
  const ship = { ...player(start), angle: 0, autoPilot: false, weapons: player(start).weapons.map(w => ({ ...w, autoFire: false })) }
  const plane: AircraftEntity = {
    kind: 'aircraft', id: 'plane', pos: { x: ship.pos.x + 175, y: ship.pos.y + range, z: 150 },
    vel: { x: 0, y: -8, z: 0 }, angle: -Math.PI / 2, hp: 28, maxHp: 28, team: 'enemy',
    destroyed: false, phase: 'attack', bornTick: 0, homeId: 'base',
  }
  const state: CombatState = { ...start, entities: new Map(), detectedByPlayer: new Set([plane.id]) }
  state.entities.set(ship.id, ship)
  state.entities.set(plane.id, plane)
  return state
}

describe('Yamato gallery air defence', () => {
  it('fits the starter bridge and funnel without granting battleship gallery guns', () => {
    const starter = defaultHLGDesign(hull)
    const layout = designLayoutFromHLG(hull, starter)
    const model = buildShip({ hull, armorBonus: 0, towerMount: { x: 0, y: 0 }, ...layout })
    expect(model.getObjectByName('blender-bridge')?.userData.hullKind).toBe('destroyer')
    expect(model.getObjectByName('blender-funnel')?.userData.hullKind).toBe('destroyer')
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
    let state = encounter(1150)
    const rng = createRngStreams(1)
    for (let i = 0; i < 60; i++) state = stepGalleryDefense({ ...state, tick: i }, rng.combat)
    const guns = player(state).gallery!
    expect(guns.filter(g => g.spent)).toHaveLength(6)
    expect(guns.every(g => !g.spent || (g.type === 'twin' && g.spent === 2))).toBe(true)
    expect(state.metrics.playerAmmoSpent).toBe(12)
  })

  it('holds fire beyond range, without detection and after sinking', () => {
    const rng = createRngStreams(2)
    for (const mode of ['range', 'hidden', 'sunk']) {
      let state = encounter(mode === 'range' ? 1900 : 430)
      if (mode === 'hidden') state.detectedByPlayer.clear()
      if (mode === 'sunk') state.entities.set('ship.player', { ...player(state), destroyed: true })
      for (let i = 0; i < 80; i++) state = stepGalleryDefense({ ...state, tick: i }, rng.combat)
      expect(state.metrics.playerAmmoSpent).toBe(0)
    }
  })
})
