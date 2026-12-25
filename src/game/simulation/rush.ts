import type { CombatState, Command, RushState } from './types'
import { TICKS_PER_SECOND } from './ticker'
import { generateAutoFireCommands } from './player-auto-commands'

export const RUSH_TICKS = 5 * TICKS_PER_SECOND
export const CHAIN_TICKS = 6 * TICKS_PER_SECOND
export const initialRush: Readonly<RushState> = {
  charge: 100, armed: false, until: 0, limit: 0, chain: 0, chainUntil: 0, best: 0, score: 0,
}

export function prepareRush(state: CombatState, orders: Command[]): CombatState {
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship' || player.destroyed) return state
  const rush = { ...(state.rush ?? initialRush) }
  if (state.tick >= rush.chainUntil) rush.chain = 0
  if (rush.charge === 100 && orders.some(c => c.actorId === player.id && c.type === 'rush')) rush.armed = !rush.armed
  if (!rush.armed) return { ...state, rush }

  // Reserve until a visible target is in range and arc, without consuming the reload.
  const weapons = player.weapons.map(w => w.type === 'aa' ? w : { ...w, cooldownTick: 0 })
  const entities = new Map(state.entities)
  entities.set(player.id, { ...player, weapons })
  const candidate = { ...state, entities }
  const targets = generateAutoFireCommands(candidate, true)
  if (!targets.some(c => weapons[c.value!]?.type !== 'aa')) return { ...state, rush }
  rush.armed = false
  rush.charge = 0
  rush.until = state.tick + RUSH_TICKS
  rush.limit = rush.until + 3 * TICKS_PER_SECOND
  return { ...candidate, rush, eventLog: [...state.eventLog, { tick: state.tick, type: 'rush.started', sourceId: player.id }] }
}

// Credit each target once per tick using actual HP lost, including armour and overkill.
export function scoreSalvo(before: CombatState, after: CombatState): CombatState {
  if (!after.rush || !after.eventLog.length) return after
  const rush = { ...after.rush }
  const events = [...after.eventLog]
  const credited = new Set<string>()
  const active = after.tick < rush.until
  for (const event of after.eventLog) {
    if (!event.targetId || credited.has(event.targetId)) continue
    const direct = event.type === 'weapon.hit' && event.sourceId === 'ship.player'
    const chainBlast = event.type === 'damage.taken' && event.sourceId?.includes('.port.')
    const splash = event.type === 'damage.taken' && event.sourceId === 'ship.player' &&
      (event.blastRadius || event.hitSection === 'fire' || event.hitSection === 'flood')
    if (!direct && !chainBlast && !splash) continue
    // A later direct hit on the same tick still earns the charge.
    if (splash && after.eventLog.some(e => e.type === 'weapon.hit' && e.sourceId === 'ship.player' && e.targetId === event.targetId)) continue
    const target = after.entities.get(event.targetId)
    const previous = before.entities.get(event.targetId)
    if (!target || !previous || !('hp' in previous) || previous.destroyed ||
        (target.kind !== 'ship' && target.kind !== 'building' && target.kind !== 'aircraft') ||
        target.team !== 'enemy' || previous.hp <= target.hp) continue
    credited.add(target.id)
    const killed = target.destroyed
    if (killed) {
      rush.chain++
      rush.best = Math.max(rush.best, rush.chain)
      if (active) rush.until = Math.min(rush.limit, rush.until + TICKS_PER_SECOND)
    }
    rush.chainUntil = after.tick + CHAIN_TICKS
    const bonus = target.kind === 'ship' ? 1000 : target.kind === 'aircraft' ? 250 : 150
    const points = Math.ceil(previous.hp - target.hp) + (killed ? bonus * Math.min(10, rush.chain) : 0)
    rush.score += points
    if (killed) events.push({ tick: after.tick, type: 'rush.kill', targetId: target.id, position: { ...target.pos }, points })
    if (direct && !active && rush.charge < 100) {
      rush.charge = Math.min(100, rush.charge + 10 + (killed ? 20 : 0))
      if (rush.charge === 100) events.push({ tick: after.tick, type: 'rush.ready' })
    }
  }
  return { ...after, rush, eventLog: events }
}
