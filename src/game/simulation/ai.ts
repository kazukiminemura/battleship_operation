import type { CombatState, ShipEntity, BuildingEntity, Command, Vec3, MapObstacle, WeaponState } from './types'
import { isShip, isBuilding } from './types'
import type { SeededRandom } from './random'
import { getWeaponConfig, WEAPON_CONFIGS, WEAPON_AIM_ERRORS } from './weapon-strategies'
import { isOnLand, movementScale, WORLD_SIZE } from './movement'
import { courseBlocked } from './shore-contact'
import { coastalWaypoint } from './coastal-route'
import { TRANSPORT_ID } from './escort-deployment'
import { screenHeading, stationFor } from './escort-formation'
import { shipContactDimensions } from './ship-contact'
import { enemyCanDetectPlayer } from './detection'
import { enemyTactics, isSubmerged } from './enemy-tactics'
import { isInterceptableProjectile } from './interception'
import { planGunRun } from './naval-tactics'
import { predictLeadPosition } from './player-auto-commands'
import { superweaponRange } from './superweapon'
import { campaignStages } from '../data/campaign-stages'
import { chartPoint } from '../data/sea-scale'
import { TICKS_PER_SECOND as second } from './ticker'

const RANGE_MARGIN = 0.85

const ENGAGEMENT_RANGES: Record<string, (enemy: ShipEntity) => number> = {
  'hull.enemy.boat': () => 600,
  'hull.enemy.patrol': () => 850,
  'hull.enemy.destroyer.basic': enemy => {
    const gun = enemy.weapons.find(weapon => weapon.type === 'gun')
    return Math.min(6000, gun ? getWeaponConfig(gun.id, gun.type).maxRange : WEAPON_CONFIGS.gun.maxRange) * .72
  },
  'hull.cruiser.basic': () => WEAPON_CONFIGS.torpedo.maxRange * RANGE_MARGIN * .7,
  'hull.enemy.boss.dreadnought': () => 1900,
}

export function generateAiCommands(state: CombatState, rng: SeededRandom): Command[] {
  const commands: Command[] = []
  if (state.entryPath?.length) return commands
  const elapsed = state.tick - (state.engagementTick ?? 0)

  const fleet: ShipEntity[] = [], enemies: ShipEntity[] = []
  for (const entity of state.entities.values()) {
    if (!isShip(entity)) continue
    // Keep sunk slots so a sinking cannot reassign the next wave or wing.
    if (entity.team === 'enemy') enemies.push(entity)
    else if (!entity.destroyed && entity.hp > 0) fleet.push(entity)
  }
  const player = fleet.find(ship => ship.id === 'ship.player') ?? fleet[0]
  if (!player) return commands
  const transport = fleet.find(ship => ship.id === TRANSPORT_ID)
  const convoy = state.opening === 'convoy' ? enemies.filter(ship =>
    ship.templateId === 'hull.enemy.transport' && !ship.destroyed && ship.hp > 0) : []

  for (const [index, enemy] of enemies.entries()) {
    if (enemy.destroyed || enemy.hp <= 0) continue
    if (enemy.templateId === 'hull.enemy.transport') {
      // The northern shipping lane runs west to an anchorage. Stop before
      // the map edge even if the player never approaches the convoy.
      const speed = elapsed < 90 * second ? enemy.maxSpeed * .6 : 0
      commands.push({ tick: state.tick, actorId: enemy.id, type: 'move', value: speed })
      continue
    }
    const number = Number(enemy.id.split('.').pop()) || 0
    const distance = (ship: ShipEntity) => Math.hypot(ship.pos.x - enemy.pos.x, ship.pos.y - enemy.pos.y)
    const flagshipDist = enemyCanDetectPlayer(enemy, player, state.weather) ? distance(player) : Infinity
    let closest = player, closestDist = flagshipDist
    let blocker: ShipEntity | undefined, picket: ShipEntity | undefined
    const dx = player.pos.x - enemy.pos.x, dy = player.pos.y - enemy.pos.y
    let picketDist = Infinity, blockerDist = flagshipDist
    let visibleEscorts = 0
    for (const escort of fleet) {
      if (escort === player || !enemyCanDetectPlayer(enemy, escort, state.weather)) continue
      const d = distance(escort)
      if (d < closestDist) { closest = escort; closestDist = d }
      if (escort === transport) continue
      visibleEscorts++
      if (d < picketDist) { picket = escort; picketDist = d }
      // A visible escort crossing the line of fire draws the salvo even
      // when it isn't 25% closer than the flagship.
      if (d >= blockerDist || !Number.isFinite(flagshipDist)) continue
      const x = escort.pos.x - enemy.pos.x, y = escort.pos.y - enemy.pos.y
      if (x * dx + y * dy > 0 && Math.abs(x * dy - y * dx) <= 150 * flagshipDist) {
        blocker = escort
        blockerDist = d
      }
    }
    // The reserve holds outside combat until its wave, but reacts to a close approach.
    // At Battery Island alternate whole columns across class boundaries.
    const reserve = state.stage === 38 ? index % 2 === 1 :
      state.stage >= 11 && state.stage <= 60 && number && number % 3 === 0
    const delay = state.stage === 38 ? (index % 4 === 1 ? 25 : 50) :
      (state.operation?.kind === 'defend' ? 5 : 9) * (number % 2 + 1)
    if (reserve && elapsed < delay * second && closestDist > 3000) {
      commands.push({ tick: state.tick, actorId: enemy.id, type: 'stop' })
      continue
    }

    const tactics = enemyTactics[enemy.templateId]
    const preferredRange = superweaponRange(enemy, state) ?? tactics?.range(enemy) ?? ENGAGEMENT_RANGES[enemy.templateId]?.(enemy)
    if (preferredRange === undefined) {
      commands.push({ tick: state.tick, actorId: enemy.id, type: 'stop' })
      continue
    }
    // Split the attack: cruisers hunt the transport while destroyers draw the screen.
    const raider = transport && (tactics?.role === 'raider' || enemy.templateId === 'hull.cruiser.basic') &&
      enemyCanDetectPlayer(enemy, transport, state.weather)
    // Split a large visible screen in the last chapter. Wing ships engage
    // its near edge while the centre keeps pressure on the flagship.
    const wing = index % 3 !== 0
    const flank = wing && state.stage >= 51 && state.stage <= 60 && visibleEscorts >= 4
    const engageScreen = flank || (wing && state.stage === 38)
    const priority = engageScreen && picketDist <= flagshipDist + 1200 ? picket : undefined
    const focus = raider ? transport : blocker ?? priority ?? (closestDist <= flagshipDist * .75 ? closest : player)
    const screen = tactics?.role === 'screen' || enemy.templateId === 'hull.enemy.destroyer.basic'
    const anchor = state.operation?.kind === 'defend' && screen
      ? state.operation.target : undefined
    const cargo = convoy.length && screen
      ? convoy[Math.min(number, convoy.length) - 1] : undefined
    let maneuver: ReturnType<typeof planGunRun>
    if (cargo && (closestDist > 2000 || distance(cargo) > 1500)) {
      // Match the freighter's velocity at a station on its seaward flank.
      // Break formation to intercept, but don't chase a decoy across the map.
      // After a sinking, spread extra escorts astern of the last freighter.
      const astern = Math.max(0, number - convoy.length) * 650
      const vx = cargo.vel.x + (cargo.pos.x + astern - enemy.pos.x) / 60
      const vy = cargo.vel.y + (cargo.pos.y - 600 - enemy.pos.y) / 60
      const speed = Math.min(enemy.maxSpeed, Math.hypot(vx, vy) / movementScale(state))
      maneuver = { heading: speed > .01 ? Math.atan2(vy, vx) : enemy.angle, speed }
    } else if (anchor) maneuver = planGunRun(enemy, anchor, 540)
    else if (closestDist === Infinity) {
      // Without a contact, sweep the central shipping lane independently of the player's position.
      const lane = channel(state)
      const course = elapsed >= 25 * second ? coastalWaypoint(enemy.pos, lane, state.mapObstacles) : lane
      maneuver = planGunRun(enemy, course, course === lane ? 600 + number % 3 * 320 : 0)
    } else if (state.stage >= 11 && number && !raider) {
      const cruiser = enemy.templateId === 'hull.cruiser.basic'
      const range = cruiser && number % 2 === 0 ? 780 : cruiser ? 1750 : preferredRange
      // Once the opening formation disperses, route around headlands instead of
      // repeatedly steering straight into the coast on long approaches.
      const distant = distance(focus) > 3200
      const course = distant && elapsed >= 25 * second
        ? coastalWaypoint(enemy.pos, focus.pos, state.mapObstacles) : focus.pos
      maneuver = planGunRun(enemy, course, course === focus.pos ? range : 0)
      if (course === focus.pos && distant) maneuver.heading += flank ? (index % 3 === 1 ? .65 : -.65) : (number % 2 ? .34 : -.34)
    } else maneuver = planGunRun(enemy, focus.pos, preferredRange)
    const avoidance = shipCollisionAvoidance(enemy, state)
    const coastEscape = elapsed >= 25 * second && enemy.speed < 1
      ? coastalManeuver(enemy, state, maneuver.heading) : undefined
    const shore = coastEscape ? 0 : obstacleSteer(enemy, state.mapObstacles)
    const angleDiff = normalizeAngle(maneuver.heading - enemy.angle)
    const steer = coastEscape?.steer ?? (shore || avoidance?.steer || (Math.abs(angleDiff) > .05 ? Math.sign(angleDiff) : 0))
    if (steer) commands.push({ tick: state.tick, actorId: enemy.id, type: 'rotate', value: steer * enemy.turnRate })
    commands.push({ tick: state.tick, actorId: enemy.id, type: 'move', value: maneuver.speed * (coastEscape?.speedFactor ?? (shore ? 1 : avoidance?.speedFactor ?? 1)) })
    if (isSubmerged(enemy, state)) continue
    for (const [slot, weapon] of enemy.weapons.entries()) {
      if (weapon.cooldownTick > 0 || weapon.ammo <= 0) continue
      const config = getWeaponConfig(weapon.id, weapon.type)
      const range = config.maxRange * RANGE_MARGIN
      if (weapon.type === 'aa' && tactics?.role === 'air-defense') {
        const target = interceptionTarget(state, enemy, range, config.speed)
        if (target) commands.push({ tick: state.tick, actorId: enemy.id, type: 'fire.slot', value: slot, target })
        continue
      }
      if (closestDist > range) continue
      const target = distance(focus) > range ? closest : focus
      commands.push({ tick: state.tick, actorId: enemy.id, type: 'fire.slot', value: slot,
        target: enemyAimTarget(enemy, target, weapon, range, distance(target), state.stage, rng),
      })
    }
  }

  return commands
}

function interceptionTarget(state: CombatState, ship: ShipEntity, range: number, speed: number) {
  let target: Vec3 | undefined
  let nearest = range
  for (const projectile of state.entities.values()) {
    if (projectile.kind !== 'projectile' || !isInterceptableProjectile(projectile)) continue
    const owner = state.entities.get(projectile.ownerId)
    if (owner?.kind !== 'ship' || owner.team !== 'player') continue
    const distance = Math.hypot(projectile.pos.x - ship.pos.x, projectile.pos.y - ship.pos.y)
    if (distance >= nearest) continue
    const aim = predictLeadPosition(ship.pos, projectile, speed)
    if (Math.hypot(aim.x - ship.pos.x, aim.y - ship.pos.y) > range) continue
    nearest = distance
    target = aim
  }
  return target
}

function enemyAimTarget(
  enemy: ShipEntity,
  player: ShipEntity,
  weapon: WeaponState,
  effectiveRange: number,
  dist: number,
  stage: number,
  rng: SeededRandom,
): Vec3 {
  const baseError = WEAPON_AIM_ERRORS[weapon.type]
  const shipFactor = enemy.templateId === 'hull.enemy.boss.dreadnought'
    ? 1.45
    : enemy.templateId === 'hull.cruiser.basic'
      ? 1.18
      : 1.0
  const distanceFactor = 0.55 + Math.min(1, dist / Math.max(1, effectiveRange)) * 0.75
  // The return voyage uses the fleet's own constant-course solution. A turn
  // after launch still invalidates it, even for the final chapter's crews.
  const tracking = weapon.id === 'weapon.gun.203mm.patrol' ? .96 : weapon.id === 'weapon.missile.cruise.cl' ? .85 : 0
  const trained = stage >= 31 && (weapon.type === 'gun' || weapon.type === 'missile')
  const speed = getWeaponConfig(weapon.id, weapon.type).speed
  let x = player.pos.x, y = player.pos.y
  let scatter = tracking ? .42 : 1
  if (trained) {
    const aim = predictLeadPosition(enemy.pos, player, speed)
    const lead = tracking ? 1 : stage <= 40 ? .8 : stage <= 50 ? .9 : 1
    x += (aim.x - x) * lead
    y += (aim.y - y) * lead
    scatter = tracking ? .36 : stage <= 40 ? .65 : stage <= 50 ? .52 : .42
  } else if (tracking) {
    const lead = tracking * dist / speed
    x += player.vel.x * lead
    y += player.vel.y * lead
  }
  const jamming = weapon.type === 'missile' ? player.systems?.electronic ?? 0 : 0
  // A long-range contact has additional bearing uncertainty. Keep close
  // gunfire and guided weapons on their original targeting rules.
  const bearingError = weapon.type === 'gun' ? Math.max(0, dist - 3000) * .015 : 0
  const radius = (baseError * shipFactor * distanceFactor + bearingError) * scatter * (1 + jamming / 100)
  const angle = rng.nextFloat(0, Math.PI * 2)
  const offset = radius * Math.sqrt(rng.nextFloat(0, 1))

  return {
    x: x + Math.cos(angle) * offset,
    y: y + Math.sin(angle) * offset,
    z: 0,
  }
}

// Patrols converge on the campaign's inner sea, regardless of approach distance.
const debugChannel: Vec3 = { x: 8000, y: 8000, z: 0 }
const channels = campaignStages.map(chart => ({ ...chartPoint(chart.origin, 8000, 8000), z: 0 }))

function channel(state: CombatState) {
  return channels[state.stage - 1] ?? debugChannel
}

function searchPoint(state: CombatState): Vec3 {
  // The briefing supplies a reported starting area, never a moving enemy's coordinates.
  const chart = campaignStages[state.stage - 1]
  if (!chart) return debugChannel
  const campaignChannel = channel(state)
  const elapsed = state.tick - (state.engagementTick ?? 0)
  if (state.flagshipGoal && chart.boss && elapsed < 50 * second) return { ...chart.boss, z: 0 }
  if (elapsed < 45 * second) return campaignChannel
  const leg = Math.floor((elapsed - 45 * second) / (26 * second))
  // Sweep back through the shipping lane between reports in poor visibility.
  if (state.weather === 'night' && leg % 2 === 1) return campaignChannel
  const index = state.weather === 'night' ? leg / 2 : leg
  const point = chart.patrols[index % (chart.patrols.length + 1)]
  return point ? { x: point[0], y: point[1], z: 0 } : campaignChannel
}

export function generateAutoPilotCommands(state: CombatState): Command[] {
  const player = state.entities.get('ship.player')
  if (!player || !isShip(player)) return []
  const ship = player
  if (!ship.autoPilot) return []

  const actorId = 'ship.player'
  const tick = state.tick
  const cmds: Command[] = []

  const exit = state.extraction?.target
  const objective = exit ? undefined : state.operation
  const waypoint = exit ? undefined : state.entryPath?.[0]
  // Keep the helm on the objective even when the gunners acquire a closer
  // defender. The convoy moves away from the original rendezvous after entry.
  let destination = objective?.target
  let cruiseSpeed = ship.maxSpeed
  if (!waypoint && objective?.kind === 'escort') {
    const convoy = state.entities.get(TRANSPORT_ID)
    if (convoy?.kind === 'ship' && !convoy.destroyed) {
      const station = stationFor(convoy, { forward: 620, side: 0 })
      destination = station
      if (Math.hypot(station.x - ship.pos.x, station.y - ship.pos.y) < 200) {
        destination = stationFor(convoy, { forward: 1020, side: 0 })
        cruiseSpeed = Math.min(cruiseSpeed, convoy.targetSpeed)
      }
    }
  }
  const target = waypoint ? { ...waypoint, z: 0 } : exit ?? destination ?? findTarget(state, ship) ?? searchPoint(state)
  if (!waypoint && objective?.target && (objective.kind === 'recon' || objective.kind === 'defend') &&
      Math.hypot(target.x - ship.pos.x, target.y - ship.pos.y) < 320) {
    return [{ tick, actorId, type: 'stop' }]
  }
  // Recheck the current leg from the actual position after a collision or
  // evasion, including during entry and time-limited raids.
  const course = coastalWaypoint(ship.pos, target, state.mapObstacles, ship)
  const bearing = Math.atan2(course.y - ship.pos.y, course.x - ship.pos.x)
  const avoidance = shipCollisionAvoidance(ship, state)
  const desired = avoidance ? ship.angle + avoidance.steer * ship.turnRate : bearing
  // A cape beside the bow can block the normal turning circle. Back away until
  // the helm can swing, then pivot before accelerating into the new channel.
  if ((exit || (course !== target && Math.abs(ship.speed) < .5)) && Math.abs(normalizeAngle(bearing - ship.angle)) > .35) {
    const turn = Math.sign(normalizeAngle(bearing - ship.angle)) * ship.turnRate
    if (courseBlocked(ship, ship.angle + turn, 0, state.mapObstacles)) {
      // A reef beside the stern blocks both a pivot and backing away.
      // Move the bow ahead until the stern has room to swing clear.
      if (exit && courseBlocked(ship, ship.angle, -1, state.mapObstacles)) {
        return [{ tick, actorId, type: 'move', value: .3 * ship.maxSpeed }]
      }
      return [{ tick, actorId, type: 'move', value: -.3 * ship.maxSpeed }]
    }
    return [{ tick, actorId, type: 'rotate', value: turn }, { tick, actorId, type: 'stop' }]
  }
  const maneuver = coastalManeuver(ship, state, desired) ?? avoidance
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
  cmds.push({ tick, actorId, type: 'move', value: cruiseSpeed * factor })

  return cmds
}

function coastalManeuver(ship: ShipEntity, state: CombatState, desired: number) {
  const islands = state.mapObstacles
  if (!islands.length || ship.turnRate <= 0) return
  const { length, beam } = shipContactDimensions(ship)
  const turnRadius = ship.maxSpeed * movementScale(state) / ship.turnRate
  const ahead = Math.max(length, 4 * turnRadius)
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
  if (canReverse && ship.speedLevel === 'reverse' && courseBlocked(ship, ship.angle, turnRadius * .6 + beam, islands)) {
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
    e => isShip(e) && e.team === 'enemy' && !e.destroyed && state.detectedByPlayer.has(e.id),
  ) as ShipEntity[]

  // Break off long chases around islands when the port is an alternative objective.
  const contact = enemies.length ? nearest(ship.pos, enemies.map(e => e.pos))
    : state.enemyContacts.size ? nearest(ship.pos, [...state.enemyContacts.values()].map(c => c.pos)) : undefined
  if (!state.facilityGoal || (contact && state.tick - (state.engagementTick ?? 0) < 90 * second)) return contact
  const buildings = [...state.entities.values()].filter(
    e => isBuilding(e) && !e.destroyed && state.detectedByPlayer.has(e.id),
  ) as BuildingEntity[]
  if (buildings.length) return nearest(ship.pos, buildings.map(b => b.pos))
  // Even in fog the port is printed on the chart. Search its approaches after
  // a failed raid instead of sweeping distant patrol sectors first.
  const port = state.operation?.kind === 'raid' && !contact && state.mapObstacles.find(o => o.port)
  return port ? { x: port.x, y: port.y, z: 0 } : contact
}

export function shipCollisionAvoidance(ship: ShipEntity, state: CombatState): { steer: number; speedFactor: number } | null {
  const own = shipContactDimensions(ship)
  const fx = Math.cos(ship.angle), fy = Math.sin(ship.angle)
  const hasRightOfWay = ship.id === 'ship.player' && screenHeading(state, ship) === undefined
  let nearest = Infinity, side = -1
  for (const entity of state.entities.values()) {
    if (!isShip(entity) || entity.id === ship.id || entity.destroyed) continue
    // Outside close combat escorts yield to their leader. Mutual avoidance can lock a
    // dense screen into a circle. A ship ordered to hold cannot give way.
    if (hasRightOfWay && entity.id.startsWith('ship.escort.') &&
      (state.escortOrders?.[entity.id] ?? state.fleetOrder) !== 'hold') continue
    if (entity.team !== ship.team && (ship.team === 'player'
      ? !state.detectedByPlayer.has(entity.id)
      : !enemyCanDetectPlayer(ship, entity, state.weather))) continue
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
