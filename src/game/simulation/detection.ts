import { modelDimensions, SHIP_SHAPES } from '../data/ship-dimensions'
import { isSubmarine } from './anti-submarine'
import { isSubmerged } from './enemy-tactics'
import { missileDetectionRange, radarDetectionRange, sonarDetectionRange } from '../data/system-ratings'
import { mineKind } from './mines'
import { isDepthCharge, isSeabedBase } from './depth-charge'
import type { CombatState, ShipEntity, EnemyContact, WeatherCondition } from './types'

// Contact persistence: ticks to keep last-known position after losing detection
export const CONTACT_PERSIST_TICKS = 180
export const RADAR_CONTACT_TICKS = 120

export function radarSweepAngle(tick: number) {
  return (tick * 0.055) % (Math.PI * 2)
}

export function radarStrength(angle: number, sweep: number) {
  const diff = Math.abs(angle - sweep) % (Math.PI * 2)
  return Math.max(0, 1 - Math.min(diff, Math.PI * 2 - diff) / 0.42)
}

export function activeRadar(ship: ShipEntity) {
  return !ship.destroyed && !ship.damageControl?.jam && (ship.systems?.radar ?? 0) > 0
}

// Meteorological visibility in metres. Night lookouts retain their ship-specific limit.
export function effectiveDetectionRange(baseRange: number, weather: WeatherCondition): number {
  return weather === 'clear' ? 20_000 : weather === 'rain' ? 5_000 : Math.min(baseRange, 5_000)
}

// Estimate the visible superstructure from unscaled hull length, not the enlarged render model.
function lookoutHeight(ship: Pick<ShipEntity, 'templateId'>) {
  if (isSubmarine(ship)) return 4
  const length = modelDimensions(ship.templateId, SHIP_SHAPES[ship.templateId] ?? 'destroyer').l
  return Math.max(4, Math.min(25, length / 10))
}

export function visualShipRange(observer: ShipEntity, target: Pick<ShipEntity, 'templateId'>, weather: WeatherCondition) {
  const visibility = effectiveDetectionRange(observer.detectionRange, weather)
  if (visibility <= 4000) return visibility
  const height = lookoutHeight(target)
  // Require the upper three quarters above the horizon and a 1 mrad silhouette.
  const horizon = 2.08 * 1852 * (Math.sqrt(lookoutHeight(observer)) + Math.sqrt(height / 4))
  return Math.min(visibility, horizon, height * 1000)
}

export function radarRange(ship: ShipEntity, weather: WeatherCondition) {
  return activeRadar(ship) ? radarDetectionRange(ship.systems!.radar, weather) : 0
}

function radarSignature(ship: ShipEntity) {
  switch (ship.templateId) {
    case 'hull.enemy.boat':
    case 'hull.enemy.patrol':
    case 'hull.enemy.torpedo-boat':
    case 'hull.enemy.missile-boat': return 0.4
    case 'hull.enemy.light-carrier': return 1
  }
  if (isSubmarine(ship)) return 0.4
  switch (SHIP_SHAPES[ship.templateId]) {
    case 'destroyer': return 0.7
    case 'cruiser': return 0.85
    default: return 1
  }
}

export function observerRange(ship: ShipEntity, weather: WeatherCondition) {
  if (ship.damageControl?.jam) return 300
  return Math.max(effectiveDetectionRange(ship.detectionRange, weather), radarRange(ship, weather))
}

export function missileRange(ship: ShipEntity, weather: WeatherCondition) {
  return Math.min(observerRange(ship, weather), missileDetectionRange(ship.systems?.radar ?? 0))
}

export function torpedoRange(ship: ShipEntity) {
  return sonarDetectionRange(ship.systems?.sonar ?? 0)
}

export function fleetObservers(state: CombatState) {
  return [...state.entities.values()]
    .filter((e): e is ShipEntity => e.kind === 'ship' && e.team === 'player' && !e.destroyed)
    .map(ship => ({ ship, pos: ship.pos, range: observerRange(ship, state.weather), sonar: Math.max(300, torpedoRange(ship)) }))
}

export function stepDetection(state: CombatState): CombatState {
  const player = state.entities.get('ship.player') as ShipEntity | undefined
  if (!player || player.destroyed) {
    return { ...state, sonarContact: undefined, missileContact: undefined, detectedThreatIds: [], detectedByPlayer: new Set(), radarLocks: new Map(), enemyContacts: new Map(state.enemyContacts) }
  }

  const observers = fleetObservers(state)
  const sonarRange = torpedoRange(player)
  const detectedThreatIds: string[] = []
  let sonarContact: CombatState['sonarContact']
  const missileRadius = missileRange(player, state.weather)
  let missileContact: CombatState['missileContact']

  const radarLocks = new Map<string, number>()
  const sweep = radarSweepAngle(state.tick)
  const maxRadarRange = radarRange(player, state.weather)
  const newDetected = new Set<string>()
  const newContacts = new Map<string, EnemyContact>(state.enemyContacts)

  for (const entity of state.entities.values()) {
    if (entity.kind === 'projectile' && !entity.destroyed &&
      (entity.weaponType === 'missile' || (sonarRange && entity.weaponType === 'torpedo'))) {
      const owner = state.entities.get(entity.ownerId)
      if ((owner?.kind !== 'ship' && owner?.kind !== 'building') || owner.team !== 'enemy') continue
      if (entity.weaponType === 'torpedo' && (mineKind(entity.weaponId) || isDepthCharge(entity.weaponId))) continue
      const dx = entity.pos.x - player.pos.x, dy = entity.pos.y - player.pos.y
      const range = entity.weaponType === 'missile' ? missileRadius : sonarRange
      if (dx * dx + dy * dy > range * range) continue
      // Plot every contact. Only closing threats trigger the nearest-contact warning.
      detectedThreatIds.push(entity.id)
      if (dx * (entity.vel.x - player.vel.x) + dy * (entity.vel.y - player.vel.y) >= 0) continue
      const distance = Math.hypot(dx, dy)
      if (entity.weaponType === 'missile') {
        if (!missileContact || distance < missileContact.distance) {
          missileContact = { pos: { ...entity.pos }, distance }
        }
      } else if (!sonarContact || distance < sonarContact.distance) {
        sonarContact = { pos: { ...entity.pos }, distance }
      }
      continue
    }
    if (entity.kind !== 'ship' && entity.kind !== 'building' && entity.kind !== 'aircraft') continue
    const visibleWreck = entity.kind === 'aircraft' && (entity.phase === 'crashing' || entity.phase === 'crashed')
    if (entity.team !== 'enemy' || (entity.destroyed && !visibleWreck)) continue

    const submerged = entity.kind === 'ship' && isSubmerged(entity, state)
    const seabed = entity.kind === 'building' && isSeabedBase(entity.templateId)
    if (maxRadarRange && !entity.destroyed && !submerged && !seabed) {
      const lockRange = entity.kind === 'ship' ? Math.round(maxRadarRange * radarSignature(entity)) : maxRadarRange
      const dx = entity.pos.x - player.pos.x, dy = entity.pos.y - player.pos.y
      if (dx * dx + dy * dy <= lockRange * lockRange) {
        const last = state.radarLocks.get(entity.id)
        if (radarStrength(Math.atan2(dy, dx), sweep) > 0.72) radarLocks.set(entity.id, state.tick)
        else if (last !== undefined && state.tick >= last && state.tick - last <= RADAR_CONTACT_TICKS) radarLocks.set(entity.id, last)
      }
    }
    if (!radarLocks.has(entity.id) && !observers.some(({ ship, pos, range, sonar }) => {
      const limit = submerged ? sonar : entity.kind === 'ship'
        ? visualShipRange(ship, entity, state.weather)
        : effectiveDetectionRange(ship.detectionRange, state.weather)
      return (entity.pos.x - pos.x) ** 2 + (entity.pos.y - pos.y) ** 2 <= Math.min(range, limit) ** 2
    })) continue
    newDetected.add(entity.id)
    if (entity.kind === 'ship') {
      newContacts.set(entity.id, { pos: { ...entity.pos }, tick: state.tick })
    }
  }

  // Expire stale contacts
  for (const [id, contact] of newContacts) {
    const entity = state.entities.get(id)
    if (!entity || (entity as ShipEntity).destroyed || state.tick - contact.tick > CONTACT_PERSIST_TICKS) {
      newContacts.delete(id)
    }
  }

  return { ...state, sonarContact, missileContact, detectedThreatIds, detectedByPlayer: newDetected, radarLocks, enemyContacts: newContacts }
}

// Returns true if the enemy ship can detect the player this tick
export function enemyCanDetectPlayer(enemy: ShipEntity, player: ShipEntity, weather: WeatherCondition = 'clear'): boolean {
  const dx = player.pos.x - enemy.pos.x
  const dy = player.pos.y - enemy.pos.y
  const dist = Math.sqrt(dx * dx + dy * dy)
  const effectiveRange = enemy.damageControl?.jam || player.damageControl?.smoke ? 300 : visualShipRange(enemy, player, weather)
  return dist <= effectiveRange * (1 - (player.systems?.stealth ?? 0) / 200)
}
