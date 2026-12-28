import type { PlayerShipType, WeaponTemplate } from './masterdata'
import { specifications } from './extended-weapons'
import { WEAPON_SHOP } from './weapon-shop'
import { DEFAULT_ARMAMENT, destroyerPrototype, PROTOTYPE_HULLS, prototypeForHull, prototypeBatteries, type StarterBattery, type StandardMount } from './default-armament'
import { weaponBearing } from './gun-mount-geometry'
import { firingArcForWeapon } from '../simulation/firing-arcs'

export const retiredGunId = 'weapon.gun.127mm.twin'
export const starterGun = specifications.get('weapon.gun.100mm.l30')!
export const starterGunPart = 'part.weapon.' + starterGun.id

const retiredGuns = new Set([retiredGunId, 'weapon.gun.68lb', 'weapon.gun.90lb', 'weapon.gun.110lb'])

export function currentWeaponId(id: string) {
  return retiredGuns.has(id) ? starterGun.id : id
}

export function currentGunPart(id: string) {
  const prefix = 'part.weapon.'
  return id.startsWith(prefix) && retiredGuns.has(id.slice(prefix.length)) ? starterGunPart : id
}

export const starterWeapons = {
  gun: starterGun,
  gun127: specifications.get('weapon.gun.127mm.l30')!,
  depth: specifications.get('weapon.torpedo.depth')!,
  torpedo: WEAPON_SHOP.find(w => w.id === 'weapon.torpedo.533mm.basic')!,
  aa: WEAPON_SHOP.find(w => w.id === 'weapon.aa.20mm.dd')!,
}

export const PLAYER_AMMO_MULTIPLIER = 3

export function getDefaultLoadout(shipType: PlayerShipType, templateId = PROTOTYPE_HULLS[shipType]): WeaponTemplate[] {
  const prototype = prototypeForHull(shipType, templateId)
  if (prototype === PROTOTYPE_HULLS.destroyer) return destroyerPrototype.map(mountStarterBattery)
  const batteries = prototypeBatteries[prototype]
  if (batteries) return batteries.map(({ id, positions }, index) => {
    const weapon = specifications.get(id)
    if (!weapon) throw new Error('Unknown prototype weapon: ' + id)
    return mountedWeapon(weapon, positions, index)
  })
  return starterLoadout(shipType)
}

// Common basic equipment for auto-design and legacy ships.
export function starterLoadout(shipType: PlayerShipType): WeaponTemplate[] {
  return DEFAULT_ARMAMENT[shipType].map(mountStarterBattery)
}

function mountStarterBattery({ role, positions }: StarterBattery, index: number) {
  return mountedWeapon(starterWeapons[role], positions, index)
}

export function mountedWeapon(opt: WeaponTemplate, positions: StandardMount[], index: number): WeaponTemplate {
  const mounts = positions.map((position, i) => ({
    instanceId: `standard.${index}.${i}`,
    mount: { x: position.x, y: position.y },
    barrels: position.barrels,
    mountHeight: position.mountHeight,
    rotation: position.rotation,
    firingArc: firingArcForWeapon(opt.type, position, position.rotation === undefined ? undefined : weaponBearing(opt.id, position.rotation)),
  }))
  return { id: opt.id, name: opt.name,
    type: opt.type, ammo: opt.ammo * mounts.length * PLAYER_AMMO_MULTIPLIER, barrels: mounts[0]?.barrels,
    mount: mounts[0]?.mount, firingArc: mounts[0]?.firingArc, mounts }
}
