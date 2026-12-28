import { InstancedMesh, Matrix4, Mesh } from 'three'
import { expect, it } from 'vitest'
import { createDebugState } from '../../src/game/data/masterdata'
import type { BattleLayer } from '../../src/game/rendering/battle-layer'
import { ChaseCamera } from '../../src/game/rendering/chase-camera'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { DistantFleet } from '../../src/game/rendering/distant-fleet'
import { batchMovingGuns, disposeInstances } from '../../src/game/rendering/mount-parts'
import { FleetTraces } from '../../src/game/rendering/fleet-traces'
import { projectileWorldPoint } from '../../src/game/rendering/projectile-renderer'
import { createSearchlights } from '../../src/game/rendering/searchlights'
import { chaseHullScale, setShipScreenPose, setShipWorldPose } from '../../src/game/rendering/ship-projection'
import type { ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

const state = createDebugState('battleship', undefined, 300)
const player = state.entities.get('ship.player') as ShipEntity
const enemy = [...state.entities.values()].find((e): e is ShipEntity => e.kind === 'ship' && e.team === 'enemy')!
const project = (x: number, y: number): [number, number] => [(x - y) * .05, (x + y) * .04]

it('reuses the exercise ship launcher buffers without sharing its aim across zoom switches', () => {
  const first = createShipVisual(player, 1)
  const second = createShipVisual(player, 1)
  const tube = first.model.getObjectByName('torpedo-tube-1') as Mesh
  const copy = second.model.getObjectByName('torpedo-tube-1') as Mesh
  expect(copy).not.toBe(tube)
  expect(copy.geometry).toBe(tube.geometry)
  expect(first.weaponMounts[0]).not.toBe(second.weaponMounts[0])
})

it('preserves hull, shadow and sweeping searchlight transforms when fleets grow or switch cameras', () => {
  const fleet = new DistantFleet()
  const ships = Array.from({ length: 38 }, (_, i) => {
    const ship = { ...enemy, angle: i * .21, pos: { x: 1200 + 34 * i, y: 2500, z: 0 } }
    const visual = createShipVisual(ship, .05, undefined, true, true)
    setShipScreenPose(visual.group, ship, project, .05, 1280, 720)
    visual.searchlights = createSearchlights(visual, ship)
    visual.searchlights.aim(.05, i)
    return visual
  })
  fleet.begin()
  for (const ship of ships) fleet.addShip(ship)
  fleet.commit()
  fleet.updateMatrixWorld(true)
  const groups = fleet.children as InstancedMesh[]
  expect(groups.map(group => group.count).sort()).toEqual([38, 38, 76])
  function check(source: Mesh, index: number) {
    const batch = groups.find(group => group.geometry === source.geometry)!
    const local = new Matrix4()
    batch.getMatrixAt(index, local)
    expect(local.determinant()).toBeGreaterThan(0)
    const combined = new Matrix4().multiplyMatrices(batch.matrixWorld, local)
    combined.elements.forEach((value, i) => expect(value).toBeCloseTo(source.matrixWorld.elements[i]!, 3))
  }
  for (const index of [0, 17, 37]) {
    const visual = ships[index]!
    check(visual.model.children[0] as Mesh, index)
    check(visual.shadow, index)
    check(visual.searchlights!.lights.children[1] as Mesh, index * 2 + 1)
  }

  const next = ships[7]!
  next.searchlights!.lights.visible = next.shadow.visible = false
  setShipWorldPose(next.group, enemy)
  fleet.begin()
  fleet.addShip(next)
  fleet.commit()
  fleet.updateMatrixWorld(true)
  expect(groups.filter(group => group.visible).map(group => group.count)).toEqual([1])
  check(next.model.children[0] as Mesh, 0)
  fleet.begin()
  fleet.commit()
  expect(groups.every(group => !group.visible && !group.count)).toBe(true)
})

it('keeps every AA barrel at its own world pose while drawing a whole close battery together', () => {
  const { group, model, gallery } = createShipVisual(player, 1)
  setShipWorldPose(group, player)
  expect(gallery.length).toBe(32)
  const guns = gallery.map(m => m.pitch.children[0] as Mesh)
  const sync = batchMovingGuns(model, gallery.map(m => m.axis))!
  const batches = model.children.filter(n => n.name === 'trained-battery') as InstancedMesh[]
  expect(batches.length).toBe(4)
  for (const time of [0, 1.4]) {
    gallery.forEach(({ pitch, axis }, i) => {
      pitch.rotation.x = (time + i * .2) % 1
      axis.rotation.y = time - i * .1
    })
    sync()
    for (const batch of batches) {
      const matching = guns.filter(gun => gun.geometry === batch.geometry)
      if (!matching.length) continue
      expect(matching).toHaveLength(batch.count)
      matching.forEach((gun, i) => {
        expect(gun.visible).toBe(false)
        const pose = new Matrix4()
        batch.getMatrixAt(i, pose)
        pose.premultiply(batch.matrixWorld).elements.forEach((v, j) => {
          expect(v).toBeCloseTo(gun.matrixWorld.elements[j]!, 3)
        })
      })
    }
  }
  expect(guns.every(g => !g.visible)).toBe(true)
  disposeInstances(group)
})

it('keeps independent gun elevations on shared mid-distance batteries', () => {
  const guard = [...state.entities.values()].find((e): e is ShipEntity => e.kind === 'ship' &&
    e.templateId === 'hull.enemy.armored-guard')!
  const fleet = new DistantFleet()
  const a = createShipVisual(guard, 1, undefined, true)
  const b = createShipVisual(guard, 1, undefined, true)
  expect(a.gallery.length).toBe(32)
  const pitch = a.gallery[0]!.pitch
  pitch.rotation.x = .74
  b.gallery[0]!.pitch.rotation.x = .12
  fleet.begin()
  for (const visual of [a, b]) {
    setShipWorldPose(visual.group, guard)
    fleet.addShip(visual)
  }
  fleet.commit()
  fleet.updateMatrixWorld(true)
  const tube = pitch.children[0] as Mesh
  expect(tube.geometry.index!.count).toBeGreaterThan(0)
  const batch = (fleet.children as InstancedMesh[]).find(m => m.geometry === tube.geometry)!
  expect(batch.count).toBeGreaterThan(2)
  const pose = (i: number) => {
    const matrix = new Matrix4()
    batch.getMatrixAt(i, matrix)
    return matrix.premultiply(batch.matrixWorld)
  }
  const other = (b.gallery[0]!.pitch.children[0] as Mesh).matrixWorld
  for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) {
    expect(pose(0).elements[i]).toBeCloseTo(tube.matrixWorld.elements[i]!, 4)
    expect(pose(batch.count / 2).elements[i]).toBeCloseTo(other.elements[i]!, 4)
  }
  expect(pose(0).equals(pose(batch.count / 2))).toBe(false)
})

const gun: ProjectileEntity = {
  kind: 'projectile', id: 'a', ownerId: enemy.id, weaponId: 'weapon.gun.460mm', weaponType: 'gun',
  pos: { x: 8000, y: 4500, z: 0 }, vel: { x: 12, y: -50, z: 0 },
  maxHeight: 300, initialLifetime: 24, lifetime: 18, damage: 100, destroyed: false,
}

function layer(chase?: ChaseCamera): BattleLayer {
  const ctx = { canvas: { width: 1280, height: 720 } } as CanvasRenderingContext2D
  return { ctx, iso: { scale: .05, tiltFactor: .8 }, project, chase }
}

it('keeps close and unusual ordnance detailed and batches the same trajectories in a salvo', () => {
  const shot = new FleetTraces(false)
  const beam = { ...gun, weaponId: 'weapon.aa.pulse-laser' }
  const smoke = { ...gun, weaponId: 'weapon.aa.chaff' }
  const shots = [gun, beam, smoke]
  const view = layer()
  expect(shot.partition(view, state, shots, true)).toEqual([beam, smoke])
  const { geometry } = shot.mesh
  expect(geometry.instanceCount).toBe(1)
  const head = geometry.getAttribute('head')
  const tail = geometry.getAttribute('tail')
  const [x, y] = project(gun.pos.x, gun.pos.y)
  expect(head.getX(0)).toBeCloseTo(x - 640)
  expect(head.getY(0)).toBeCloseTo(360 - y + projectileWorldPoint(gun, .25).z * view.iso.scale)
  expect(tail.getW(0)).toBe(1)
  view.iso.scale = 1
  expect(shot.partition(view, state, shots, true)).toEqual(shots)
  expect(shot.mesh.visible).toBe(false)
  expect(shot.partition(view, state, shots, false)).toBe(shots)
  expect(geometry.instanceCount).toBe(0)
  const overflow = Array<ProjectileEntity>(1800).fill(gun)
  const detailed = shot.partition(layer(), state, overflow, true)
  expect(detailed.length).toBeGreaterThan(0)
  expect(detailed.length + geometry.instanceCount).toBe(overflow.length)
})

it('keeps the broadside detailed and accounts for foreshortening without losing the bridge', () => {
  const chase = new ChaseCamera()
  chase.follow({ ...player, angle: 0 }, 1, 1280, 720, 1)
  const { x, y } = chase.camera.position
  const ship = { ...enemy, pos: { x: x + 3300, y: -y, z: 0 }, angle: 0 }
  const scale = chase.scaleAt(ship.pos.x, ship.pos.y)
  const endOn = chaseHullScale(chase, ship, scale)
  expect(endOn).toBeCloseTo(scale * 2 / 3)
  expect(chaseHullScale(chase, { ...ship, angle: Math.PI / 2 }, scale)).toBeCloseTo(scale)
  expect(chaseHullScale(chase, ship, 4)).toBe(4)
})

it('rejects rear shells and retains large steel bodies even in dense outgoing fire', () => {
  const chase = new ChaseCamera()
  chase.follow({ ...player, angle: 0 }, 1, 1280, 720, 1)
  const { x, y } = chase.camera.position
  const pos = { x: x + 1950, y: -y, z: 0 }
  const bore = { origin: pos, direction: { x: 1, y: 0, z: 0 } }
  const heavy = { ...gun, pos, bore }
  const light = { ...heavy, weaponId: 'weapon.gun.127mm' }
  const own = { ...light, ownerId: player.id }
  const rear = { ...heavy, pos: { ...pos, x: x - 240 } }
  const shot = new FleetTraces(false)
  expect(shot.partition(layer(chase), state, [rear, heavy, light, own], true)).toEqual([heavy, own])
  expect(shot.mesh.geometry.instanceCount).toBe(1)
})

it('depth tests surface trails under hulls and skips torpedoes behind the chase camera', () => {
  const chase = new ChaseCamera()
  chase.follow(player, 1, 1280, 720, 1)
  const trail = new FleetTraces(true)
  const torpedo = { ...gun, weaponType: 'torpedo' as const, weaponId: 'weapon.torpedo.533mm' }
  const behind = { ...torpedo, pos: { x: 8000, y: 29500, z: 0 } }
  expect(trail.partition(layer(chase), state, [torpedo, behind], true)).toEqual([])
  expect(trail.mesh.material.depthTest).toBe(true)
  const geometry = trail.mesh.geometry
  expect(geometry.instanceCount).toBe(1)
  const head = geometry.getAttribute('head')
  expect(head.getZ(0)).toBeCloseTo(.94)
  expect(head.getY(0)).toBe(-torpedo.pos.y)
  trail.partition(layer(), state, [torpedo], true)
  expect(head.getZ(0)).toBe(-38)
})

it('batches distant 4K salvos in logical pixels while keeping the projected hit point', () => {
  const view = layer()
  view.ctx.canvas.width = 3840
  view.ctx.canvas.height = 2160
  view.iso.scale = .38
  const shot = new FleetTraces(false)
  expect(shot.partition(view, state, [gun], true)).toEqual([])
  const head = projectileWorldPoint(gun, .25)
  const [x, y] = project(head.x, head.y)
  const points = shot.mesh.geometry.getAttribute('head')
  expect(points.getX(0)).toBeCloseTo(x - 1920)
  expect(points.getY(0)).toBeCloseTo(1080 - y + head.z * view.iso.scale)
  view.iso.scale = .7
  expect(shot.partition(view, state, [gun], true)).toEqual([gun])
})
