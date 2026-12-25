import type { HullCatalogEntry } from './hull-catalog'
import type { WeaponTemplate } from './masterdata'

// Fixed Blender preset. It shares destroyer controls, not its placement grid.
export const HAYATE_ID = 'hull.hayate.07'
export const HAYATE_PIVOTS = { gun: 13.12, secondary: -20.57 }
export const HAYATE_SIZE = { length: 49, beam: 8.58, draft: 2.02, freeboard: 2.31 / 49 }
export const HAYATE_HULL: HullCatalogEntry = {
  templateId: HAYATE_ID, shipType: 'destroyer', name: 'ミサイル艇 疾風 07', className: 'ミサイル艇',
  minStage: 1, hp: 320, armor: 8, maxSpeed: 8.5, turnRate: .065, slots: [],
}

// Blender +X points forward, +Y maps to the simulation's positive lateral axis.
function mount(forward: number, lateral = 0) {
  return { x: lateral / (HAYATE_SIZE.beam * .30), y: -forward / (HAYATE_SIZE.length * .42) }
}

// The two fixed, inclined launcher banks have two rows of two tubes apiece.
// Their mount is the cap itself, so aiming does not rotate the launch position.
const tubes = Array.from({ length: 8 }, (_, index) => {
  const side = index < 4 ? -1 : 1
  const lane = index % 4 < 2 ? -.61 : .61
  const level = index % 2
  return {
    instanceId: `hayate.tube.${index}`, barrels: 1,
    mount: mount(-14.75 - .28 * level + 3.32 * Math.cos(.245), side * 1.57 + lane),
    muzzle: { extensionM: 0, heightM: 4.04 + 1.14 * level + 3.32 * Math.sin(.245) },
  }
})

export const HAYATE_WEAPONS: Array<WeaponTemplate & { name: string }> = [
  {
    id: 'weapon.gun.hayate.forward', instanceId: 'weapon.gun.hayate.forward', name: '76mm 主砲',
    type: 'gun', ammo: 720, barrels: 1, mount: mount(HAYATE_PIVOTS.gun),
    muzzle: { extensionM: 6.76, heightM: 5.17 },
  },
  {
    id: 'weapon.missile.hayate', name: '対艦ミサイル 8連装', type: 'missile',
    ammo: 192, barrels: 1, mounts: tubes,
  },
  {
    id: 'weapon.secondary.hayate.aft', instanceId: 'weapon.secondary.hayate.aft', name: '40mm 後部砲',
    type: 'secondary', ammo: 1200, barrels: 1, mount: mount(HAYATE_PIVOTS.secondary),
    muzzle: { extensionM: 6.76 * .59, heightM: 3.63 },
  },
]
