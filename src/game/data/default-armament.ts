import nationalHulls from './national-hulls.json' with { type: 'json' }
import type { PlayerShipType } from './masterdata'

export interface StandardMount { x: number; y: number; barrels: number; mountHeight: number; rotation?: 0 | 90 | 180 | 270 }
const mount = (x: number, y: number, barrels: number, mountHeight = 0): StandardMount => ({ x, y, barrels, mountHeight })
const pair = (y: number, barrels: number, x = .7) => [mount(-x, y, barrels), mount(x, y, barrels)]

function battery(role: 'gun' | 'gun127' | 'torpedo' | 'aa' | 'depth', positions: StandardMount[]) {
  return { role, positions }
}

export type StarterBattery = ReturnType<typeof battery>

export const STARTER_TORPEDO_TUBES = 3
export const MAX_TORPEDO_TUBES = 5
export const standardTorpedoReloadSeconds = {
  basic533: 15,
  destroyer610: 18,
  cruiser610: 18,
  battleship610: 20,
} as const
export const DEFAULT_ARMAMENT: Record<PlayerShipType, readonly StarterBattery[]> = {
  destroyer: [
    battery('gun', [mount(0, -.78, 1), mount(0, .65, 1, 4)]),
    battery('torpedo', [mount(0, -.42, STARTER_TORPEDO_TUBES), mount(0, .39, STARTER_TORPEDO_TUBES)]),
    battery('aa', [...pair(-.58, 1, .5), ...pair(.53, 1, .5)]),
    battery('gun127', [mount(0, .85, 1)]),
    battery('depth', [mount(0, .95, 1)]),
  ],
  cruiser: [
    battery('gun', [mount(0, -.80, 2), mount(0, -.49, 2, 4)]),
    battery('gun127', [mount(0, .78, 2)]),
    battery('torpedo', pair(.56, STARTER_TORPEDO_TUBES, .55).map(p => ({ ...p, rotation: p.x < 0 ? 0 : 180 }))),
    battery('aa', [...pair(-.34, 1, .65), ...pair(.23, 1, .65), ...pair(.68, 1, .55)]),
  ],
  battleship: [
    battery('gun', [mount(0, -.52, 3)]),
    battery('gun', [mount(0, -.315, 3, 6)]),
    battery('gun127', [mount(0, .625, 3)]),
    battery('torpedo', [mount(0, .485, STARTER_TORPEDO_TUBES)]),
    battery('aa', [...pair(-.23, 2), ...pair(.30, 2, .7), ...pair(.51, 2), ...pair(.38, 2, .7)]),
  ],
}

// Keep the engine room between the main batteries. Racks do not extend the vital span.
export const destroyerPrototype = [
  battery('gun', [mount(0, -.54, 1), { ...mount(0, .29, 1, 4), rotation: 180 }]),
  battery('torpedo', [{ ...mount(0, -.39, STARTER_TORPEDO_TUBES), rotation: 90 },
    { ...mount(0, .70, STARTER_TORPEDO_TUBES), rotation: 270 }]),
  battery('aa', [...pair(-.65, 1, .5), ...pair(.36, 1, .5)]),
  battery('gun127', [{ ...mount(0, .48, 1), rotation: 180 }]),
  battery('depth', [mount(0, .95, 1)]),
]

export const PROTOTYPE_HULLS: Record<PlayerShipType, string> = {
  destroyer: 'hull.destroyer.basic',
  cruiser: 'hull.cruiser.player',
  battleship: 'hull.battleship.basic',
}

// Stagger the firing lanes and point each dual-purpose gun outboard.
function sideGun(x: number, y: number, height = 0): StandardMount {
  return { ...mount(x, y, 2, height), rotation: x < 0 ? 270 : 90 }
}

function tubes(y: number): StandardMount[] {
  return pair(y, 4, .61).map(position => ({ ...position, y: y + (position.x < 0 ? 0 : .057), rotation: position.x < 0 ? 270 : 90 }))
}

export const LIGHT_CRUISER_ID = 'hull.cruiser.light'
export const YUKIMURA_ID = 'hull.bb.yukimura'

// Light and heavy cruisers share the same combat class but have different factory equipment.
const lightCruisers = new Set([LIGHT_CRUISER_ID, ...nationalHulls
  .filter(row => row.family === '軽巡洋艦').map(row => 'hull.national.' + row.id)])

export function prototypeForHull(shipType: PlayerShipType, templateId: string): string {
  return lightCruisers.has(templateId) ? LIGHT_CRUISER_ID : PROTOTYPE_HULLS[shipType]
}

// Factory weapons belong to their hulls. They are not global starter unlocks.
export const prototypeBatteries: Partial<Record<string, { id: string; positions: StandardMount[] }[]>> = {
  [LIGHT_CRUISER_ID]: [
    { id: 'weapon.gun.155mm.l60', positions: [
      mount(0, -.50, 3), mount(0, -.32, 3, 4),
      { ...mount(0, .32, 3, 4), rotation: 180 }, { ...mount(0, .50, 3), rotation: 180 },
    ] },
    { id: 'weapon.secondary.127mm.dual', positions: [sideGun(-.83, .12), sideGun(.83, .12)] },
    { id: 'weapon.torpedo.560mm.oxygen', positions: tubes(.67) },
    { id: 'weapon.aa.machinegun.25mm.2', positions: [
      ...pair(-.78, 2, .72), ...pair(-.23, 2, .95), ...pair(.39, 2, .85),
    ] },
  ],
  [PROTOTYPE_HULLS.cruiser]: [
    { id: 'weapon.gun.203mm.l50', positions: [
      mount(0, -.60, 2), mount(0, -.455, 2, 4), mount(0, -.31, 2, 8),
      { ...mount(0, .365, 2, 4), rotation: 180 }, mount(0, .51, 2),
    ] },
    { id: 'weapon.secondary.127mm.dual', positions: [
      sideGun(-.76, .26, 2), sideGun(.76, .26, 2),
      sideGun(-1.21, .11), sideGun(1.21, .11),
    ] },
    { id: 'weapon.torpedo.610mm.oxygen', positions: [...tubes(.64), ...tubes(.77)] },
    { id: 'weapon.aa.machinegun.25mm.2', positions: [...pair(-.43, 2, .76), ...pair(.36, 2, .76)] },
  ],
  [PROTOTYPE_HULLS.battleship]: [
    { id: 'weapon.gun.460mm.l45', positions: [mount(0, -.51, 3), mount(0, -.365, 3, 6), mount(0, .51, 3)] },
    { id: 'weapon.gun.155mm.l60', positions: [mount(0, -.218, 3, 8), { ...mount(0, .355, 3, 6), rotation: 180 }] },
    // The bridge and funnel also carry automatic air defence on both sides.
    { id: 'weapon.secondary.127mm.dual', positions: [
      sideGun(-.54, -.21, 8), sideGun(.54, -.21, 8),
      sideGun(-.77, .395, 8), sideGun(.77, .395, 8),
      sideGun(-1, .332), sideGun(1, .332),
    ] },
    { id: 'weapon.aa.machinegun.25mm.3', positions: [
      ...pair(-.66, 3, .6), ...pair(-.335, 3, .92), ...pair(.25, 3, .86), ...pair(.66, 3, .6),
    ] },
  ],
}
prototypeBatteries[YUKIMURA_ID] = prototypeBatteries[PROTOTYPE_HULLS.battleship]

export function usesStarterBatteries(templateId: string) {
  return templateId !== PROTOTYPE_HULLS.destroyer && !prototypeBatteries[templateId]
}
