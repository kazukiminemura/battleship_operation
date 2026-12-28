import { Box3, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Points, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { airfieldPoint, airfieldSites } from '../../src/game/data/airfield'
import { createInitialState } from '../../src/game/data/masterdata'
import { fuelTank, isPortSite } from '../../src/game/data/port'
import { ChaseTerrain } from '../../src/game/rendering/chase-terrain'
import { hangarRoof, runwayLights } from '../../src/game/rendering/facility-layout'
import { destructionScars } from '../../src/game/rendering/runway-damage'
import type { BuildingEntity } from '../../src/game/simulation/types'

it('batches port hardware by type, removes only the lost tanks and retains crane visibility at range', () => {
  const state = createInitialState('battleship', 36)
  const port = state.mapObstacles.find(o => o.port)!
  const facilities = [...state.entities.values()].filter((e): e is BuildingEntity => e.kind === 'building' && isPortSite(e))
  const first = facilities.find(s => s.templateId === fuelTank)!
  const camera = new PerspectiveCamera()
  camera.position.set(port.x, -port.y - 1100, 140)
  const terrain = new ChaseTerrain()
  terrain.update([port], facilities, 0, camera)
  const tanks = terrain.group.getObjectByName('detail-tank') as InstancedMesh
  const sheds = terrain.group.getObjectByName('detail-warehouse') as InstancedMesh
  const yard = terrain.group.getObjectByName('detail-yard')!
  const cranes = terrain.group.getObjectByName('detail-quay')!
  expect([tanks.count, sheds.count]).toEqual([10, 8])
  const version = tanks.instanceMatrix.version
  terrain.update([port], facilities, 1, camera)
  expect(tanks.instanceMatrix.version).toBe(version)
  const hit = facilities.map(s => s === first ? { ...s, destroyed: true, hp: 0 } : s)
  terrain.update([port], hit, 2, camera)
  expect([tanks.count, sheds.count]).toEqual([9, 8])
  const remnant = terrain.group.getObjectByName(first.id)!
  const shell = new Box3().setFromObject(remnant)
  expect(shell.max.z).toBeGreaterThan(30)
  expect(shell.max.z).toBeLessThan(78)
  camera.position.y -= 4200
  terrain.update([port], hit, 3, camera)
  expect(yard.visible).toBe(false)
  expect(tanks.parent?.visible).toBe(false)
  expect(cranes.visible).toBe(true)
  camera.position.y += 4200
  terrain.update([port], [], 4, camera)
  expect(tanks.count + sheds.count).toBe(0)
  terrain.clear()
})

it.each(['building.airfield.base', 'building.airfield.ns'])('aligns lights, impacts and ruins on %s', templateId => {
  const terrain = new ChaseTerrain()
  const camera = new PerspectiveCamera()
  const site: BuildingEntity = {
    id: 'airfield', templateId, kind: 'building', team: 'enemy',
    hp: 300, maxHp: 300, radius: 50, pos: { x: 400, y: 600, z: 0 }, destroyed: false,
  }
  terrain.update([], [site], 0, camera)
  const original = terrain.group.getObjectByName('airfield') as Mesh
  const lights = original.getObjectByName('site-beacons') as Points
  const scars = original.getObjectByName('runway-scars') as InstancedMesh
  expect(new Set(airfieldSites.filter(s => s.kind === 'hangar').map(s => hangarRoof(s.x))).size).toBe(3)
  expect(lights.geometry.getAttribute('position').count).toBe(runwayLights.length)
  expect(scars.visible).toBe(false)
  const hits = Array.from({ length: 17 }, (_, i) => ({ along: 30 * i, across: -18, tick: i }))
  const hit = { ...site, runwayHits: hits }
  terrain.update([], [hit], 17, camera)
  expect(terrain.group.getObjectByName('airfield')).toBe(original)
  expect(scars.count).toBe(16)
  const pose = new Matrix4()
  scars.getMatrixAt(0, pose)
  const ground = scars.localToWorld(new Vector3().setFromMatrixPosition(pose))
  const [x, y] = airfieldPoint(site, 30, -18)
  expect(ground.x).toBeCloseTo(x)
  expect(ground.y).toBeCloseTo(-y)
  expect(ground.z).toBeGreaterThan(20)
  const release = vi.spyOn(scars, 'dispose')
  terrain.update([], [{ ...hit, hp: 0, destroyed: true }], 18, camera)
  expect(release).toHaveBeenCalledOnce()
  expect(terrain.group.getObjectByName('site-beacons')).toBeUndefined()
  expect(terrain.group.getObjectByName('detail-airfield')).toBeUndefined()
  expect((terrain.group.getObjectByName('runway-scars') as InstancedMesh).count).toBe(16 + destructionScars.length)
  const debris = new Box3().setFromObject(terrain.group.getObjectByName('airfield')!)
  expect(debris.max.z).toBeGreaterThan(35)
  expect(debris.max.z).toBeLessThan(70)
  terrain.clear()
})

it('preserves terrain and trees when an unrelated island changes visibility', () => {
  const terrain = new ChaseTerrain()
  const camera = new PerspectiveCamera()
  camera.position.set(0, -1900, 135)
  camera.up.set(0, 0, 1)
  camera.lookAt(0, 0, 0)
  const islands = [
    { id: 'here', x: 0, y: 0, rx: 1800, ry: 1400 },
    { id: 'there', x: 8200, y: 4400, rx: 1600, ry: 1100 },
  ]
  const site: BuildingEntity = {
    id: 'remote', templateId: 'building.radar.tower', kind: 'building', team: 'enemy',
    hp: 100, maxHp: 100, radius: 50, pos: { x: 8200, y: 4400, z: 0 }, destroyed: false,
  }
  terrain.update(islands, [], 1, camera)
  const land = terrain.group.getObjectByName('here') as Mesh
  const trees = land.getObjectByName('pine-groves') as InstancedMesh
  const normals = vi.spyOn(land.geometry, 'computeVertexNormals')
  const version = trees.instanceMatrix.version
  terrain.update(islands, [site], 2, camera)
  terrain.update(islands, [], 3, camera)
  expect(normals).not.toHaveBeenCalled()
  expect(trees.instanceMatrix.version).toBe(version)
  terrain.clear()
})
