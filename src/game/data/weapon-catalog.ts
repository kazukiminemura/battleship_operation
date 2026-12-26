import type { PlayerShipType, WeaponTemplate } from './masterdata'
import { specifications } from './extended-weapons'
import { WEAPON_SHOP } from './weapon-shop'
import { DEFAULT_ARMAMENT, type StandardMount } from './default-armament'
import { firingArcForWeapon } from '../simulation/firing-arcs'

export const retiredGunId = 'weapon.gun.127mm.twin'
export const starterGun = specifications.get('weapon.gun.100mm.l30')!
export const starterGunPart = 'part.weapon.' + starterGun.id

export const starterWeapons = {
  gun: starterGun,
  gun127: specifications.get('weapon.gun.127mm.l30')!,
  depth: specifications.get('weapon.torpedo.depth')!,
  torpedo: WEAPON_SHOP.find(w => w.id === 'weapon.torpedo.533mm.basic')!,
  aa: WEAPON_SHOP.find(w => w.id === 'weapon.aa.20mm.dd')!,
}

export const PLAYER_AMMO_MULTIPLIER = 3

export function getDefaultLoadout(shipType: PlayerShipType): WeaponTemplate[] {
  return DEFAULT_ARMAMENT[shipType].map(({ role, positions }, index) => {
    const opt = starterWeapons[role]
    return mountedWeapon(opt, positions, index)
  })
}

export function mountedWeapon(opt: WeaponTemplate, positions: StandardMount[], index: number): WeaponTemplate {
  const mounts = positions.map((position, i) => ({
    instanceId: `standard.${index}.${i}`,
    mount: { x: position.x, y: position.y },
    barrels: position.barrels,
    mountHeight: position.mountHeight,
    firingArc: firingArcForWeapon(opt.type, position),
  }))
  return { id: opt.id, name: opt.name,
    type: opt.type, ammo: opt.ammo * mounts.length * PLAYER_AMMO_MULTIPLIER, barrels: mounts[0]?.barrels,
    mount: mounts[0]?.mount, firingArc: mounts[0]?.firingArc, mounts }
}
