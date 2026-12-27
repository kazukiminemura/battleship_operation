import { GUN_PROFILES } from './gun-profiles'
import { applyDamage, checkDestroyed } from './damage'
import { initialControl } from './damage-control'
import { TICKS_PER_SECOND as second } from './ticker'
import type { ProjectileEntity, ShipEntity } from './types'

// The shot solver uses a circular target. Normalize its contact point into
// designer space (bow = -y), retaining the approach direction on centre hits.
function hitPoint(ship: ShipEntity, shot: ProjectileEntity, radius: number) {
  const speed = Math.hypot(shot.vel.x, shot.vel.y) || 1
  const dx = (shot.pos.x - ship.pos.x) / radius - shot.vel.x / speed * .42
  const dy = (shot.pos.y - ship.pos.y) / radius - shot.vel.y / speed * .42
  const scale = Math.max(1, Math.hypot(dx, dy))
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  return { x: (dy * c - dx * s) / scale, y: -(dx * c + dy * s) / scale }
}

function exposedParts(ship: ShipEntity, point: { x: number; y: number }) {
  const distance = (mount: typeof point) => Math.hypot(point.y - mount.y, (point.x - mount.x) * .36)
  const engines = ship.designLayout?.structures.filter(s => s.category === 'boiler' || s.category === 'turbine')
  const engine = engines?.length ? engines.some(e => distance(e.mount) <= .36) : point.y >= .18
  const batteries: { key: string; slot: number; distance: number }[] = []
  for (const [slot, weapon] of ship.weapons.entries()) {
    if (weapon.type !== 'gun' && weapon.type !== 'secondary') continue
    const mounts = weapon.mounts?.length ? weapon.mounts : [weapon]
    for (const [index, mount] of mounts.entries()) {
      const offset = mount.mount ?? { x: 0, y: weapon.id.includes('aft') || slot % 2 ? .6 : -.6 }
      const range = distance(offset)
      if (range <= .38) batteries.push({ key: `${slot}:${index}`, slot, distance: range })
    }
  }
  batteries.sort((a, b) => a.distance - b.distance)
  return { engine, batteries }
}

export function shipImpact(ship: ShipEntity, shot: ProjectileEntity, radius: number): ShipEntity {
  const id = shot.weaponId ?? shot.weaponType
  const caliber = GUN_PROFILES[id]?.caliber
  const heavy = caliber !== undefined && caliber >= 305
  const light = caliber !== undefined ? caliber <= 155 : shot.weaponType === 'secondary'
  const torpedo = shot.weaponType === 'torpedo'
  const signal = id === 'weapon.secondary.signal' || id === 'weapon.secondary.signal.ii'
  const penetration = heavy ? .55 : torpedo ? .75 : 1
  const damage = light && ship.maxSpeed >= 3.5 && ship.armor < 30 ? shot.damage * 1.25 : shot.damage
  const point = hitPoint(ship, shot, radius)
  const { x, y } = point
  const zone = y <= -.5 ? '艦首' : y >= .5 ? '艦尾' : x < 0 ? '左舷' : '右舷'
  // Concentrated armour halves the remaining mitigation at either end after penetration.
  const thinEnd = ship.designLayout?.concentratedArmor && (zone === '艦首' || zone === '艦尾')
  const next = checkDestroyed(applyDamage(ship, damage, penetration, thinEnd ? .5 : 1))
  const hp = next.hp
  if (ship.id === 'ship.player' && hp < ship.hp) {
    next.directHits = { ...ship.directHits, [zone]: (ship.directHits?.[zone] ?? 0) + ship.hp - hp }
  }
  if (next.destroyed || hp >= ship.hp) return next
  const d = ship.damageControl ? { ...ship.damageControl } : initialControl()
  const source = { sourceId: shot.ownerId, weaponId: id }
  if (signal && !d.immunity) {
    d.jam = (id.endsWith('.ii') ? 3 : 2) * second
    d.immunity = 8 * second
  }
  const loss = ship.hp - hp
  // A penetrating hit in the weak zone destroys the special system for this battle.
  if (ship.superweapon && !ship.brokenSection && (heavy || torpedo || shot.weaponType === 'missile') && loss >= 30) {
    if (ship.superweapon === '疾風' && y >= .35) next.brokenSection = '機関'
    if (ship.superweapon === '天蓋' && Math.abs(y) < .35) next.brokenSection = '飛行甲板'
    if (ship.superweapon === '大和城' && y <= -.35) {
      next.brokenSection = '誘導弾発射機'
      next.weapons = ship.weapons.map(w => w.type === 'missile' ? { ...w, ammo: 0 } : w)
    }
  }
  if (torpedo && loss >= 10) {
    d.flood = 16 * second
    d.floodSource = source
  }
  if ((id === 'weapon.secondary.flame' || (shot.weaponType === 'missile' && loss >= 30)) && loss >= 3) {
    d.fire = 12 * second
    d.fireSource = source
  }
  if (!signal && shot.weaponType !== 'aa' && loss >= Math.max(30, ship.maxHp * .04)) {
    const { engine, batteries } = exposedParts(ship, point)
    if (engine && !d.engine) d.engine = 12 * second
    const gun = batteries[0]
    if (gun && !torpedo) {
      if (d.guns[gun.key] && !d.magazine && loss >= 50 && ship.weapons[gun.slot]!.ammo > 0) {
        // Repeated hits on an exposed, loaded gun reach its magazine.
        // Nearby loaded mounts increase damage, up to 10% of maximum HP.
        const loaded = batteries.filter(b => ship.weapons[b.slot]!.ammo > 0).length
        next.hp = Math.max(0, next.hp - Math.ceil(ship.maxHp * Math.min(.1, .03 + .02 * loaded)))
        d.magazine = 3 * second
        d.fire = 12 * second
        d.fireSource = source
      } else if (!d.guns[gun.key]) {
        d.guns = { ...d.guns, [gun.key]: 10 * second }
      }
    }
  }
  return checkDestroyed({ ...next, damageControl: d })
}
