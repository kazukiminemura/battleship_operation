import { createInitialState } from '../../src/game/data/masterdata'
import { weaponFamilies } from '../../src/game/data/weapon-branches'
import { expect, it } from 'vitest'
import { impactFamily } from '../../src/game/rendering/attack-style'
import type { BattleLayer } from '../../src/game/rendering/battle-layer'
import { EnergyImpacts } from '../../src/game/rendering/energy-impacts'
import { ImpactSparks } from '../../src/game/rendering/impact-sparks'
import type { CombatEvent } from '../../src/game/simulation/types'

const view: BattleLayer = {
  ctx: { canvas: { width: 960, height: 540 } } as CanvasRenderingContext2D,
  iso: { scale: 1, tiltFactor: .5 }, project: (x, y) => [x, y],
}
function hit(weaponId: string, tick = 0): CombatEvent {
  return { type: 'weapon.hit', tick, weaponId, position: { x: 320, y: 250, z: 0 }, targetId: 'ship.test' }
}

it('uses weapon identities independently of projectile travel style', () => {
  expect(impactFamily('weapon.gun.laser')).toBe('pulse')
  expect(impactFamily('weapon.aa.pulse-laser.ii')).toBe('pulse')
  expect(impactFamily('weapon.gun.laser.focus')).toBe('laser')
  expect(impactFamily('weapon.gun.rail.ultimate')).toBe('rail')
  expect(impactFamily('weapon.gun.gravity')).toBe('particle')
  expect(impactFamily('weapon.gun.500mm.debug')).toBeUndefined()
})

it('keeps every special impact distinct, including simultaneous lasers on the same hull', () => {
  const pool = new EnergyImpacts()
  const ids = weaponFamilies.special.groups.flatMap(group =>
    group.columns.flatMap(column => column.ids.map(id => id.slice('part.weapon.'.length))))
  const profiles = new Set()
  for (const id of ids) {
    pool.prepare(view, [hit(id)], 5, false)
    expect(pool.count, id).toBe(1)
    const profile = pool['slots'][0]!.visual
    expect(profile, id).toBeDefined()
    profiles.add(profile!.family + profile!.index)
  }
  expect(profiles.size).toBe(39)
  pool.prepare(view, [hit('weapon.gun.laser.krypton'), hit('weapon.gun.laser.krypton.ii')], 5, false)
  expect(pool.count).toBe(2)
  expect(pool['slots'][0]!.radius).toBeGreaterThan(pool['slots'][1]!.radius)
})

it('draws debris toward the gravity core before its rebound', () => {
  const pool = new EnergyImpacts()
  const sparks = new ImpactSparks()
  const event = hit('weapon.gun.gravity')
  const motion = (tick: number) => {
    pool.prepare(view, [event], tick, false, sparks)
    sparks.commit()
    const segment = sparks.mesh.geometry.getAttribute('segment')
    return (segment.getX(0) - 320) * segment.getZ(0) + (segment.getY(0) - 250) * segment.getW(0)
  }
  expect(motion(5)).toBeLessThan(0)
  expect(motion(23)).toBeGreaterThan(0)
  sparks.dispose()
})

it('bounds simultaneous impacts and sparks while retaining the wave ahead of newer pulse hits', () => {
  const pool = new EnergyImpacts()
  const sparks = new ImpactSparks()
  const events = [hit('weapon.gun.wave'), ...Array.from({ length: 90 }, () => hit('weapon.gun.laser', 1))]
  pool.prepare(view, events, 3, false, sparks)
  sparks.commit()
  expect(pool.count).toBe(24)
  expect(sparks.mesh.geometry.instanceCount).toBe(384)
  const slots = pool['slots']
  expect(slots[0]?.kind).toBe('wave')
  expect(slots.reduce((sum, h) => sum + h.light, 0)).toBeLessThanOrEqual(2.4)
  pool.prepare(view, events, 3, true, sparks)
  sparks.commit()
  expect(sparks.mesh.visible).toBe(false)
  pool.prepare(view, events, 80, false, sparks)
  expect(pool.count).toBe(0)
  sparks.dispose()
})

it('accumulates laser heat but preserves each individual pulse and each wave target', () => {
  const pool = new EnergyImpacts()
  const laser = 'weapon.secondary.research.laser'
  pool.prepare(view, [hit(laser, 0), hit(laser, 15)], 16, false)
  expect(pool.count).toBe(1)
  expect(pool['slots'][0]?.heat).toBe(1)
  pool.prepare(view, [hit('weapon.gun.laser'), hit('weapon.gun.laser', 6)], 7, false)
  expect(pool.count).toBe(2)
  const wave = hit('weapon.gun.wave')
  pool.prepare(view, [wave, { ...wave, tick: 6 }, { ...wave, targetId: 'other', tick: 6 }], 10, false)
  expect(pool.count).toBe(2)
})

it('keeps a laser burn on the turning hull without rewriting the recorded hit', () => {
  const state = createInitialState()
  const ship = state.entities.get('ship.player')
  if (ship?.kind !== 'ship') throw Error('Missing ship')
  const pool = new EnergyImpacts()
  const event = { ...hit('weapon.gun.laser.focus'), targetId: ship.id }
  ship.pos = { x: 310, y: 250, z: 0 }
  ship.angle = 0
  pool.recordBurn(event, state)
  ship.pos = { x: 350, y: 250, z: 0 }
  ship.angle = Math.PI / 2
  pool.prepare(view, [event], 21, false, undefined, state)
  expect(pool['slots'][0]).toMatchObject({ x: 350, y: 260 })
  expect(event.position).toEqual({ x: 320, y: 250, z: 0 })
})
