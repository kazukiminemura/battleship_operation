import { CONTACT_PERSIST_TICKS } from '../simulation/detection'
import type { CombatState, ShipEntity, Vec3 } from '../simulation/types'

export type Project = (x: number, y: number) => [number, number]
interface Contact { pos: Vec3; lost: boolean; distance: number; bossHpPercent: number | undefined }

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
      const contact = { pos, lost, distance, bossHpPercent }
      if (contact.bossHpPercent && !lost) boss = contact
      contacts.push(contact)
      if (!nearest || (nearest.lost && !lost) || (nearest.lost === lost && distance < nearest.distance)) {
        nearest = contact
      }
    }
  }
  return { contacts, nearest, boss }
}

export type Navigation = ReturnType<typeof enemyNavigation>

export function directionLabel(player: ShipEntity, target: Pick<Contact, 'pos' | 'distance'>, project: Project) {
  const [x, y] = project(player.pos.x, player.pos.y)
  const [tx, ty] = project(target.pos.x, target.pos.y)
  const sector = Math.round(Math.atan2(ty - y, tx - x) * 4 / Math.PI)
  const arrow = target.distance ? '→↘↓↙←↖↑↗'[(sector + 8) % 8] : '◎'
  const distance = target.distance < 1000 ? Math.round(target.distance) + 'm' : (target.distance / 1000).toFixed(1) + 'km'
  return arrow + '　' + distance
}

export function plotEnemies(ctx: CanvasRenderingContext2D, nav: Navigation, project: Project, size: number) {
  ctx.save()
  for (const contact of nav.contacts) {
    const [x, y] = project(contact.pos.x, contact.pos.y)
    ctx.beginPath()
    if (contact.bossHpPercent) {
      ctx.rect(x - 4, y - 4, 8, 8)
    } else {
      ctx.moveTo(x, y - 3.5)
      ctx.lineTo(x + 3.5, y + 3)
      ctx.lineTo(x - 3.5, y + 3)
    }
    ctx.closePath()
    ctx.strokeStyle = contact.lost ? '#ffd4ad' : '#240b12'
    ctx.lineWidth = 1
    if (!contact.lost) {
      ctx.fillStyle = contact.bossHpPercent ? '#ff70ed' : '#ff796e'
      ctx.fill()
    }
    ctx.stroke()
  }
  if (nav.boss) {
    const [x, y] = project(nav.boss.pos.x, nav.boss.pos.y)
    const [left, top] = project(0, 0)
    const labelY = y - top < 24 ? y + 15 : y - 7
    const labelX = Math.max(left + 16, Math.min(left + size - 16, x))
    ctx.font = 'bold 10px sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 3
    ctx.strokeStyle = '#150a20'
    ctx.fillStyle = '#ffaff1'
    ctx.strokeText('BOSS', labelX, labelY)
    ctx.fillText('BOSS', labelX, labelY)
  }
  if (nav.nearest) {
    const [x, y] = project(nav.nearest.pos.x, nav.nearest.pos.y)
    ctx.beginPath()
    ctx.arc(x, y, 6, 0, Math.PI * 2)
    ctx.strokeStyle = '#fff5d7'
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  ctx.restore()
}
