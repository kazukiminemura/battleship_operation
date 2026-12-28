import { Vector3, Box3, Mesh } from 'three'
import { expect, it } from 'vitest'
import { forwardBattery, weaponFamilies } from '../../src/game/data/weapon-branches'
import { WAVE_CANNON_ID } from '../../src/game/data/extended-weapons'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { HLG_PART_BY_ID } from '../../src/designer/hlg-parts'
import { metricArmament, MODEL_UNITS_PER_METRE } from '../../src/game/rendering/metric-armament'
import { createDebugState } from '../../src/game/data/masterdata'
import { createShipVisual } from '../../src/game/rendering/combat-ship-visual'
import { gunPitchAxis } from '../../src/game/rendering/gun-pitch'
import { setShipWorldPose } from '../../src/game/rendering/ship-projection'
import { updateWeaponTraverse } from '../../src/game/rendering/ship-turret-traverse'
import { measureTurrets } from '../../src/game/rendering/turret-geometry'
import { visualMuzzles } from '../../src/game/simulation/turret-traverse'
import type { ShipEntity } from '../../src/game/simulation/types'
import { specialVisual } from '../../src/game/rendering/special-visuals'
import { energyMount } from '../../src/game/rendering/energy-mount'

it('recognizes the rail and optical families, including research and AA variants', () => {
  for (const { id, name } of WEAPON_SHOP) {
    const kind = name.includes('レール') ? 'rail' : name.includes('レーザー') ? 'laser' : name.includes('ビーム') ? 'beam' : null
    if (kind) expect(energyMount(id, 1)?.model.getObjectByName('energy-' + kind), id).toBeDefined()
  }
  expect(energyMount('weapon.gun.500mm.debug', 3)).toBeUndefined()
  expect(energyMount('weapon.torpedo.photon', 2)).toBeUndefined()
})

it.each(['railgun', 'laser', 'beam.plasma'])('keeps %s apertures separate, symmetric, and facing forward', id => {
  for (const count of [1, 2, 3, 7]) {
    const { model } = energyMount('weapon.gun.' + id, count)!
    model.updateMatrixWorld(true)
    const housing = new Box3().setFromObject(model.getObjectByName('gun-turret-housing')!, true)
    expect(housing.min.y).toBeCloseTo(0)
    const channels = Array.from({ length: count }, (_, i) =>
      new Box3().setFromObject(model.getObjectByName('gun-barrel-' + (i + 1))!, true))
    expect(channels[0]!.min.x).toBeCloseTo(-channels.at(-1)!.max.x)
    channels.forEach((box, i) => {
      expect(box.min.z).toBeLessThan(housing.min.z)
      if (i) expect(box.min.x).toBeGreaterThan(channels[i - 1]!.max.x)
    })
    expect(model.getObjectByName('gun-barrel-' + (count + 1))).toBeUndefined()
    model.traverse(node => {
      if (node instanceof Mesh) expect(node.material.color.isColor).toBe(true)
    })
  }
})

it('enlarges successive research mounts while retaining the original firing envelopes', () => {
  const ids = new Set<string>()
  for (const { columns } of weaponFamilies.special.groups) {
    for (const branch of columns) {
      let width = 0
      for (const part of branch.ids) {
        const id = part.slice('part.weapon.'.length)
        ids.add(id)
        const cosmetic = energyMount(id, 1)!
        expect(cosmetic.width, id).toBeGreaterThan(width)
        width = cosmetic.width
        const nominal = energyMount(id, 1, true)!
        expect(nominal.model.getObjectByName('gun-barrel-2'), id).toBeUndefined()
        expect(nominal.model.userData.researchSize, id).toBeUndefined()
        const channels = branch.key === 'LB' || id === 'weapon.aa.pulse-laser.ii' ? 2 : 1
        expect(cosmetic.model.getObjectByName('gun-barrel-' + channels), id).toBeDefined()
        expect(cosmetic.model.getObjectByName('gun-barrel-' + (channels + 1)), id).toBeUndefined()
      }
    }
  }
  expect(ids.size).toBe(39)
  const bounds = (id: string, clearance: boolean) => new Box3().setFromObject(energyMount(id, 1, clearance)!.model, true)
  expect(bounds('weapon.gun.laser.band4', true)).toEqual(bounds('weapon.gun.laser', true))
  expect(bounds('weapon.gun.laser.band4', false).min.z).toBeLessThan(bounds('weapon.gun.laser', false).min.z)
})

const footprint = (id: string) => HLG_PART_BY_ID['part.weapon.' + id]!.footprint

it('sizes 25 forward batteries against the 80 cm gun', () => {
  const reference = 'weapon.gun.800mm.super'
  const width = metricArmament(reference, 1)!.width
  const batteries = WEAPON_SHOP.filter(({ id }) => forwardBattery(id) && id !== WAVE_CANNON_ID)
  expect(batteries).toHaveLength(25)
  for (const { id } of batteries) {
    expect(footprint(id), id).toEqual(footprint(reference))
    expect(Math.abs(energyMount(id, 1)!.width / width - 1), id).toBeLessThan(.1)
  }
})

it('keeps the 34 × 90 m wave cannon larger than the longest 100 cm gun', () => {
  const size = (id: string) => new Box3().setFromObject(metricArmament(id, 1)!.model, true)
    .getSize(new Vector3()).divideScalar(MODEL_UNITS_PER_METRE)
  const wave = size(WAVE_CANNON_ID)
  expect(metricArmament(WAVE_CANNON_ID, 1)!.width / MODEL_UNITS_PER_METRE).toBeCloseTo(34)
  expect(wave.z).toBeCloseTo(90)
  const gun = size('weapon.gun.1000mm.l65')
  expect(wave.x).toBeGreaterThan(gun.x)
  expect(wave.z).toBeGreaterThan(gun.z)
  expect(footprint(WAVE_CANNON_ID).w).toBeGreaterThan(footprint('weapon.gun.1000mm.hyper').w)
})

it('places each flash on the visible barrel face across all 39 kits after yaw and pitch', () => {
  const ship = createDebugState().entities.get('ship.player') as ShipEntity
  ship.angle = .83
  ship.weapons = WEAPON_SHOP.filter(w => specialVisual(w.id)).map(({ id, type }) => ({
    ...ship.weapons[0]!, id, type, mounts: [{ mount: { x: .12, y: -.5 }, barrels: 1, mountHeight: 4 }],
  }))
  const mounts = measureTurrets(ship)
  expect(mounts).toHaveLength(39)
  ship.traverse = { mounts, orders: [] }
  for (const t of mounts) { t.yaw += .17; t.pitch = .12 }
  const visual = createShipVisual(ship, 1)
  setShipWorldPose(visual.group, ship)
  updateWeaponTraverse(visual.weaponMounts, ship)
  visual.group.updateMatrixWorld(true)
  for (const turret of mounts) {
    const id = ship.weapons[turret.slot]!.id
    const axis = gunPitchAxis(visual.weaponMounts[turret.visual]!)!
    const tips = visualMuzzles(ship, turret)!
    expect(tips, id).toHaveLength(axis.children.length)
    for (const [index, tip] of tips.entries()) {
      const tube = axis.children[index]!
      const local = tube.worldToLocal(new Vector3(tip.x, -tip.y, tip.z))
      const front = new Box3().setFromObject(tube.clone(), true)
      expect(local.z * tube.scale.z + tube.position.z, id).toBeCloseTo(front.min.z, 5)
      expect(local.x, id).toBeCloseTo(0, 5)
      expect(Number.isFinite(local.y), id).toBe(true)
    }
  }
})
