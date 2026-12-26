import { enemyLabel } from '../data/enemy-formation'
import { CONTACT_PERSIST_TICKS } from '../simulation/detection'
import type { CombatState, ShipEntity, Vec3 } from '../simulation/types'

export type Project = (x: number, y: number) => [number, number]
interface Contact { label: string; pos: Vec3; lost: boolean; distance: number; bossHpPercent: number | undefined }

export function enemyNavigation(state: CombatState, player: ShipEntity) {
  const contacts: Contact[] = []
  let boss: Contact | undefined
  let nearest: Contact | undefined
  if (!player.destroyed && state.missionResult === 'none') {
    for (const [id, last] of state.enemyContacts) {
      const ship = state.entities.get(id)
      if (ship?.kind !== 'ship' || ship.team !== 'enemy' || ship.destroyed) continue
      const lost = !state.detectedByPlayer.has(id)
      if (lost && state.tick - last.tick > CONTACT_PERSIST_TICKS) continue
      const pos = lost ? last.pos : ship.pos
      const distance = Math.hypot(pos.x - player.pos.x, pos.y - player.pos.y)
      const bossHpPercent = ship.templateId === 'hull.enemy.boss.dreadnought' && !lost
        ? Math.ceil(100 * ship.hp / ship.maxHp) : undefined
      const contact = { label: enemyLabel(state.stage, ship.templateId), pos, lost, distance, bossHpPercent }
      if (contact.bossHpPercent && !lost) boss = contact
      contacts.push(contact)
      if (!nearest || (nearest.lost && !lost) || (nearest.lost === lost && distance < nearest.distance)) {
        nearest = contact
      }
    }
  }
  return { contacts, nearest, boss }
}

export function directionLabel(player: ShipEntity, target: Pick<Contact, 'pos' | 'distance'>, project: Project) {
  const [x, y] = project(player.pos.x, player.pos.y)
  const [tx, ty] = project(target.pos.x, target.pos.y)
  const sector = Math.round(Math.atan2(ty - y, tx - x) * 4 / Math.PI)
  const arrow = target.distance ? '→↘↓↙←↖↑↗'[(sector + 8) % 8] : '◎'
  const distance = target.distance < 1000 ? Math.round(target.distance) + 'm' : (target.distance / 1000).toFixed(1) + 'km'
  return arrow + '　' + distance
}
