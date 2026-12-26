import type { PlayerShipType } from '../../src/game/data/masterdata'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { displayWeaponName } from '../../src/game/data/weapon-names'
import type { StandardMount } from '../../src/game/data/default-armament'
import { starterGun, mountedWeapon } from '../../src/game/data/weapon-catalog'

const mount = (x: number, y: number, barrels: number, mountHeight = 0): StandardMount => ({ x, y, barrels, mountHeight })
const pair = (y: number, barrels: number, x = .7) => [mount(-x, y, barrels), mount(x, y, barrels)]

/** Coordinates are shared with the designer.
 * More physical mounts, not more HUD slots or decorative non-firing guns.
 */
type Battery = [id: string, positions: StandardMount[], ammo?: number]
const batteries: Record<PlayerShipType, Battery[]> = {
  destroyer: [
    [starterGun.id, [mount(0, -.78, 1), mount(0, .65, 1, 4), mount(0, .85, 1)]],
    ['weapon.torpedo.610mm.dd', [mount(0, -.42, 3), mount(0, .39, 3)]],
    ['weapon.aa.20mm.dd', [...pair(-.58, 1, .5), ...pair(.53, 1, .5)]],
    ['weapon.missile.antiship.dd', [mount(0, .145, 1)]],
  ],
  cruiser: [
    ['weapon.gun.203mm', [mount(0, -.80, 2), mount(0, -.49, 2, 4)]],
    ['weapon.gun.203mm', [mount(0, .78, 2)]],
    ['weapon.secondary.127mm.twin', pair(-.235, 2, .68)],
    ['weapon.torpedo.610mm.cl', pair(.56, 3, .55)],
    ['weapon.aa.cruiser', [...pair(-.34, 1, .65), ...pair(.23, 1, .65), ...pair(.68, 1, .55)], 900],
    ['weapon.missile.cruiser.standard', [mount(0, .42, 1)]],
  ],
  battleship: [
    ['weapon.gun.460mm', [mount(0, -.52, 3)]],
    ['weapon.gun.460mm', [mount(0, -.315, 3, 6)]],
    ['weapon.gun.460mm', [mount(0, .625, 3)]],
    ['weapon.secondary.127mm.bb', [mount(-.67, -.164, 2), mount(-.67, .442, 2)]],
    ['weapon.secondary.127mm.bb', [mount(.67, -.164, 2), mount(.67, .442, 2)]],
    ['weapon.torpedo.610mm.bb', [mount(0, .485, 3)]],
    ['weapon.aa.heavy', [...pair(-.23, 2), ...pair(.295, 2, .7), ...pair(.51, 2), ...pair(.38, 2, .7)]],
    ['weapon.missile.battleship.longrange', [mount(0, -.185, 1)]],
  ],
}

// Explicit late-campaign batteries for combat scenarios that exercise advanced weapons.
export function getVeteranLoadout(ship: PlayerShipType) {
  return batteries[ship].map(([id, positions, ammo], index) => {
    const weapon = WEAPON_SHOP.find(w => w.id === id)!
    return mountedWeapon({ ...weapon, name: displayWeaponName(id), ammo: ammo ?? weapon.ammo }, positions, index)
  })
}
