import { describe, expect, it, vi } from 'vitest'
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from 'three'
import { createInitialState } from '../../src/game/data/masterdata'
import { HullDamageLog, HullScars, type Scar } from '../../src/game/rendering/hull-damage'
import { ShipBreakup, fractureAt } from '../../src/game/rendering/ship-breakup'
import { shipContactDimensions } from '../../src/game/simulation/ship-contact'
import { deckFires } from '../../src/game/rendering/ship-fires'
import { BillowBatch, puff } from '../../src/game/rendering/billow-batch'

function hull() {
  const model = new Group()
  model.userData = { waterlineLength: 10, waterlineBeam: 2 }
  const shell = new Mesh(new BoxGeometry(10, .8, 2), new MeshStandardMaterial())
  model.add(shell)
  return { model, shell }
}

function fixture() {
  const state = createInitialState('battleship')
  const ship = state.entities.get('ship.player')
  if (ship?.kind !== 'ship') throw new Error('No player ship')
  ship.angle = Math.PI / 2
  ship.hp = ship.maxHp / 4
  const damage = new HullDamageLog()
  const { length, beam } = shipContactDimensions(ship)
  const hit = (along: number, side: number, loss: number) => {
    const tick = ++state.tick
    const position = { x: ship.pos.x - side * beam, y: ship.pos.y + along * length, z: 0 }
    const targetId = ship.id
    state.eventLog = [
      { tick, type: 'weapon.hit', targetId, position, damage: 8000 },
      { tick, type: 'damage.taken', targetId, damage: loss },
    ]
    damage.record(state)
  }
  return { ship, state, damage, hit }
}

describe('local impact history', () => {
  it('uses actual armour loss and keeps a deck station and side through a turn', () => {
    const { ship, damage, state, hit } = fixture()
    hit(.12, .1, 0)
    expect(damage.marks(ship)).toBeUndefined()
    hit(.12, .1, 80)
    hit(-.33, -.53, 120)
    const marks = damage.marks(ship)!
    expect(marks[0]!.along).toBeCloseTo(.12)
    expect(marks[0]!.across).toBeCloseTo(.1)
    expect(marks[1]!.side).toBe(-1)
    ship.pos.x += 630
    ship.angle = 0
    damage.record(state)
    expect(marks).toHaveLength(2)
    expect(marks[1]!.along).toBeCloseTo(-.33)
    damage.record({ ...state, tick: 0, eventLog: [] })
    expect(damage.marks(ship)).toBeUndefined()
  })

  it('merges repeat hits, bounds history and respects detection', () => {
    const { ship, damage, state, hit } = fixture()
    ship.team = 'enemy'
    state.detectedByPlayer.delete(ship.id)
    hit(.2, .5, 99)
    expect(damage.marks(ship)).toBeUndefined()
    state.detectedByPlayer.add(ship.id)
    for (let i = 1; i <= 10; i++) hit(.2, .5, i)
    expect(damage.marks(ship)).toHaveLength(1)
    for (let i = 0; i < 12; i++) hit(.06 * i - .37, 0, i + 100)
    expect(damage.marks(ship)).toHaveLength(6)
    expect(damage.marks(ship)!.at(-1)!.tick).toBe(state.tick)
  })
})

it('marks the hull locally, reuses the decal, and frees only the private projection', () => {
  const { model, shell } = hull()
  const shared = shell.geometry
  const before = shared.getAttribute('position').array.slice()
  const scars = new HullScars(model)
  const mark: Scar = { along: .12, side: 1, across: .33, size: .36, tick: 9 }
  scars.sync([mark])
  const plate = model.getObjectByName('torn-plating') as Mesh
  expect(plate.geometry.getAttribute('position').count).toBeGreaterThan(6)
  const release = vi.spyOn(plate.geometry, 'dispose')
  scars.sync([mark])
  expect(model.getObjectByName('torn-plating')).toBe(plate)
  scars.sync([])
  expect(release).toHaveBeenCalledOnce()
  expect(model.children).toEqual([shell])
  expect(shared.getAttribute('position').array).toEqual(before)
})

it('breaks the same hull at the magazine and restores it on a rewind without releasing shared geometry', () => {
  const { model, shell } = hull()
  const mount = new InstancedMesh(shell.geometry, shell.material, 1)
  mount.setMatrixAt(0, new Matrix4().makeTranslation(-2.8, .8, 0))
  const hidden = new Group()
  hidden.visible = false
  model.add(mount, hidden)
  const dispose = vi.spyOn(shell.geometry, 'dispose')
  const wreck = new ShipBreakup(model, true, false)
  const bow = model.getObjectByName('fractured-bow')!
  const stern = model.getObjectByName('fractured-stern')!
  const shards = model.getObjectByName('ejected-armour') as InstancedMesh
  wreck.update(fractureAt)
  expect(bow.position.x).toBeCloseTo(stern.position.x)
  expect(shell.visible).toBe(false)
  expect((bow.children[0] as Mesh).geometry).toBe(shell.geometry)
  wreck.update(.54)
  expect(bow.position.x).toBeGreaterThan(stern.position.x)
  expect(bow.rotation.z * stern.rotation.z).toBeLessThan(0)
  expect(shards.count).toBeGreaterThan(0)
  expect(shards.instanceMatrix.array.every(Number.isFinite)).toBe(true)
  wreck.update(1)
  expect(shards.count).toBe(0)
  expect(stern.position.y).toBeLessThan(-5)
  wreck.dispose()
  expect(model.children).toEqual([shell, mount, hidden])
  expect(hidden.visible).toBe(false)
  expect(shell.visible && mount.visible).toBe(true)
  expect(dispose).not.toHaveBeenCalled()
})

it('renders moving fires within one bounded buffer, reset every frame', () => {
  const { ship, hit, damage } = fixture()
  const { model } = hull()
  const batch = new BillowBatch()
  hit(.35, .1, 400)
  batch.begin(1, false)
  expect(deckFires(batch, model, ship, damage.marks(ship), 1, true)).toBe(true)
  batch.commit()
  const origin = batch.mesh.geometry.getAttribute('originRadius')
  const geometry = batch.mesh.geometry
  const kind = geometry.getAttribute('plume')
  const nearCount = geometry.instanceCount
  const indices = Array.from({ length: nearCount }, (_, i) => i)
  expect(indices.some(i => kind.getX(i) === puff.deckFlame)).toBe(true)
  const embers = indices.filter(i => kind.getX(i) === puff.ember)
  expect(embers.length).toBeGreaterThan(0)
  expect(embers.every(i => origin.getW(i) < .05)).toBe(true)
  const initial = origin.getX(0)
  batch.begin(1, false)
  model.position.x += 200
  deckFires(batch, model, ship, damage.marks(ship), 1, true)
  expect(origin.getX(0) - initial).toBeCloseTo(200)
  for (let i = 0; i < 5000; i++) batch.add(puff.fire, i, 0, 0, 1, 0, .9)
  batch.commit()
  expect(batch.mesh.geometry.instanceCount).toBe(origin.count)
  batch.begin(1, false)
  deckFires(batch, model, ship, damage.marks(ship), 1, true, 110)
  batch.commit()
  expect(geometry.instanceCount).toBeLessThan(nearCount)
  batch.begin(0, true)
  ship.destroyed = true
  expect(deckFires(batch, model, ship, undefined, 0, true)).toBe(false)
  batch.commit()
  expect(batch.mesh.visible).toBe(false)
  expect(batch.mesh.geometry.instanceCount).toBe(0)
})
