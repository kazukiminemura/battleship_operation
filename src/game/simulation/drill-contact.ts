import { bowDrill } from '../data/bow-drill'
import { isSubmerged } from './anti-submarine'
import { applyDamage, checkDestroyed } from './damage'
import { hullEntry } from './laser-contact'
import type { contactEnvelope } from './ship-contact'
import { firstShoreImpact } from './shore-contact'
import { TICKS_PER_SECOND } from './ticker'
import type { CombatState, ShipEntity } from './types'

export function drillAttack(ship: ShipEntity, state: CombatState, { length, beam }: ReturnType<typeof contactEnvelope>) {
  if (ship.team !== 'player' || ship.destroyed || ship.speed <= 0) return
  const drill = bowDrill(ship)
  if (!drill) return
  const reach = length * drill.reach
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  const base = { x: ship.pos.x + c * length / 2, y: ship.pos.y + s * length / 2, z: 0 }
  const tip = { x: base.x + c * reach, y: base.y + s * reach, z: 0 }
  const power = drill.damage * (1 + Math.min(1, ship.speed / Math.max(.01, ship.maxSpeed)))
  const radius = beam * drill.diameter / 2
  const left = { x: base.x - radius * s, y: base.y + radius * c, z: 0 }
  const right = { x: base.x + radius * s, y: base.y - radius * c, z: 0 }
  const edges = [[tip, left], [tip, right], [left, right]] as const

  function contact(target: ShipEntity, targetRadius: number) {
    const dx = target.pos.x - base.x, dy = target.pos.y - base.y
    const forward = dx * c + dy * s, lateral = Math.abs(dy * c - dx * s)
    if (forward < -targetRadius || forward > reach + targetRadius || lateral > radius + targetRadius) return
    // Small hulls can sit inside the triangle without crossing an edge.
    if (forward >= 0 && forward <= reach && lateral <= radius * (1 - forward / reach)) return { ...target.pos }
    for (const [from, to] of edges) {
      const t = hullEntry(target, from, to)
      if (t <= 1) return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: 0 }
    }
  }

  return (target: ShipEntity, targetRadius: number) => {
    if (target.team !== 'enemy' || target.destroyed || isSubmerged(target, state)) return
    if (target.lastDrillTick !== undefined && state.tick - target.lastDrillTick < TICKS_PER_SECOND / 2) return
    const position = contact(target, targetRadius)
    if (!position || firstShoreImpact(base, position, state.mapObstacles)) return
    const updated = checkDestroyed(applyDamage({ ...target, lastDrillTick: state.tick }, power))
    return { updated, position, damage: target.hp - updated.hp }
  }
}
