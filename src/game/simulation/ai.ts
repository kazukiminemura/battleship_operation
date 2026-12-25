import type { CombatState, ShipEntity, BuildingEntity, Command, Vec3, MapObstacle, WeaponState } from './types'
import { isShip, isBuilding } from './types'
import type { SeededRandom } from './random'
import { getWeaponConfig, WEAPON_CONFIGS, WEAPON_AIM_ERRORS } from './weapon-strategies'
import { isOnLand, MOVEMENT_SCALE, WORLD_SIZE } from './movement'
import { courseBlocked } from './shore-contact'
import { shipContactDimensions } from './ship-contact'
import { enemyCanDetectPlayer } from './detection'
import { planGunRun } from './naval-tactics'
import { superweaponRange } from './superweapon'

const RANGE_MARGIN = 0.85

const ENGAGEMENT_RANGES: Record<string, (enemy: ShipEntity) => number> = {
  'hull.enemy.destroyer.basic': enemy => {
    const gun = enemy.weapons.find(weapon => weapon.type === 'gun')
    return (gun ? getWeaponConfig(gun.id, gun.type).maxRange : WEAPON_CONFIGS.gun.maxRange) * .72
  },
  'hull.cruiser.basic': () => WEAPON_CONFIGS.torpedo.maxRange * RANGE_MARGIN * .7,
  'hull.enemy.boss.dreadnought': () => 1900,
}

export function generateAiCommands(state: CombatState, rng: SeededRandom): Command[] {
  const commands: Command[] = []

  const fleet: ShipEntity[] = [], enemies: ShipEntity[] = []
  for (const entity of state.entities.values()) {
    if (!isShip(entity) || entity.destroyed || entity.hp <= 0) continue
    if (entity.team === 'player') fleet.push(entity)
    else enemies.push(entity)
  }
  const player = fleet.find(ship => ship.id === 'ship.player') ?? fleet[0]
  if (!player) return commands
  const transport = fleet.find(ship => ship.id === 'ship.transport')

  for (const enemy of enemies) {
    const distance = (ship: ShipEntity) => Math.hypot(ship.pos.x - enemy.pos.x, ship.pos.y - enemy.pos.y)
    const flagshipDist = enemyCanDetectPlayer(enemy, player, state.weather) ? distance(player) : Infinity
    let closest = player, closestDist = flagshipDist
    for (const escort of fleet) {
      if (escort === player || !enemyCanDetectPlayer(enemy, escort, state.weather)) continue
      const d = distance(escort)
      if (d < closestDist) { closest = escort; closestDist = d }
    }
    if (closestDist === Infinity) {
      commands.push({ tick: state.tick, actorId: enemy.id, type: 'stop' })
      continue
    }

    const preferredRange = superweaponRange(enemy, state) ?? ENGAGEMENT_RANGES[enemy.templateId]?.(enemy)
    if (preferredRange === undefined) {
      commands.push({ tick: state.tick, actorId: enemy.id, type: 'stop' })
      continue
    }
    // Split the attack: cruisers hunt the transport while destroyers draw the screen.
    const raider = transport && enemy.templateId === 'hull.cruiser.basic' &&
      enemyCanDetectPlayer(enemy, transport, state.weather)
    const focus = raider ? transport : closestDist <= flagshipDist * .75 ? closest : player
    const anchor = state.operation?.kind === 'defend' && enemy.templateId === 'hull.enemy.destroyer.basic'
      ? state.operation.target : undefined
    const maneuver = anchor ? planGunRun(enemy, anchor, 540) : planGunRun(enemy, focus.pos, preferredRange)
    const avoidance = shipCollisionAvoidance(enemy, state)
    const shore = obstacleSteer(enemy, state.mapObstacles)
    const angleDiff = normalizeAngle(maneuver.heading - enemy.angle)
    const steer = shore || avoidance?.steer || (Math.abs(angleDiff) > .05 ? Math.sign(angleDiff) : 0)
    if (steer) commands.push({ tick: state.tick, actorId: enemy.id, type: 'rotate', value: steer * enemy.turnRate })
    commands.push({ tick: state.tick, actorId: enemy.id, type: 'move', value: maneuver.speed * (shore ? 1 : avoidance?.speedFactor ?? 1) })
    for (let slot = 0; slot < enemy.weapons.length; slot++) {
      const weapon = enemy.weapons[slot]!
      if (weapon.cooldownTick > 0 || weapon.ammo <= 0) continue
      const range = getWeaponConfig(weapon.id, weapon.type).maxRange * RANGE_MARGIN
      if (closestDist > range) continue
      const target = distance(focus) > range ? closest : focus
      commands.push({ tick: state.tick, actorId: enemy.id, type: 'fire.slot', value: slot,
        target: enemyAimTarget(enemy, target, weapon, range, distance(target), rng),
      })
    }
  }

  return commands
}

function enemyAimTarget(
  enemy: ShipEntity,
  player: ShipEntity,
  weapon: WeaponState,
  effectiveRange: number,
  dist: number,
  rng: SeededRandom,
): Vec3 {
  const baseError = WEAPON_AIM_ERRORS[weapon.type]
  const shipFactor = enemy.templateId === 'hull.enemy.boss.dreadnought'
    ? 1.45
    : enemy.templateId === 'hull.cruiser.basic'
      ? 1.18
      : 1.0
  const distanceFactor = 0.55 + Math.min(1, dist / Math.max(1, effectiveRange)) * 0.75
  // Heavy cruisers lead the target partway. A change of course still evades the salvo.
  const lead = weapon.id === 'weapon.gun.203mm' ? .6 * dist / getWeaponConfig(weapon.id, weapon.type).speed : 0
  const radius = baseError * shipFactor * distanceFactor
  const angle = rng.nextFloat(0, Math.PI * 2)
  const offset = radius * Math.sqrt(rng.nextFloat(0, 1))

  return {
    x: player.pos.x + player.vel.x * lead + Math.cos(angle) * offset,
    y: player.pos.y + player.vel.y * lead + Math.sin(angle) * offset,
    z: 0,
  }
}

// Search waypoint: north-center of the map, toward typical enemy positions
const SEARCH_WAYPOINT: Vec3 = { x: 5000, y: 3500, z: 0 }

export function generateAutoPilotCommands(state: CombatState): Command[] {
  const player = state.entities.get('ship.player')
  if (!player || !isShip(player)) return []
  const ship = player
  if (!ship.autoPilot) return []

  const actorId = 'ship.player'
  const tick = state.tick
  const cmds: Command[] = []

  const objective = state.operation
  const target = objective?.target ?? findTarget(state, ship) ?? SEARCH_WAYPOINT
  if (objective?.target && (objective.kind === 'recon' || objective.kind === 'defend') &&
      Math.hypot(target.x - ship.pos.x, target.y - ship.pos.y) < 320) {
    return [{ tick, actorId, type: 'stop' }]
  }
  const bearing = Math.atan2(target.y - ship.pos.y, target.x - ship.pos.x)
  const avoidance = shipCollisionAvoidance(ship, state)
  const desired = avoidance ? ship.angle + avoidance.steer * ship.turnRate : bearing
  const maneuver = coastalManeuver(ship, state.mapObstacles, desired) ?? avoidance
  if (maneuver) {
    if (maneuver.steer) cmds.push({ tick, actorId, type: 'rotate', value: maneuver.steer * ship.turnRate })
    cmds.push({ tick, actorId, type: 'move', value: ship.maxSpeed * maneuver.speedFactor })
    return cmds
  }

  const angleDiff = normalizeAngle(bearing - ship.angle)
  if (Math.abs(angleDiff) > 0.05) {
    cmds.push({ tick, actorId, type: 'rotate', value: Math.sign(angleDiff) * ship.turnRate })
  }

  // Slow down while turning hard to keep arc tight; always advance toward target
  const factor = Math.abs(angleDiff) > Math.PI / 2 ? 0.4 : 1.0
  cmds.push({ tick, actorId, type: 'move', value: ship.maxSpeed * factor })

  return cmds
}

function coastalManeuver(ship: ShipEntity, islands: readonly MapObstacle[], desired: number) {
  if (!islands.length || ship.turnRate <= 0) return
  const { length, beam } = shipContactDimensions(ship)
  const turnRadius = ship.maxSpeed * MOVEMENT_SCALE / ship.turnRate
  const ahead = Math.max(length, 2 * turnRadius)
  const delta = normalizeAngle(desired - ship.angle)
  const next = ship.angle + Math.sign(delta) * ship.turnRate
  if (!courseBlocked(ship, ship.angle, ahead, islands)) {
    if (!courseBlocked(ship, next, ahead, islands)) return
    return { steer: 0, speedFactor: .7 }
  }

  const sternX = ship.pos.x - Math.cos(ship.angle) * beam
  const sternY = ship.pos.y - Math.sin(ship.angle) * beam
  const canReverse = sternX >= 0 && sternX <= WORLD_SIZE && sternY >= 0 && sternY <= WORLD_SIZE &&
    !courseBlocked(ship, ship.angle, -beam, islands)
  // Use a wider release threshold so forward/reverse cannot alternate at the bow.
  if (canReverse && ship.speedLevel === 'reverse' && courseBlocked(ship, ship.angle, beam + turnRadius * .6, islands)) {
    return { steer: 0, speedFactor: -.3 }
  }

  // Search both sides of the bow, favouring the current turn over a U-turn.
  let best = Infinity, steer = 0
  for (const side of [-1, 1]) {
    for (let i = 1; i <= 12; i++) {
      const turn = side * i * Math.PI / 12
      if (courseBlocked(ship, ship.angle + turn, ahead, islands)) continue
      const cost = Math.abs(turn) + .75 * Math.abs(normalizeAngle(delta - turn))
      if (cost < best) { best = cost; steer = side }
      break
    }
  }

  // A grounded bow can pin both corners. Make room before swinging the stern.
  const angle = ship.angle + (steer || 1) * ship.turnRate
  if (canReverse && (!steer || courseBlocked(ship, angle, beam, islands))) {
    return { steer: 0, speedFactor: -.3 }
  }
  return { steer: steer || 1, speedFactor: courseBlocked(ship, angle, turnRadius, islands) ? .3 : .7 }
}

function findTarget(state: CombatState, ship: ShipEntity): Vec3 | undefined {
  const enemies = [...state.entities.values()].filter(
    e => isShip(e) && e.team === 'enemy' && !e.destroyed,
  ) as ShipEntity[]

  if (enemies.length > 0) return nearest(ship.pos, enemies.map(e => e.pos))

  const buildings = [...state.entities.values()].filter(
    e => isBuilding(e) && !e.destroyed,
  ) as BuildingEntity[]

  if (buildings.length > 0) return nearest(ship.pos, buildings.map(b => b.pos))

  return undefined
}

export function shipCollisionAvoidance(ship: ShipEntity, state: CombatState): { steer: number; speedFactor: number } | null {
  const own = shipContactDimensions(ship)
  const fx = Math.cos(ship.angle), fy = Math.sin(ship.angle)
  let nearest = Infinity, side = -1
  for (const entity of state.entities.values()) {
    if (!isShip(entity) || entity.id === ship.id || entity.destroyed) continue
    const dx = entity.pos.x - ship.pos.x, dy = entity.pos.y - ship.pos.y
    const ahead = dx * fx + dy * fy
    if (ahead <= 0) continue
    const other = shipContactDimensions(entity)
    const gap = ahead - own.length / 2 - other.length / 2
    if (gap > 340 || gap >= nearest) continue
    const relative = entity.angle - ship.angle
    const clearance = own.beam / 2 + Math.abs(Math.sin(relative)) * other.length / 2 + Math.abs(Math.cos(relative)) * other.beam / 2 + 45
    const lateral = dx * -fy + dy * fx
    if (Math.abs(lateral) > clearance) continue
    nearest = gap
    side = lateral >= 0 ? -1 : 1
  }
  return nearest < Infinity ? { steer: side, speedFactor: nearest < 80 ? .25 : .6 } : null
}

export function obstacleSteer(ship: ShipEntity, obstacles: readonly MapObstacle[]): number {
  const dimensions = shipContactDimensions(ship)
  const lookahead = dimensions.length / 2 + Math.max(180, Math.abs(ship.speed) * 45)
  const margin = dimensions.beam / 2 + 35
  const fx = Math.cos(ship.angle), fy = Math.sin(ship.angle)
  for (const fraction of [.4, .7, 1]) for (const offset of [-margin, 0, margin]) {
    const x = ship.pos.x + fx * lookahead * fraction - fy * offset
    const y = ship.pos.y + fy * lookahead * fraction + fx * offset
    const coast = obstacles.find(obstacle => isOnLand(x, y, [obstacle]))
    if (!coast) continue
    const rel = normalizeAngle(Math.atan2(coast.y - ship.pos.y, coast.x - ship.pos.x) - ship.angle)
    return rel >= 0 ? -1 : 1
  }
  return 0
}


function nearest(from: Vec3, positions: Vec3[]): Vec3 {
  return positions.reduce((best, p) => {
    const d1 = (p.x - from.x) ** 2 + (p.y - from.y) ** 2
    const d2 = (best.x - from.x) ** 2 + (best.y - from.y) ** 2
    return d1 < d2 ? p : best
  })
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
}
