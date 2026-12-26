import type { PlayerShipType } from './masterdata'

export interface StandardMount { x: number; y: number; barrels: number; mountHeight: number }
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
