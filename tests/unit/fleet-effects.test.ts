import { Matrix4, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createDebugState } from '../../src/game/data/masterdata'
import { BattleParticles } from '../../src/game/rendering/battle-particles'
import { BillowBatch, puff } from '../../src/game/rendering/billow-batch'
import { buildingFires } from '../../src/game/rendering/building-fires'
import { ChaseAircraft } from '../../src/game/rendering/chase-aircraft'
import { ChaseCamera } from '../../src/game/rendering/chase-camera'
import { projectileWorldPoint } from '../../src/game/rendering/projectile-renderer'
import { ShellBatch } from '../../src/game/rendering/shell-batch'
import { shower } from '../../src/game/rendering/spray-batch'
import { sortie } from '../../src/game/simulation/aircraft-launch'
import type { BuildingEntity, CombatEvent, ProjectileEntity, ShipEntity } from '../../src/game/simulation/types'

const state = { ...createDebugState(), tick: 6, mapObstacles: [] }
const player = state.entities.get('ship.player') as ShipEntity
const chase = new ChaseCamera()
chase.follow(player, state.tick, 1280, 720, 1.6)
const position = { x: player.pos.x, y: player.pos.y - 200, z: 0 }
const weaponId = 'weapon.gun.460mm'
const bore = { origin: { ...position, z: 24 }, direction: { x: 0, y: -1, z: .24 } }

it('offers the detailed shell only at the actual projectile position and tangent', () => {
  const batch = new ShellBatch()
  const shot: ProjectileEntity = {
    kind: 'projectile', id: 'shell', ownerId: player.id, weaponId, weaponType: 'gun', bore,
    launchPos: bore.origin, pos: { ...position, x: position.x + 2, y: position.y - 160 },
    vel: { x: .5, y: -40, z: 0 }, lifetime: 56, initialLifetime: 60,
    maxHeight: 400, damage: 100, destroyed: false,
  }
  batch.update(state, [shot, { ...shot, bore: undefined }, { ...shot, weaponType: 'torpedo' }], chase)
  expect(batch.modelled).toEqual(new Set([shot]))
  const matrix = new Matrix4()
  batch.mesh.getMatrixAt(0, matrix)
  const point = (t: number) => {
    const p = projectileWorldPoint(shot, t / 60)
    return new Vector3(p.x, -p.y, p.z)
  }
  expect(new Vector3().setFromMatrixPosition(matrix).distanceTo(point(4))).toBeLessThan(.002)
  const forward = new Vector3(0, 1, 0).transformDirection(matrix)
  expect(forward.dot(point(5).sub(point(3)).normalize())).toBeCloseTo(1, 6)
  batch.update(state, [shot])
  expect(batch.mesh.visible).toBe(false)
  expect(batch.modelled.size).toBe(0)
})

it('uses one depth-tested spray pass for visible salvos, leaving occluded, old or excess shots to the fallback', () => {
  const particles = new BattleParticles()
  const batch = new BillowBatch()
  const event: CombatEvent = { type: 'weapon.fired', weaponId, position, tick: 2, bores: [undefined, bore] }
  const miss: CombatEvent = { type: 'weapon.missed', weaponId, position, tick: 0 }
  const hit: CombatEvent = { type: 'weapon.hit', weaponId, position, tick: 1, targetId: player.id }
  const events = [miss, hit, event, { ...event, bores: [undefined] }, { ...event, position: { ...position, y: 28000 } }]
  batch.begin(.2, true)
  particles.update(batch, events, { ...state, weather: 'night' }, 1280, 720, chase)
  batch.commit()
  expect(particles.volumetric).toEqual(new Set([miss, hit, event]))
  expect(particles.spray.mesh.geometry.instanceCount).toBe(3)
  expect(particles.spray.mesh.material.depthTest).toBe(true)
  expect(batch.mesh.geometry.instanceCount).toBeGreaterThan(20)
  expect(batch.mesh.material.uniforms.night!.value).toBe(1)
  const centres = batch.mesh.geometry.getAttribute('originRadius')
  for (let i = 0; i < batch.mesh.geometry.instanceCount; i++) {
    expect(Number.isFinite(centres.getX(i) + centres.getY(i) + centres.getZ(i))).toBe(true)
    expect(centres.getW(i)).toBeGreaterThan(0)
  }
  const many = Array.from({ length: 80 }, (_, i) => ({ ...event, sourceId: String(i) }))
  batch.begin(.2, false)
  particles.update(batch, many, state, 1280, 720, chase)
  expect(particles.volumetric.size).toBeLessThan(many.length)
  expect(particles.volumetric.has(many.at(-1)!)).toBe(true)
  expect(particles.volumetric.has(many[0]!)).toBe(false)
  particles.update(batch, events, { ...state, tick: 160 }, 1280, 720, chase)
  expect(particles.volumetric.size).toBe(0)
  particles.update(batch, events, state, 1280, 720)
  expect(particles.spray.mesh.visible).toBe(false)
})

it('reserves bounded instanced rail columns before ordinary spray and leaves wave fronts on the surface', () => {
  const particles = new BattleParticles()
  const batch = new BillowBatch()
  const miss: CombatEvent = { type: 'weapon.missed', weaponId, position, tick: 0 }
  const wave: CombatEvent = { ...miss, weaponId: 'weapon.gun.wave' }
  const rails = Array.from({ length: 20 }, () => ({ ...miss, weaponId: 'weapon.gun.rail.ultimate' }))
  const ordinary = Array.from({ length: 50 }, () => ({ ...miss }))
  batch.begin(.2, false)
  particles.update(batch, [wave, ...rails, ...ordinary], state, 1280, 720, chase)
  const spray = particles.spray.mesh.geometry
  expect(spray.instanceCount).toBe(28)
  expect(spray.getAttribute('flight').getX(0)).toBe(shower.rail)
  expect(spray.getAttribute('flight').getX(12)).toBe(shower.water)
  expect(particles.volumetric.has(wave)).toBe(false)
  const buffer = spray.getAttribute('flight')
  batch.begin(.2, false)
  particles.update(batch, [wave], state, 1280, 720, chase)
  expect(spray.instanceCount).toBe(0)
  expect(spray.getAttribute('flight')).toBe(buffer)
})

it('only throws up water and beam steam over the sea, without stopping the beam on land', () => {
  const particles = new BattleParticles()
  const batch = new BillowBatch()
  const miss: CombatEvent = { type: 'weapon.missed', weaponId, position, tick: 0 }
  const ray = { start: position, end: { ...position, y: position.y - 1800 }, age: 2 }
  const island = { id: 'island', x: position.x, y: position.y, rx: 600, ry: 600 }
  batch.begin(.2, false)
  particles.update(batch, [miss], { ...state, mapObstacles: [island] }, 1280, 720, chase, ray)
  batch.commit()
  expect(particles.volumetric.size).toBe(0)
  const { geometry } = batch.mesh
  expect(geometry.instanceCount).toBeGreaterThan(0)
  const anchors = geometry.getAttribute('originRadius')
  for (let i = 0; i < geometry.instanceCount; i++) {
    expect(geometry.getAttribute('plume').getX(i)).toBe(puff.steam)
    expect(Math.hypot(anchors.getX(i) - island.x, -anchors.getY(i) - island.y)).toBeGreaterThanOrEqual(600)
  }
})

it('pins fire to the damaged section of a north-south runway and clears it on a camera switch', () => {
  const base: BuildingEntity = {
    kind: 'building', id: 'base', team: 'enemy', templateId: 'building.airfield.ns', pos: position,
    radius: 160, hp: 40, maxHp: 100, destroyed: false, runwayHits: [{ along: 251, across: 15, tick: 4 }],
  }
  const batch = new BillowBatch()
  const drawn = new Set<string>()
  batch.begin(.2, false)
  buildingFires(batch, [base], .2, chase, drawn)
  batch.commit()
  expect(drawn.has(base.id)).toBe(true)
  const { geometry } = batch.mesh
  const anchor = geometry.getAttribute('originRadius')
  const types = geometry.getAttribute('plume')
  const fires = Array.from({ length: geometry.instanceCount }, (_, i) => i).filter(i => types.getX(i) === puff.fire)
  expect(fires.length).toBeGreaterThan(0)
  for (const i of fires) {
    expect(Math.abs(anchor.getX(i) - (position.x + 15))).toBeLessThan(12)
    expect(Math.abs(-anchor.getY(i) - (position.y + 251))).toBeLessThan(12)
  }
  buildingFires(batch, [base], .2, undefined, drawn)
  expect(drawn.size).toBe(0)
})

it('orients chase aircraft in the ship scene and removes models behind the camera or after a crash', () => {
  const launch = sortie('a', 'base', 0, position.x, position.y, -.75, 'torpedo')
  const plane = { ...launch, phase: 'attack' as const, pos: { ...position, z: 150 } }
  const scene = new ChaseAircraft()
  scene.update([launch], state, chase)
  const frame = scene.getObjectByName('torpedo')!
  const start = frame.getWorldPosition(new Vector3())
  expect(start.z).toBeGreaterThan(20)
  scene.update([plane], state, chase)
  expect(frame.getWorldPosition(new Vector3()).z).toBeCloseTo(150)
  const nose = new Vector3(0, 0, -1).transformDirection(frame.matrixWorld)
  expect(nose.x).toBeCloseTo(Math.cos(plane.angle))
  expect(nose.y).toBeCloseTo(-Math.sin(plane.angle))
  scene.update([{ ...plane, phase: 'crashing', crashTick: 4 }], state, chase)
  expect(frame.rotation.z).toBeCloseTo(.32)
  scene.update([{ ...plane, phase: 'crashed' }], state, chase)
  expect(scene.children).toHaveLength(0)
  scene.update([{ ...plane, pos: { ...position, y: 31000 } }], state, chase)
  expect(scene.children).toHaveLength(0)
})
