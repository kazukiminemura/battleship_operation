import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { MODEL_UNITS_PER_METRE } from '../../src/game/data/ship-dimensions'
import { torpedoBore, torpedoMount } from '../../src/game/rendering/torpedo-mount'

describe('trainable torpedo banks', () => {
  it('matches all torpedoes but leaves mines and depth charges to their dedicated models', () => {
    for (const { id, type } of WEAPON_SHOP) {
      if (type !== 'torpedo' || id.includes('.mine.') || id.includes('.depth')) {
        expect(torpedoMount(id, 2), id).toBeUndefined()
      } else {
        expect(torpedoBore(id), id).toBe(Number(id.match(/(\d+)mm/)?.[1] ?? 610))
      }
    }
  })

  it.each([324, 533, 610, 1000])('keeps %i mm tubes parallel and centred as the bank grows', mm => {
    const scale = MODEL_UNITS_PER_METRE * mm / 610
    let previous = 0
    for (let n = 1; n <= 5; n++) {
      const { model, width } = torpedoMount('weapon.torpedo.' + mm + 'mm.guided', n)!
      const bounds = new THREE.Box3().setFromObject(model, true)
      expect(bounds.max.x - bounds.min.x).toBeCloseTo(width, 5)
      expect(width).toBeGreaterThan(previous)
      previous = width
      const tubes = model.children[0]!.children.filter(c => c.name.startsWith('torpedo-tube-'))
      expect(tubes).toHaveLength(n)
      let right = -Infinity
      for (const [i, tube] of tubes.entries()) {
        const box = new THREE.Box3().setFromObject(tube, true)
        expect(box.min.x).toBeGreaterThan(right)
        expect((box.max.x + box.min.x) / 2).toBeCloseTo((i - (n - 1) / 2) * .89 * scale, 5)
        expect(box.max.z - box.min.z).toBeCloseTo(9.6 * scale, 5)
        right = box.max.x
      }
    }
  })

  it('uses different platform geometry for 53.3 cm and 61 cm quadruple launchers', () => {
    function platform(id: string) {
      return torpedoMount(id, 4)!.model.getObjectByName('torpedo-platform')!.children[0] as THREE.Mesh
    }
    const dd = platform('weapon.torpedo.610mm.dd')
    const cl = platform('weapon.torpedo.610mm.cl')
    expect(dd).not.toBe(cl)
    expect(dd.geometry).toBe(cl.geometry)
    expect(platform('weapon.torpedo.533mm.basic').geometry).not.toBe(dd.geometry)
  })
})
