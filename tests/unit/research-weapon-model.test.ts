import { Box3, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { equipmentTrees } from '../../src/designer/equipment-catalog'
import { weaponFromPart } from '../../src/designer/gun-clearance'
import { weaponMount } from '../../src/game/rendering/weapon-model'

it('builds a finite, three-dimensional mount for every research weapon including locked parts', () => {
  const weapons = equipmentTrees.flatMap(tree => tree.nodes.flatMap(node => node.parts)).filter(p => p.type)
  expect(weapons.length).toBeGreaterThan(300)
  for (const part of weapons) {
    const weapon = weaponFromPart(part)
    expect(weapon.id).toBe(part.partId.slice('part.weapon.'.length))
    expect(weapon.barrels).toBe(part.barrels)
    const { mount } = weaponMount(weapon)
    const size = new Box3().setFromObject(mount, true).getSize(new Vector3())
    expect(size.toArray().every(v => Number.isFinite(v) && v > 0), part.partId).toBe(true)
  }
})
