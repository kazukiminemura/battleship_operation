import { Box3, Mesh } from 'three'
import { expect, it } from 'vitest'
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
