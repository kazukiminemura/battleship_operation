import { Mesh } from 'three'
import { expect, it, vi } from 'vitest'
import { defaultHLGDesign, designLayoutFromHLG, hlgDesignToLoadout } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'
import { createInitialState } from '../../src/game/data/masterdata'
import * as bridges from '../../src/game/rendering/national-bridge'
import { measureTurrets } from '../../src/game/rendering/turret-geometry'

it.each(['destroyer', 'cruiser', 'battleship'] as const)(
  'keeps the %s bridge fittings visible without adding turret obstacles', kind => {
    const hull = HULL_CATALOG.find(h => h.shipType === kind)!
    const design = defaultHLGDesign(hull)
    const state = createInitialState(kind, 1, hlgDesignToLoadout(hull, design), hull.templateId,
      0, undefined, designLayoutFromHLG(hull, design))
    const ship = state.entities.get('ship.player')
    if (ship?.kind !== 'ship') throw new Error('Missing player ship')
    const fitted = measureTurrets(ship)

    // Physically remove decorative triangles from a separate instance and
    // compare the full obstacle boxes, including gaps beneath the galleries.
    const build = bridges.nationalBridge
    let removed = 0
    const bare = vi.spyOn(bridges, 'nationalBridge').mockImplementation((...args) => {
      const bridge = build(...args)
      for (const mesh of bridge.children) {
        if (!(mesh instanceof Mesh)) continue
        const count = mesh.geometry.userData.clearanceIndexCount
        const indices = mesh.geometry.index.array
        removed += indices.length - count
        mesh.geometry = mesh.geometry.clone().setIndex(Array.from(indices.slice(0, count)))
        delete mesh.geometry.userData.clearanceIndexCount
      }
      return bridge
    })
    try {
      expect(measureTurrets(ship)).toEqual(fitted)
      expect(removed).toBeGreaterThan(0)
    } finally {
      bare.mockRestore()
    }
  },
)
