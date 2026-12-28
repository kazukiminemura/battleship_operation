import { drillAttack } from './drill-contact'
import { addWeaponTotal } from './weapon-metrics'
import { clearShore, courseBlocked, hullTouchesLand, nearCoast } from './shore-contact'
import { isSubmerged } from './anti-submarine'
import { availableSpeed } from './damage-control'
import type { CombatState, ShipEntity, Command, MapObstacle, SpeedLevel } from './types'
import { pointInCoast } from '../data/coastlines'
import { contactEnvelope, shipContact } from './ship-contact'
import { hullPairs } from './hull-pairs'
import { applyDamage, checkDestroyed } from './damage'
import { WORLD_SIZE } from '../data/sea-scale'

export { WORLD_SIZE }
export const KNOTS_PER_UNIT = 10  // Conversion from design speed, independent of chart travel.

function isOpeningChart({ opening }: Pick<CombatState, 'opening'>): boolean {
  return opening === 'boats' || opening === 'destroyers' || opening === 'convoy'
}

// Keep the chart's pace constant through approach, combat and extraction.
export function movementScale(state: Pick<CombatState, 'opening'>): number {
  return isOpeningChart(state) ? 1.8 : 1.5
}

const ISLAND_COLLIDER: MapObstacle = { id: 'island.central', x: 5000, y: 5050, rx: 620, ry: 430 }

// speed level order from slowest to fastest
export const SPEED_LEVEL_ORDER: SpeedLevel[] = ['reverse', 'stop', 'slow', 'cruise', 'full']

// target speed ratio for each level. The actual target is based on ship.maxSpeed.
const SPEED_LEVEL_TARGET_RATIO: Record<SpeedLevel, number> = {
  full:    1.0,
  cruise:  0.7,
  slow:    0.3,
  stop:    0.0,
  reverse: -0.3,
}

export const SPEED_LEVEL_LABEL: Record<SpeedLevel, string> = {
  full:    '全速力',
  cruise:  '巡航',
  slow:    '微速',
  stop:    '停止',
  reverse: '後退',
}

// acceleration toward targetSpeed per tick
const ACCEL_RATE = 0.11

// Six fixed ticks (0.2 s) from neutral to hard over. Reverse keeps the
// controls relative to the bow, with the same loss of steerage at low speed.
export const HELM_TICKS = 6

function isWaveCharging(ship: ShipEntity): boolean {
  return ship.weapons.some(weapon => weapon.waveCharge)
}

function stepHelm(ship: ShipEntity, islands: readonly MapObstacle[]) {
  if (!ship.helm && !ship.rudder) return
  const current = ship.rudder ?? 0
  const target = ship.helm ?? 0
  const limit = ship.turnRate / HELM_TICKS
  const rudder = Math.abs(target - current) <= limit ? target : current + Math.sign(target - current) * limit
  const cruise = ship.maxSpeed * SPEED_LEVEL_TARGET_RATIO.cruise
  const authority = cruise > 0 ? Math.min(1, Math.abs(ship.speed) / cruise) : 0
  const angle = ship.angle + rudder * authority
  const blocked = angle !== ship.angle && islands.length > 0 && courseBlocked(ship, angle, 0, islands)
  ship.helm = 0
  ship.rudder = rudder
  if (!blocked) ship.angle = angle
}

function livingShips(state: CombatState) {
  const ships: ShipEntity[] = []
  for (const entity of state.entities.values()) {
    if (entity.kind === 'ship' && !entity.destroyed) ships.push(entity)
  }
  return ships
}

export function stepMovement(state: CombatState, dt = 1, startTick = true): CombatState {
  const next = { ...state, entities: new Map(state.entities) }
  moveShips(next, livingShips(state), dt, startTick, false)
  return next
}

// Only the first substep reads ships owned by the caller. Later substeps
// reuse the private hulls and vectors created here, never the input state.
function moveShips(state: CombatState, ships: ShipEntity[], dt: number, startTick: boolean, reuse: boolean,
  openWater?: (ShipEntity['pos'] | undefined)[], travel = 0) {
  const scale = movementScale(state)
  const baseAcceleration = isOpeningChart(state) ? .045 : ACCEL_RATE

  for (let i = 0; i < ships.length; i++) {
    const entity = ships[i]!
    if (entity.destroyed) continue

    // Hold the hull immediately, including every substep. Keep the engine
    // order for release and still resolve shore clearance and ship contacts.
    const ship = reuse ? entity : { ...entity }
    const water = openWater?.[i]
    const charging = isWaveCharging(ship)
    if (charging) {
      ship.speed = 0
      ship.helm = 0
      ship.rudder = 0
    } else if (startTick) stepHelm(ship, water ? [] : state.mapObstacles)

    // accelerate speed toward targetSpeed
    const limit = charging ? 0 : availableSpeed(ship)
    const diff = Math.max(-limit, Math.min(limit, ship.targetSpeed)) - ship.speed
    const acceleration = baseAcceleration * (1 + (ship.systems?.acceleration ?? 0) / 100)
    const step = Math.min(Math.abs(diff), acceleration * dt) * Math.sign(diff)
    const newSpeed = ship.speed + step
    // Integrate acceleration exactly so another ship's substep count cannot alter this ship's motion.
    const acceleratingFor = Math.min(dt, Math.abs(diff) / acceleration)
    const distance = ship.speed * acceleratingFor + Math.sign(diff) * acceleration * acceleratingFor ** 2 / 2 + newSpeed * (dt - acceleratingFor)
    const cos = Math.cos(ship.angle), sin = Math.sin(ship.angle)
    let px = ship.pos.x + cos * distance * scale
    let py = ship.pos.y + sin * distance * scale
    let finalSpeed = newSpeed

    if (px < 0)          { px = 0;          finalSpeed = 0 }
    if (px > WORLD_SIZE) { px = WORLD_SIZE;  finalSpeed = 0 }
    if (py < 0)          { py = 0;           finalSpeed = 0 }
    if (py > WORLD_SIZE) { py = WORLD_SIZE;  finalSpeed = 0 }

    // A contact can push a ship beyond the swept area checked at tick start.
    const clear = water && Math.abs(water.x - px) <= travel && Math.abs(water.y - py) <= travel
    if (!clear && hullTouchesLand(ship, px, py, state.mapObstacles)) {
      const safe = clearShore(ship, state.mapObstacles, WORLD_SIZE)
      px = safe.x
      py = safe.y
      finalSpeed = 0
    }

    ship.speed = finalSpeed
    if (reuse) {
      ship.vel.x = cos * finalSpeed * scale
      ship.vel.y = sin * finalSpeed * scale
      ship.pos.x = px
      ship.pos.y = py
    } else {
      ship.vel = { x: cos * finalSpeed * scale, y: sin * finalSpeed * scale, z: 0 }
      ship.pos = { x: px, y: py, z: 0 }
      ships[i] = ship
      state.entities.set(ship.id, ship)
    }
  }
}

export function isOnLand(x: number, y: number, obstacles: readonly MapObstacle[] = [ISLAND_COLLIDER]): boolean {
  return findLandObstacle(x, y, obstacles) !== undefined
}

export function findLandObstacle(x: number, y: number, obstacles: readonly MapObstacle[]): MapObstacle | undefined {
  return obstacles.find(obstacle => {
    if (obstacle.points && obstacle.points.length >= 3) return pointInCoast(x, y, obstacle.points)
    const nx = (x - obstacle.x) / obstacle.rx
    const ny = (y - obstacle.y) / obstacle.ry
    return nx * nx + ny * ny < 1
  })
}

export function applySpeedUpCommand(ship: ShipEntity): ShipEntity {
  if (isWaveCharging(ship)) return ship
  const idx = SPEED_LEVEL_ORDER.indexOf(ship.speedLevel)
  const newIdx = Math.min(idx + 1, SPEED_LEVEL_ORDER.length - 1)
  const newLevel = SPEED_LEVEL_ORDER[newIdx]!
  return { ...ship, speedLevel: newLevel, targetSpeed: targetSpeedForLevel(ship, newLevel) }
}

export function applySpeedDownCommand(ship: ShipEntity): ShipEntity {
  if (isWaveCharging(ship)) return ship
  const idx = SPEED_LEVEL_ORDER.indexOf(ship.speedLevel)
  const newIdx = Math.max(idx - 1, 0)
  const newLevel = SPEED_LEVEL_ORDER[newIdx]!
  return { ...ship, speedLevel: newLevel, targetSpeed: targetSpeedForLevel(ship, newLevel) }
}

export function applyRotateCommand(ship: ShipEntity, cmd: Command): ShipEntity {
  if (cmd.type !== 'rotate' || isWaveCharging(ship)) return ship
  const delta = cmd.value ?? 0
  return { ...ship, helm: Math.max(-ship.turnRate, Math.min(ship.turnRate, delta)) }
}

export function applyMoveCommand(ship: ShipEntity, cmd: Command): ShipEntity {
  if (cmd.type !== 'move' || isWaveCharging(ship)) return ship
  const speed = cmd.value ?? ship.maxSpeed
  const clamped = Math.min(Math.abs(speed), ship.maxSpeed) * Math.sign(speed)
  const speedLevel = inferSpeedLevel(clamped, ship.maxSpeed)
  if (Object.is(ship.targetSpeed, clamped) && ship.speedLevel === speedLevel) return ship
  return { ...ship, targetSpeed: clamped, speedLevel }
}

function inferSpeedLevel(target: number, max: number): SpeedLevel {
  if (target < 0) return 'reverse'
  if (max === 0 || target === 0) return 'stop'
  const r = target / max
  if (r < 0.15) return 'stop'
  if (r < 0.50) return 'slow'
  if (r < 0.85) return 'cruise'
  return 'full'
}

export function applyStopCommand(ship: ShipEntity): ShipEntity {
  if (isWaveCharging(ship)) return ship
  return { ...ship, targetSpeed: 0, speedLevel: 'stop' }
}

function targetSpeedForLevel(ship: ShipEntity, level: SpeedLevel): number {
  return ship.maxSpeed * SPEED_LEVEL_TARGET_RATIO[level]
}

const COLLISION_DAMAGE_SCALE = 80

function impactDamage(ship: ShipEntity, raw: number, state: CombatState): number {
  if (isSubmerged(ship, state)) return 0
  return Math.min(raw, ship.maxHp) * .01
}

export function stepCollisions(state: CombatState): CombatState {
  return advanceFleet(state, false, new Map(state.entities))
}

type Hull = ReturnType<typeof contactEnvelope>

function resolveCollisions(state: CombatState, ships: ShipEntity[], envelopes: Hull[], pairs: ReturnType<typeof hullPairs>) {
  const { entities, metrics, eventLog: events } = state
  function recordDamage(before: ShipEntity, ship: ShipEntity) {
    if (ship.id === 'ship.player') metrics.playerDamageTaken += before.hp - ship.hp
    if (!ship.destroyed) return
    if (ship.team === 'enemy') metrics.enemiesDestroyed++
    events.push({ tick: state.tick, type: 'entity.destroyed', targetId: ship.id, position: { ...ship.pos } })
  }

  // Test the projecting blade before ordinary hull separation can stop the attacker.
  for (const [sourceIndex, attacker] of ships.entries()) {
    const attack = drillAttack(attacker, state, envelopes[sourceIndex]!)
    if (!attack) continue
    for (const [index, target] of ships.entries()) {
      const hit = attack(target, envelopes[index]!.diagonal / 2)
      if (!hit) continue
      const { updated, damage, position } = hit
      ships[index] = updated
      entities.set(target.id, updated)
      const impact = { tick: state.tick, sourceId: attacker.id, targetId: target.id, damage, weaponId: 'drill' }
      events.push({ ...impact, type: 'weapon.hit', position }, { ...impact, type: 'damage.taken' })
      metrics.damageByWeapon = addWeaponTotal(metrics.damageByWeapon, 'drill', damage)
      recordDamage(target, updated)
    }
  }
  // Separation pushes hulls 0.1 units apart. Keep the same impact through
  // this small gap across movement substeps and subsequent ticks.
  const impactPairs = (state.impactPairs ?? []).filter(([left, right]) => {
    const a = entities.get(left), b = entities.get(right)
    return a?.kind === 'ship' && b?.kind === 'ship' && !a.destroyed && !b.destroyed &&
      shipContact(a, b, contactEnvelope(a, .5), contactEnvelope(b, .5))
  })
  // Shore clearance can relocate a hull outside its normal travel bounds.
  if (pairs) for (let i = 0; i < ships.length; i++) pairs.check(i)
  // A pair that has not moved since the last pass cannot have started
  // overlapping. Track both passes so a push takes effect immediately.
  let active = new Uint32Array(pairs?.stride ?? Math.ceil(ships.length / 32))
  let moved = new Uint32Array(active.length)
  // Revisit contacts displaced by a third ship in a packed formation.
  for (let pass = 0; pass < 16; pass++) {
    let corrected = false
    for (let i = 0; i < ships.length; i++) for (let j = pairs?.first[i] ?? i + 1; j < ships.length; j++) {
      const onlyMovedPartners = pass > 0 && !(active[i >>> 5]! & (1 << i))
      if (pairs || onlyMovedPartners) {
        let mask = pairs ? pairs.bits[i * pairs.stride + (j >>> 5)]! : -1
        if (onlyMovedPartners) mask &= active[j >>> 5]!
        mask &= -1 << j
        if (!mask) { j |= 31; continue }
        j = (j & ~31) + 31 - Math.clz32(mask & -mask)
      }
      const a = ships[i]!, b = ships[j]!
      if (a.destroyed || b.destroyed) continue
      const contact = shipContact(a, b, envelopes[i]!, envelopes[j]!)
      if (!contact) continue
      corrected = true
      active[i >>> 5]! |= 1 << i
      active[j >>> 5]! |= 1 << j
      moved[i >>> 5]! |= 1 << i
      moved[j >>> 5]! |= 1 << j
      const { nx, ny, overlap } = contact
      const massA = Math.max(1, a.maxHp), massB = Math.max(1, b.maxHp)
      const total = massA + massB
      const closing = Math.max(0, -((b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * ny))
      const damaging = a.team !== b.team && closing > 0.1 &&
        !impactPairs.some(([left, right]) => left === a.id && right === b.id)
      const damageA = damaging ? impactDamage(a, closing * massB / total * COLLISION_DAMAGE_SCALE, state) : 0
      const damageB = damaging ? impactDamage(b, closing * massA / total * COLLISION_DAMAGE_SCALE, state) : 0
      let updatedA = checkDestroyed(applyDamage(a, damageA))
      let updatedB = checkDestroyed(applyDamage(b, damageB))
      const position = (ship: ShipEntity, sign: number, ratio: number) => {
        const x = Math.max(0, Math.min(WORLD_SIZE, ship.pos.x + sign * nx * (overlap + .1) * ratio))
        const y = Math.max(0, Math.min(WORLD_SIZE, ship.pos.y + sign * ny * (overlap + .1) * ratio))
        if (hullTouchesLand(ship, x, y, state.mapObstacles)) return clearShore(ship, state.mapObstacles, WORLD_SIZE)
        return { x, y, z: 0 }
      }
      updatedA = { ...updatedA, pos: position(a, -1, massB / total) }
      updatedB = { ...updatedB, pos: position(b, 1, massA / total) }
      if (closing > 0) {
        const an = a.vel.x * nx + a.vel.y * ny
        const bn = b.vel.x * nx + b.vel.y * ny
        const slow = (ship: ShipEntity, normal: number, allowed: number): ShipEntity => {
          if (normal <= 0) return ship
          const incidence = Math.cos(ship.angle) * nx + Math.sin(ship.angle) * ny
          const factor = Math.max(0, 1 - Math.max(0, normal - allowed) / normal * incidence * incidence)
          const scale = movementScale(state)
          const speed = ship.speed * factor
          return { ...ship, speed, vel: { x: Math.cos(ship.angle) * speed * scale, y: Math.sin(ship.angle) * speed * scale, z: 0 } }
        }
        updatedA = slow(updatedA, an, Math.max(0, bn))
        updatedB = slow(updatedB, -bn, Math.max(0, -an))
      }
      ships[i] = updatedA; ships[j] = updatedB
      pairs?.check(i)
      pairs?.check(j)
      entities.set(a.id, updatedA); entities.set(b.id, updatedB)
      if (!damaging) continue
      impactPairs.push([a.id, b.id])
      events.push(
        { tick: state.tick, type: 'ship.collision', sourceId: a.id, targetId: b.id, damage: damageA, position: { ...updatedA.pos }, hitSection: collisionHitSection(a, nx, ny) },
        { tick: state.tick, type: 'ship.collision', sourceId: b.id, targetId: a.id, damage: damageB, position: { ...updatedB.pos }, hitSection: collisionHitSection(b, -nx, -ny) },
      )
      recordDamage(a, updatedA)
      recordDamage(b, updatedB)
    }
    if (!corrected) break
    const previous = active
    active = moved
    moved = previous.fill(0)
  }

  state.impactPairs = impactPairs
}

/** Substeps prevent fast ships crossing a narrow hull between fixed ticks. */
export function stepMovementAndCollisions(state: CombatState, entities = new Map(state.entities)): CombatState {
  return advanceFleet(state, true, entities)
}

function advanceFleet(state: CombatState, move: boolean, entities: CombatState['entities']): CombatState {
  const ships = livingShips(state)
  ships.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  // Hull dimensions and ID order cannot change between substeps.
  let maxSpeed = 0, beam = Infinity
  const envelopes = ships.map(ship => {
    const hull = contactEnvelope(ship)
    beam = Math.min(beam, hull.beam)
    if (move) maxSpeed = Math.max(maxSpeed, Math.abs(ship.speed), Math.abs(ship.targetSpeed))
    return hull
  })
  const speed = move ? movementScale(state) * maxSpeed : 0
  const steps = Math.max(1, Math.ceil(speed * 2 / Math.max(4, beam * .45)))
  const pairs = hullPairs(ships, envelopes, speed)
  const openWater = steps > 1 && state.mapObstacles.length ? ships.map((ship, i) => {
    const radius = envelopes[i]!.diagonal / 2 + speed
    return nearCoast(ship.pos.x, ship.pos.y, radius, state.mapObstacles) ? undefined : ship.pos
  }) : undefined
  const next = { ...state, entities, metrics: { ...state.metrics }, eventLog: [...state.eventLog] }
  for (let i = 0; i < steps; i++) {
    if (move) moveShips(next, ships, 1 / steps, i === 0, i !== 0, openWater, speed)
    resolveCollisions(next, ships, envelopes, pairs)
  }
  return next
}

function collisionHitSection(ship: ShipEntity, nx: number, ny: number): string {
  const dot = nx * Math.cos(ship.angle) + ny * Math.sin(ship.angle)
  if (dot > 0.6) return 'bow'
  if (dot < -0.6) return 'stern'
  return 'superstructure'
}
