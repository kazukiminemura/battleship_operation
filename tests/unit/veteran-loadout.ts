import type { PlayerShipType } from '../../src/game/data/masterdata'
import type { StandardMount } from '../../src/game/data/default-armament'
import { WEAPON_CATALOG, mountedWeapon } from '../../src/game/data/weapon-catalog'

const mount = (x: number, y: number, barrels: number, mountHeight = 0): StandardMount => ({ x, y, barrels, mountHeight })
const pair = (y: number, barrels: number, x = .7) => [mount(-x, y, barrels), mount(x, y, barrels)]

/** Slot order matches WEAPON_CATALOG. Coordinates are shared with the designer.
 * More physical mounts, not more HUD slots or decorative non-firing guns.
 */
const positionsByClass: Record<PlayerShipType, readonly StandardMount[][]> = {
  destroyer: [
    [mount(0, -.78, 1), mount(0, .65, 1, 4), mount(0, .85, 1)],
    [mount(0, -.42, 3), mount(0, .39, 3)],
    [...pair(-.58, 1, .5), ...pair(.53, 1, .5)],
    [mount(0, .145, 1)],
  ],
  cruiser: [
    [mount(0, -.80, 2), mount(0, -.49, 2, 4)],
    [mount(0, .78, 2)],
    pair(-.235, 2, .68),
    pair(.56, 3, .55),
    [...pair(-.34, 1, .65), ...pair(.23, 1, .65), ...pair(.68, 1, .55)],
    [mount(0, .42, 1)],
  ],
  battleship: [
    [mount(0, -.52, 3)],
    [mount(0, -.315, 3, 6)],
    [mount(0, .625, 3)],
    [mount(-.67, -.164, 2), mount(-.67, .442, 2)],
    [mount(.67, -.164, 2), mount(.67, .442, 2)],
    [mount(0, .485, 3)],
    [...pair(-.23, 2), ...pair(.295, 2, .7), ...pair(.51, 2), ...pair(.38, 2, .7)],
    [mount(0, -.185, 1)],
  ],
}

// Explicit late-campaign batteries for combat scenarios that exercise advanced weapons.
export function getVeteranLoadout(ship: PlayerShipType) {
  const choices = {
    destroyer: [0, 1, 0, 0],
    cruiser: [1, 1, 0, 1, 0, 0],
    battleship: [2, 2, 2, 1, 1, 1, 0, 0],
  }
  return positionsByClass[ship].map((positions, index) =>
    mountedWeapon(WEAPON_CATALOG[ship][index]!.options[choices[ship][index]!]!, positions, index))
}
