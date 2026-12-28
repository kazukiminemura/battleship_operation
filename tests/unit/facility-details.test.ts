import { Box3, MeshStandardMaterial } from 'three'
import { afterEach, expect, it } from 'vitest'
import { fuelTank, warehouse } from '../../src/game/data/port'
import { disposeFacilityDetails, facilityDetails, quayDetails } from '../../src/game/rendering/facility-details'
import type { BuildingEntity } from '../../src/game/simulation/types'

function facility(templateId: string): BuildingEntity {
  return { id: 'site', templateId, kind: 'building', team: 'enemy', hp: 50, maxHp: 50, radius: 50,
    pos: { x: 800, y: 400, z: 0 }, destroyed: false }
}

afterEach(disposeFacilityDetails)

it('mounts both portal cranes on the outer piers as one static batch', () => {
  const cranes = quayDetails(10)
  const bounds = new Box3().setFromObject(cranes)
  expect(bounds.min.z).toBeCloseTo(10)
  expect(bounds.max.z).toBeGreaterThan(160)
  expect(bounds.min.y).toBeGreaterThan(-610)
  expect(bounds.max.y).toBeLessThan(-360)
  const p = cranes.geometry.getAttribute('position')
  const wheels = new Set<number>()
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) === 0) wheels.add(Math.sign(p.getX(i)))
  }
  expect(wheels).toEqual(new Set([-1, 1]))
  expect(cranes.children).toHaveLength(0)
})

it('shares PBR geometry per type, with no additional batch for ruined or submerged sites', () => {
  for (const id of [warehouse, fuelTank, 'building.command.bunker', 'building.radar.tower', 'building.battery',
    'building.supply.depot', 'building.airfield.base', 'building.airfield.ns']) {
    const site = facility(id)
    const a = facilityDetails(site, 20)!
    const b = facilityDetails(site, 10)!
    expect(a.geometry).toBe(b.geometry)
    expect(a.material).toBeInstanceOf(MeshStandardMaterial)
    expect(a.material).toBe(b.material)
    expect(a.position.z - b.position.z).toBe(10)
    expect(a.geometry.getAttribute('position').count).toBe(a.geometry.getAttribute('color').count)
    expect(a.geometry.boundingSphere?.radius).toBeGreaterThan(0)
    expect(a.geometry.index!.count / 3).toBeLessThan(6000)
    expect(facilityDetails({ ...site, destroyed: true }, 20)).toBeUndefined()
    expect(facilityDetails({ ...site, pos: { ...site.pos, z: -1 } }, 20)).toBeUndefined()
  }
})
