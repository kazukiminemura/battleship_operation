import { normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { cellToMount, previewWeapon } from './gun-clearance'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { WeaponTemplate } from '../game/data/masterdata'
import { firingArcForWeapon } from '../game/simulation/firing-arcs'
import type { DesignedWeapon, ShipDesignLayout } from '../game/data/ship-design-layout'
import type { HLGDesign } from './hlg-types'
import { HLG_PART_BY_ID } from './hlg-parts'
import { hlgGridSpec } from './hlg-grid'
import { weaponSlotGroups } from './hlg-slots'

export function hlgDesignToLoadout(hull: HullCatalogEntry, design: HLGDesign): WeaponTemplate[] {
  const spec = hlgGridSpec(hull)
  const slots = weaponSlotGroups(design)
  return slots.flatMap(group => {
    const first = group.components[0]
    const part = HLG_PART_BY_ID[group.partId]
    if (!first || !part?.type) return []
    const type = part.type
    const mounts = group.components.map(component => {
      const mount = cellToMount(component.cell.c, component.cell.r, spec)
      return {
        instanceId: component.instanceId,
        mount,
        firingArc: firingArcForWeapon(type, mount),
        barrels: component.barrels ?? part.barrels,
        mountHeight: normalizedMountHeight(component.mountHeight),
      }
    })
    return [{
      id: part.partId.replace('part.weapon.', ''),
      name: `S${group.slot + 1} ${part.name}`,
      type: part.type,
      ammo: (part.ammo ?? 100) * Math.max(1, mounts.length),
      barrels: first.barrels ?? part.barrels,
      mount: mounts[0]?.mount,
      firingArc: mounts[0]?.firingArc,
      mounts,
      instanceId: `slot.${group.slot}`,
    }]
  })
}

export function previewWeaponsFromHLG(hull: HullCatalogEntry, design: HLGDesign): DesignedWeapon[] {
  const spec = hlgGridSpec(hull)
  return design.components.flatMap(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part?.type) return []
    return [previewWeapon(component, part, spec)]
  })
}

export function designLayoutFromHLG(hull: HullCatalogEntry, design: HLGDesign): ShipDesignLayout {
  const spec = hlgGridSpec(hull)
  return {
    weapons: previewWeaponsFromHLG(hull, design),
    structures: design.components.flatMap(component => {
      const part = HLG_PART_BY_ID[component.partId]
      if (!part || component.category === 'weapon') return []
      return [{
        instanceId: component.instanceId, partId: part.partId, name: part.name,
        category: component.category, mount: part.category === 'aux' ? { x: 0, y: 0 } : cellToMount(component.cell.c, component.cell.r, spec),
        rotation: component.rotation,
        footprint: { length: part.footprint.h / spec.lengthCells, beam: part.footprint.w / spec.beamCells },
        internal: part.category === 'aux' || part.category === 'boiler' || part.category === 'turbine' || part.category === 'armor' || part.allowedZones.includes('internal'),
      }]
    }),
  }
}

export function towerMountFromHLG(hull: HullCatalogEntry, design: HLGDesign): { x: number; y: number } {
  const spec = hlgGridSpec(hull)
  const bridge = design.components.find(component => component.category === 'bridge')
  if (!bridge) return { x: 0, y: hull.shipType === 'destroyer' ? -0.25 : 0.05 }
  return cellToMount(bridge.cell.c, bridge.cell.r, spec)
}
