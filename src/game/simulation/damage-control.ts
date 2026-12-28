import { TICKS_PER_SECOND as second } from './ticker'
import { addWeaponTotal } from './weapon-metrics'
import type { CombatEvent, CombatState, Command, Entity, Metrics, ShipEntity } from './types'

const priorities = ['自動', '消火', '排水', '修理'] as const
export const SMOKE_DURATION_TICKS = 6 * second
export const SMOKE_COOLDOWN_TICKS = 30 * second

export interface DamageControl {
  priority: number
  smoke: number
  cooldown: number
  jam: number
  immunity: number
  engine: number
  fire: number
  flood: number
  guns: Record<string, number>
  magazine: number
  fireSource?: Source
  floodSource?: Source
}

interface Source { sourceId: string; weaponId: string }

export function initialControl(): DamageControl {
  return { priority: 0, smoke: 0, cooldown: 0, jam: 0, immunity: 0, engine: 0, fire: 0, flood: 0, guns: {}, magazine: 0 }
}

export function damageStatus(ship: ShipEntity): string {
  const d = ship.damageControl
  if (!d) return ''
  const guns = Object.keys(d.guns).length
  return [d.magazine && '誘爆', d.fire && '火災', d.flood && '浸水', d.engine && '機関損傷',
    guns && `砲停止×${guns}`, d.jam && '妨害'].filter(Boolean).join(' ')
}

export function weaponFault(ship: ShipEntity, slot: number) {
  const weapon = ship.weapons[slot]
  const damage = ship.damageControl
  if (!weapon || !damage) return ''
  if (damage.jam && weapon.type !== 'aa') return '妨害中'
  const total = weapon.mounts?.length || 1
  let stopped = 0
  for (let i = 0; i < total; i++) {
    if (damage.guns[slot + ':' + i]) stopped++
  }
  return !stopped ? '' : stopped === total ? '砲停止' : '稼働 ' + (total - stopped) + '/' + total
}

export function repairMode(ship: ShipEntity) {
  return priorities[ship.damageControl?.priority ?? 0] ?? '自動'
}

export function smokeStatus(ship: ShipEntity): string {
  const d = ship.damageControl
  if (d?.smoke) return '煙幕中'
  return d?.cooldown ? `再装填${Math.ceil(d.cooldown / second)}秒` : '煙幕'
}

// Commanded speed remains intact so crews return to the ordered speed after repairs.
export function availableSpeed(ship: ShipEntity): number {
  const d = ship.damageControl
  return ship.maxSpeed * (d?.engine ? .55 : 1) * (d?.flood ? .75 : 1)
}

function advance(ship: ShipEntity, cycle: boolean, smoke: boolean): DamageControl {
  const d = ship.damageControl ? { ...ship.damageControl } : initialControl()
  if (cycle) d.priority = (d.priority + 1) % priorities.length
  for (const key of ['jam', 'immunity', 'smoke', 'cooldown', 'magazine'] as const) {
    if (d[key]) d[key]--
  }
  if (smoke && !d.cooldown) {
    d.smoke = SMOKE_DURATION_TICKS
    d.cooldown = SMOKE_COOLDOWN_TICKS
  }
  // Automatic crews work every task equally. A focused task gets two extra
  // work units while routine repairs continue, even during sustained attacks.
  const repair = (amount: number, focus: number, rating = 0) => {
    const work = !d.priority ? 2 : d.priority === focus ? 4 : 1
    // Keep hundredths of work units so fractional rates never delay completion by one tick.
    return Math.max(0, Math.round(amount * 100) - work * (100 + rating)) / 100
  }
  if (d.fire) {
    const pump = ship.weapons.some(w => w.id === 'weapon.secondary.foam' || w.id === 'weapon.secondary.water')
    d.fire = repair(d.fire, 1, ship.systems?.fireControl)
    if (pump) d.fire = Math.max(0, d.fire - 1)
    if (!d.fire) delete d.fireSource
  }
  d.flood = repair(d.flood, 2, ship.systems?.pumping)
  if (!d.flood) delete d.floodSource
  d.engine = repair(d.engine, 3)
  if (Object.keys(d.guns).length) {
    d.guns = { ...d.guns }
    for (const [key, amount] of Object.entries(d.guns)) {
      const remaining = repair(amount, 3)
      if (remaining) d.guns[key] = remaining
      else delete d.guns[key]
    }
  }
  return d
}

export function stepDamageControl(state: CombatState, commands: readonly Command[]): CombatState {
  const repair = commands.some(c => c.actorId === 'ship.player' && c.type === 'repair')
  const deploy = commands.some(c => c.actorId === 'ship.player' && c.type === 'smoke')
  const player = state.entities.get('ship.player')
  // advance() consumes one cooldown tick before applying the command.
  const cloud = deploy && player?.kind === 'ship' && !player.destroyed &&
    (player.damageControl?.cooldown ?? 0) <= 1 ? player.pos : null
  let entities = state.entities
  for (const ship of state.entities.values()) {
    if (ship.kind !== 'ship' || ship.destroyed) continue
    const cycle = repair && ship.id === 'ship.player'
    const smoke = !!cloud && ship.team === 'player' && Math.hypot(ship.pos.x - cloud.x, ship.pos.y - cloud.y) <= 240
    if (!cycle && !smoke && !ship.damageControl) continue
    if (entities === state.entities) entities = new Map(state.entities)
    entities.set(ship.id, { ...ship, damageControl: advance(ship, cycle, smoke) })
  }
  return entities === state.entities ? state : { ...state, entities }
}

/** Called on the projectile step's private map so sinking, scoring and mission checks see the same tick. */
export function applyOngoingDamage(entities: Map<string, Entity>, tick: number, events: CombatEvent[], metrics: Metrics) {
  if (tick % second) return
  for (const ship of entities.values()) {
    if (ship.kind !== 'ship' || ship.destroyed || !ship.damageControl) continue
    let hp = ship.hp
    for (const key of ['fire', 'flood'] as const) {
      const d = ship.damageControl
      const source = key === 'fire' ? d.fireSource : d.floodSource
      if (!d[key] || !source) continue
      const damage = Math.min(hp, Math.ceil(ship.maxHp * (key === 'fire' ? .004 : .006)))
      hp -= damage
      events.push({ tick, type: 'damage.taken', ...source, targetId: ship.id, damage, hitSection: key })
      if (ship.id === 'ship.player') metrics.playerDamageTaken += damage
      if (ship.team === 'enemy') {
        metrics.damageByWeapon = addWeaponTotal(metrics.damageByWeapon, source.weaponId, damage)
      }
      if (!hp) {
        if (ship.team === 'enemy') metrics.enemiesDestroyed++
        events.push({ tick, type: 'entity.destroyed', ...source, targetId: ship.id, position: { ...ship.pos } })
        break
      }
    }
    if (hp !== ship.hp) entities.set(ship.id, { ...ship, hp, destroyed: hp === 0 })
  }
}
