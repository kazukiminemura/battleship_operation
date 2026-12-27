import type { PlayerShipType } from './masterdata'

export interface StandardMount { x: number; y: number; barrels: number; mountHeight: number; rotation?: 90 | 180 | 270 }
const mount = (x: number, y: number, barrels: number, mountHeight = 0): StandardMount => ({ x, y, barrels, mountHeight })
const pair = (y: number, barrels: number, x = .7) => [mount(-x, y, barrels), mount(x, y, barrels)]

function battery(role: 'gun' | 'gun127' | 'torpedo' | 'aa' | 'depth', positions: StandardMount[]) {
  return { role, positions }
}

export const STARTER_TORPEDO_TUBES = 3
export const MAX_TORPEDO_TUBES = 5
export const DEFAULT_ARMAMENT: Record<PlayerShipType, readonly ReturnType<typeof battery>[]> = {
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
    battery('torpedo', pair(.56, STARTER_TORPEDO_TUBES, .55)),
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

export const YUKIMURA_ID = 'hull.bb.yukimura'

// Factory weapons belong to their hulls. They are not global starter unlocks.
export const prototypeBatteries: Partial<Record<string, { id: string; positions: StandardMount[] }[]>> = {
  [PROTOTYPE_HULLS.cruiser]: [
    { id: 'weapon.gun.203mm.l50', positions: [
      mount(0, -.75, 2), mount(0, -.56, 2, 2), { ...mount(0, -.36, 2, 4), rotation: 180 },
      mount(0, .57, 2, 4), mount(0, .76, 2),
    ] },
    { id: 'weapon.secondary.127mm.dual', positions: [
      sideGun(-.30, .058, 6), sideGun(.30, .25, 6),
      sideGun(-.76, .122), sideGun(.76, .108),
    ] },
    { id: 'weapon.torpedo.610mm.oxygen', positions: [...tubes(.288), ...tubes(.403)] },
    { id: 'weapon.aa.machinegun.25mm.2', positions: [...pair(-.24, 2, .61), ...pair(0, 2, .61)] },
  ],
  [PROTOTYPE_HULLS.battleship]: [
    { id: 'weapon.gun.460mm.l45', positions: [mount(0, -.66, 3), mount(0, -.46, 3, 6), mount(0, .70, 3)] },
    { id: 'weapon.gun.155mm.l60', positions: [mount(0, -.3, 3, 8), mount(0, .51, 3, 6)] },
    // The bridge and funnel also carry automatic air defence on both sides.
    { id: 'weapon.secondary.127mm.dual', positions: [
      sideGun(-.39, -.207, 8), sideGun(.39, -.207, 8),
      sideGun(-.625, .395, 8), sideGun(.625, .395, 8),
      sideGun(-.86, .332), sideGun(.86, .332),
    ] },
    { id: 'weapon.aa.machinegun.25mm.3', positions: [
      ...pair(-.321, 3), ...pair(-.373, 3, .625), ...pair(.269, 3, .86), ...pair(.435, 3),
    ] },
  ],
}
prototypeBatteries[YUKIMURA_ID] = prototypeBatteries[PROTOTYPE_HULLS.battleship]
