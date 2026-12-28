import { TEST_SHIP_ID, TEST_SHIP } from '../data/debug-batteries'
import { PROTOTYPE_HULLS, prototypeForHull, YUKIMURA_ID } from '../data/default-armament'
import { gunMountGeometry, DESIGN_CELL_METERS } from '../data/gun-mount-geometry'
import { HAYATE_HULL, HAYATE_ID } from '../data/hayate'
import * as THREE from 'three'
import type { ShipEntity } from '../simulation/types'
import { SHIP_DIMS, weaponLocalOffset } from '../data/ship-dimensions'
import { HULL_CATALOG, hullById, type HullCatalogEntry } from '../data/hull-catalog'
import type { ShipDesignerPreviewConfig } from './three-ship-designer-renderer'

export function combatShipPreviewConfig(ship: ShipEntity): ShipDesignerPreviewConfig {
  const hull = hullEntryForShip(ship)
  return {
    hull,
    refits: ship.refits,
    armorBonus: ship.armorBonus ?? 0,
    towerMount: ship.towerMount ?? bridgeMountForHull(hull),
    structures: ship.designLayout?.structures,
    weapons: ship.designLayout ? ship.designLayout.weapons.map(weapon => ({ ...weapon, selected: false })) : ship.weapons.flatMap((weapon, index) => weapon.mounts?.length ? weapon.mounts.map(mount => ({
      id: weapon.id,
      instanceId: mount.instanceId,
      name: weapon.name,
      type: weapon.type,
      mount: mount.mount ?? combatVisualMount(ship, weapon, index),
      barrels: mount.barrels ?? weapon.barrels,
      rotation: mount.rotation,
      // Direct starts lack the designer blueprint. Avoid oversized AA tubes
      // pointing into the aft main battery in the standard formations.
      ...(weapon.type === 'aa' ? {
        rotation: (mount.mount?.x ?? 0) < 0 ? 270 : 90,
        gunGeometry: gunMountGeometry(weapon.id, 'aa', 3 * DESIGN_CELL_METERS, 3 * DESIGN_CELL_METERS),
      } : {}),
      mountHeight: mount.mountHeight ?? weapon.mountHeight,
      selected: false,
    })) : [{
      id: weapon.id,
      name: weapon.name,
      type: weapon.type,
      mount: combatVisualMount(ship, weapon, index),
      barrels: weapon.barrels,
      mountHeight: weapon.mountHeight,
      selected: false,
    }]),
  }
}

function hullEntryForShip(ship: ShipEntity): HullCatalogEntry {
  if (ship.templateId === TEST_SHIP_ID) return TEST_SHIP
  if (ship.templateId === HAYATE_ID) return HAYATE_HULL
  const exact = hullById.get(ship.templateId)
  if (exact) return exact

  const shipType =
    ship.templateId.includes('cruiser') ? 'cruiser' :
      ship.templateId.includes('battleship') || ship.templateId.includes('boss') ? 'battleship' :
        'destroyer'
  const fallback = HULL_CATALOG.find(hull => hull.shipType === shipType)
  if (fallback) return { ...fallback, templateId: ship.templateId, shipType, name: ship.templateId, className: ship.team === 'enemy' ? '敵艦' : fallback.className }

  return {
    templateId: ship.templateId,
    shipType,
    name: ship.templateId,
    className: ship.team === 'enemy' ? '敵艦' : '艦船',
    minStage: 1,
    hp: ship.maxHp,
    armor: ship.armor,
    maxSpeed: ship.maxSpeed,
    turnRate: ship.turnRate,
    slots: [],
  }
}

function bridgeMountForHull(hull: HullCatalogEntry) {
  // Only a stock player design without a saved tower needs the prototype's
  // clearance around its gun mounts. AI and special ships retain their own kit.
  const prototype = hullById.has(hull.templateId) && hull.templateId !== YUKIMURA_ID
    ? prototypeForHull(hull.shipType, hull.templateId) : undefined
  if (prototype === PROTOTYPE_HULLS.battleship) return { x: 0, y: -.08 }
  if (prototype === PROTOTYPE_HULLS.cruiser) return { x: 0, y: -.16, compactFunnels: true }
  if (hull.shipType === 'destroyer') return { x: 0, y: -0.20 }
  if (hull.shipType === 'cruiser') return { x: 0, y: -.102 }
  return { x: 0, y: hull.templateId === 'hull.enemy.boss.dreadnought' ? -.103 : -.04 }
}

function combatVisualMount(ship: ShipEntity, weapon: ShipEntity['weapons'][number], index: number): { x: number; y: number } {
  if (weapon.mount) return weapon.mount
  const dim = SHIP_DIMS[ship.templateId] ?? { l: 100, w: 22, h: 12 }
  const offset = weaponLocalOffset(weapon.id, index, dim) ?? {
    lon: THREE.MathUtils.lerp(dim.l * 0.22, -dim.l * 0.28, THREE.MathUtils.clamp(index / 6, 0, 1)),
    lat: 0,
  }
  return {
    x: -offset.lat / (dim.w * 0.30),
    y: -offset.lon / (dim.l * 0.42),
  }
}
