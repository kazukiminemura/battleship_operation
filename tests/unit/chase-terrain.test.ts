import { Box3, Mesh, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { airfield } from '../../src/game/data/airfield'
import { createInitialState } from '../../src/game/data/masterdata'
import { ChaseTerrain } from '../../src/game/rendering/chase-terrain'
import type { BuildingEntity, MapObstacle } from '../../src/game/simulation/types'

const island: MapObstacle = { id: 'coast', x: 600, y: 600, rx: 600, ry: 600 }
const building: BuildingEntity = {
  id: 'site', kind: 'building', pos: { x: 600, y: 600, z: 0 }, templateId: 'building.radar.tower',
  team: 'enemy', hp: 90, maxHp: 100, destroyed: false, radius: 40,
}

function elevation(scene: ChaseTerrain, x: number, y: number) {
  scene.group.updateMatrixWorld()
  const ray = new Raycaster(new Vector3(x, -y, 500), new Vector3(0, 0, -1))
  return ray.intersectObject(scene.group)[0]?.point.z
}

it('shows radar fittings only nearby and shares the shadow-casting base across distances', () => {
  const terrain = new ChaseTerrain()
  const camera = new PerspectiveCamera()
  camera.position.set(600, -600, 180)
  terrain.update([island], [building], 0, camera)
  const site = terrain.group.getObjectByName(building.id) as Mesh
  expect(site.material).toMatchObject({ bumpMap: expect.anything(), roughnessMap: expect.anything() })
  expect(site.castShadow && site.receiveShadow).toBe(true)
  expect(site.children[0]?.visible).toBe(true)
  expect(terrain.nearShore(camera.position)).toBe(true)
  camera.position.x += 9000
  terrain.update([island], [building], 1, camera)
  expect(terrain.group.getObjectByName(building.id)).toBe(site)
  expect(site.children[0]?.visible).toBe(false)
  expect(terrain.nearShore(camera.position)).toBe(false)
  terrain.clear()
})

it('keeps a concave bay navigable and the coast low along the waterline', () => {
  const terrain = new ChaseTerrain()
  const points = [[0, 0], [1200, 0], [1200, 1200], [800, 1200], [800, 400],
    [400, 400], [400, 1200], [0, 1200]].map(([x, y]) => ({ x: x!, y: y! }))
  terrain.update([{ ...island, points }], [], 0)
  expect(elevation(terrain, 610, 950)).toBeUndefined()
  expect(elevation(terrain, 615, 204)).toBeGreaterThan(0)
  expect(elevation(terrain, 3, 715)).toBeLessThan(1)
  const bounds = new Box3().setFromObject(terrain.group)
  expect(bounds.min.toArray()).toEqual([0, -1200, 0])
  expect(bounds.max.z).toBeLessThan(130)
  terrain.clear()
})

it('follows all three pier lengths and gaps at the campaign port offset', () => {
  const port = createInitialState('destroyer').mapObstacles.find(o => o.port)!
  const terrain = new ChaseTerrain()
  terrain.update([port], [], 1)
  for (const dx of [-625, 0, 625]) {
    const end = dx ? 610 : 500
    expect(elevation(terrain, port.x + dx, port.y + end - 20)).toBeGreaterThan(0)
    expect(elevation(terrain, port.x + dx, port.y + end + 20)).toBeUndefined()
  }
  expect(elevation(terrain, port.x + 310, port.y + 390)).toBeUndefined()
  const bounds = new Box3().setFromObject(terrain.group)
  expect(bounds.min.y).toBe(-port.y - 610)
  expect(bounds.max.y).toBe(-port.y + 540)
  terrain.clear()
})

it('reuses terrain and visible facilities, replaces ruins and restores the land on loss of sight', () => {
  const terrain = new ChaseTerrain()
  terrain.update([island], [], 0)
  const before = elevation(terrain, 601, 600)!
  const hill = terrain.group.getObjectByName(island.id) as Mesh
  const disposeLand = vi.spyOn(hill.geometry, 'dispose')
  terrain.update([island], [building, { ...building, id: 'hidden', templateId: 'building.enemy.seabed' }], 1)
  const radar = terrain.group.getObjectByName(building.id) as Mesh
  expect(terrain.group.getObjectByName('hidden')).toBeUndefined()
  expect(radar.position.toArray()).toEqual([600, -600, 0])
  const disposeRadar = vi.spyOn(radar.geometry, 'dispose')
  terrain.update([{ ...island }], [{ ...building, hp: 30 }], 2)
  expect(terrain.group.getObjectByName(building.id)).toBe(radar)
  const intact = elevation(terrain, 601, 600)!
  terrain.update([island], [{ ...building, destroyed: true }], 3)
  expect(disposeRadar).toHaveBeenCalledOnce()
  expect(elevation(terrain, 601, 600)).toBeLessThan(intact)
  terrain.update([island], [], 4)
  expect(terrain.group.children).toEqual([hill])
  expect(elevation(terrain, 601, 600)).toBeCloseTo(before)
  terrain.update([{ ...island, x: 2000 }], [], 5)
  expect(disposeLand).toHaveBeenCalledOnce()
  expect(elevation(terrain, 601, 600)).toBeUndefined()
  terrain.clear()
  expect(terrain.group.children).toHaveLength(0)
})

it('turns the north-south runway and apron together and keeps submerged sites hidden', () => {
  const terrain = new ChaseTerrain()
  terrain.update([], [{ ...building, templateId: 'building.airfield.ns' },
    { ...building, id: 'submerged', pos: { ...building.pos, z: -10 } }], 0)
  expect(terrain.group.children).toHaveLength(1)
  expect(elevation(terrain, 600, 600 + airfield.runway * .49)).toBeDefined()
  expect(elevation(terrain, 600 + airfield.runway * .49, 600)).toBeUndefined()
  expect(elevation(terrain, 600 + airfield.row, 600)).toBeGreaterThan(50)
  terrain.clear()
})
