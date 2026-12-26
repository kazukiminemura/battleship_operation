import { isSubmerged } from './enemy-tactics'
import type { CombatState, ShipEntity, EnemyContact, WeatherCondition } from './types'

// Contact persistence: ticks to keep last-known position after losing detection
export const CONTACT_PERSIST_TICKS = 180

// Weather visibility ranges in world units.
const VISIBILITY_CLEAR = 20000
const VISIBILITY_RAIN = 10000

// Get effective detection range based on weather condition
export function effectiveDetectionRange(baseRange: number, weather: WeatherCondition): number {
  // For night, use the ship's base detection range as-is (current distance)
  if (weather === 'night') {
    return baseRange
  }
  // For clear weather: ~20km
  if (weather === 'clear') {
    return VISIBILITY_CLEAR
  }
  // For rain: ~10km
  if (weather === 'rain') {
    return VISIBILITY_RAIN
  }
  return baseRange
}

export function observerRange(ship: ShipEntity, weather: WeatherCondition) {
  if (ship.damageControl?.jam) return 300
  return effectiveDetectionRange(ship.detectionRange, weather) * (1 + (ship.systems?.radar ?? 0) / 200)
}

export function fleetObservers(state: CombatState) {
  return [...state.entities.values()]
    .filter((e): e is ShipEntity => e.kind === 'ship' && e.team === 'player' && !e.destroyed)
    .map(ship => ({ pos: ship.pos, range: observerRange(ship, state.weather), sonar: Math.max(300, (ship.systems?.sonar ?? 0) * 30) }))
}

export function stepDetection(state: CombatState): CombatState {
  const player = state.entities.get('ship.player') as ShipEntity | undefined
  if (!player || player.destroyed) {
    return { ...state, sonarContact: undefined, detectedByPlayer: new Set(), enemyContacts: new Map(state.enemyContacts) }
  }

  const observers = fleetObservers(state)
  const sonarRange = (player.systems?.sonar ?? 0) * 30
  let sonarContact: CombatState['sonarContact']

  const newDetected = new Set<string>()
  const newContacts = new Map<string, EnemyContact>(state.enemyContacts)

  for (const entity of state.entities.values()) {
    if (sonarRange && entity.kind === 'projectile' && !entity.destroyed && entity.weaponType === 'torpedo') {
      const owner = state.entities.get(entity.ownerId)
      if (owner?.kind !== 'ship' || owner.team !== 'enemy') continue
      const dx = entity.pos.x - player.pos.x, dy = entity.pos.y - player.pos.y
      if (dx * (entity.vel.x - player.vel.x) + dy * (entity.vel.y - player.vel.y) >= 0) continue
      const distance = Math.hypot(dx, dy)
      if (distance <= sonarRange && (!sonarContact || distance < sonarContact.distance)) {
        sonarContact = { pos: { ...entity.pos }, distance }
      }
      continue
    }
    if (entity.kind !== 'ship' && entity.kind !== 'building' && entity.kind !== 'aircraft') continue
    const visibleWreck = entity.kind === 'aircraft' && (entity.phase === 'crashing' || entity.phase === 'crashed')
    if (entity.team !== 'enemy' || (entity.destroyed && !visibleWreck)) continue

    const submerged = entity.kind === 'ship' && isSubmerged(entity, state)
    if (observers.some(({ pos, range, sonar }) =>
      (entity.pos.x - pos.x) ** 2 + (entity.pos.y - pos.y) ** 2 <= (submerged ? Math.min(range, sonar) : range) ** 2)) {
      newDetected.add(entity.id)
      if (entity.kind === 'ship') {
        newContacts.set(entity.id, { pos: { ...entity.pos }, tick: state.tick })
      }
    }
  }

  // Expire stale contacts
  for (const [id, contact] of newContacts) {
    const entity = state.entities.get(id)
    if (!entity || (entity as ShipEntity).destroyed || state.tick - contact.tick > CONTACT_PERSIST_TICKS) {
      newContacts.delete(id)
    }
  }

  return { ...state, sonarContact, detectedByPlayer: newDetected, enemyContacts: newContacts }
}

// Returns true if the enemy ship can detect the player this tick
export function enemyCanDetectPlayer(enemy: ShipEntity, player: ShipEntity, weather: WeatherCondition = 'clear'): boolean {
  const dx = player.pos.x - enemy.pos.x
  const dy = player.pos.y - enemy.pos.y
  const dist = Math.sqrt(dx * dx + dy * dy)
  const effectiveRange = enemy.damageControl?.jam || player.damageControl?.smoke ? 300 : effectiveDetectionRange(enemy.detectionRange, weather)
  return dist <= effectiveRange * (1 - (player.systems?.stealth ?? 0) / 200)
}
