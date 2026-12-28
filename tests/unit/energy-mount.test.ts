import { Box3, Mesh } from 'three'
import { expect, it } from 'vitest'
import { weaponFamilies } from '../../src/game/data/weapon-branches'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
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
