import { firstLaserContact, hullEntry } from './laser-contact'
import { recordWeaponHit } from './weapon-metrics'
import { ballisticProfile } from './gun-profiles'
import { applyBlast } from './projectile-blast'
import { applyOngoingDamage } from './damage-control'
import { shipImpact } from './ship-impact'
import { isAnchoredMine, mineKind, mineTriggerRadius } from './mines'
import { isDepthCharge } from './depth-charge'
import { TICKS_PER_SECOND } from './ticker'
import { traceFor } from '../data/extended-weapons'
import { firstShoreImpact } from './shore-contact'
import { isPortSite, onPortSite } from '../data/port'
import { recordBuildingDestruction, stepPortBlasts } from './port-damage'
import { airfieldAxes, onAirfieldPavement, onRunway } from '../data/airfield'
import type { CombatEvent, CombatState, ProjectileEntity, ShipEntity, Vec3 } from './types'
import type { SeededRandom } from './random'
import { applyDamage, checkDestroyed } from './damage'
import { isInterceptableProjectile, projectileInterceptRadius } from './interception'
import { getWeaponConfig, getWeaponStrategy } from './weapon-strategies'

export function stepProjectiles(state: CombatState, _rng: SeededRandom): CombatState {
  const entities = new Map(state.entities)
  // Keep impacts for their event tick only. Long engagements otherwise revisit thousands of spent rounds.
  for (const [id, e] of entities) {
    if (e.kind === 'projectile' && e.destroyed) entities.delete(id)
  }
  const events: CombatEvent[] = []
  let metrics = { ...state.metrics }
  applyOngoingDamage(entities, state.tick, events, metrics)

  const ships: ShipEntity[] = []
  const allies: ShipEntity[] = []
  const aircraft: string[] = []
  const buildings: string[] = []
  const projectiles: string[] = []
  const antiAir: string[] = []
  const otherShots: string[] = []
  for (const [id, entity] of entities) {
    if (entity.kind === 'ship' && !entity.destroyed) {
      ships.push(entity)
      if (entity.team === 'player') allies.push(entity)
    }
    if (entity.kind === 'aircraft' && !entity.destroyed) aircraft.push(id)
    if (entity.kind === 'building' && !entity.destroyed) buildings.push(entity.id)
    if (entity.kind === 'projectile' && !entity.destroyed) {
      if (isInterceptableProjectile(entity)) projectiles.push(entity.id)
      if (entity.weaponType === 'aa') antiAir.push(id)
      else otherShots.push(id)
    }
  }

  // Interceptors fire first, but choose their targets in original entity order.
  for (const id of antiAir.concat(otherShots)) {
    const prevProj = entities.get(id)
    if (prevProj?.kind !== 'projectile' || prevProj.destroyed) continue
    const owner = entities.get(prevProj.ownerId)
    // A charging coastal laser releases the whole beam on the last tick.
    if (owner?.kind === 'building' && traceFor(prevProj.weaponId) === 'beam') {
      if (owner.destroyed || owner.hp <= 0) {
        entities.delete(id)
        continue
      }
      if (prevProj.lifetime > 1) {
        entities.set(id, { ...prevProj, lifetime: prevProj.lifetime - 1 })
        continue
      }
    }
    const mine = mineKind(prevProj.weaponId)
    const charge = isDepthCharge(prevProj.weaponId)
    const anchored = mine && isAnchoredMine(prevProj)
    let proj = advanceProjectile(prevProj, owner?.kind === 'ship')
    if ((charge || (mine && !anchored)) && proj.lifetime <= 0 && proj.targetPos) proj.pos = { ...proj.targetPos, z: 0 }
    const shore = proj.weaponType === 'torpedo'
      ? firstShoreImpact(prevProj.pos, proj.pos, state.mapObstacles) : undefined
    if (shore && (mine || charge)) {
      const stopped = { ...proj, pos: shore, lifetime: 0, destroyed: true }
      events.push(makeMissEvent(state.tick, stopped))
      entities.set(id, stopped)
      continue
    }
    if (shore) proj = { ...proj, pos: shore, lifetime: 0, vel: prevProj.vel }
    const ownerTeam = proj.ownerTeam ?? (owner && 'team' in owner && owner.team !== 'neutral' ? owner.team : undefined)
    // Depth charges have no contact hit. The water impact owns the entire blast.
    if (charge) {
      if (proj.lifetime <= 0) {
        const impact = makeMissEvent(state.tick, proj)
        events.push(impact)
        if (ownerTeam) metrics = applyBlast(impact, proj, ownerTeam, entities, state.mapObstacles, events, metrics, state)
        proj = { ...proj, destroyed: true }
      }
      entities.set(id, proj)
      continue
    }
    if (mine) {
      if (!anchored && proj.lifetime <= 0) {
        const lifetime = (mine === 'timer' ? 4 : 20) * TICKS_PER_SECOND
        proj = { ...proj, vel: { x: 0, y: 0, z: 0 }, lifetime, initialLifetime: lifetime }
      }
      // Carriers stay unarmed until their drop point. Timers ignore early contact.
      if (proj.lifetime > 0 && (!isAnchoredMine(proj) || mine === 'timer')) {
        entities.set(id, proj)
        continue
      }
    }

    const strategy = getWeaponStrategy(proj.weaponType)
    const config = getWeaponConfig(proj.weaponId ?? proj.weaponType, proj.weaponType)
    // Gallery AA reports its shots as a single battery.
    const metricId = proj.aircraftOnly ? 'aa' : proj.weaponId ?? proj.weaponType
    const aaFactor = owner?.kind === 'ship' ? 1 + (owner.systems?.aaControl ?? 0) / 200 : 1
    const trace = traceFor(proj.weaponId)
    const laser = trace === 'beam' || proj.weaponId?.startsWith('weapon.aa.pulse-laser')
    const contact = laser
      ? firstLaserContact(prevProj.pos, proj, ownerTeam, entities, state, strategy, config.hitRadius, aaFactor)
      : undefined
    if (laser && !contact) {
      if (proj.lifetime <= 0) events.push(makeMissEvent(state.tick, proj))
      entities.set(id, { ...proj, destroyed: proj.lifetime <= 0 })
      continue
    }
    if (contact) proj = { ...proj, pos: contact.point }
    let hit = false

    if (proj.weaponType === 'aa' && !proj.aircraftOnly) {
      for (const targetId of projectiles) {
        if (contact && contact.id !== targetId) continue
        const currentProjectile = entities.get(targetId)
        if (!currentProjectile || currentProjectile.kind !== 'projectile' || currentProjectile.destroyed) continue
        if (currentProjectile.id === proj.id) continue
        if (!isInterceptableProjectile(currentProjectile)) continue

        const targetOwner = entities.get(currentProjectile.ownerId)
        const targetOwnerTeam = targetOwner && 'team' in targetOwner ? targetOwner.team : undefined
        if (ownerTeam && targetOwnerTeam && ownerTeam === targetOwnerTeam) continue

        const impactRadius = (config.hitRadius + projectileInterceptRadius(currentProjectile)) * aaFactor
        const impact = contact?.point ?? segmentCircleImpact(prevProj.pos, proj.pos, currentProjectile.pos, impactRadius)
        if (impact) {
          const impactProj = { ...proj, pos: impact }
          events.push(
            makeHitEvent(state.tick, impactProj, currentProjectile.id),
            { tick: state.tick, type: 'entity.destroyed', targetId: currentProjectile.id, position: { ...currentProjectile.pos } },
          )
          if (ownerTeam === 'player') metrics = recordWeaponHit(metrics, metricId)
          entities.set(currentProjectile.id, { ...currentProjectile, destroyed: true })
          proj = { ...proj, pos: impact, destroyed: true }
          hit = true
          break
        }
      }
    }

    if (!hit && proj.weaponType === 'aa') {
      for (const planeId of aircraft) {
        const plane = entities.get(planeId)
        if (plane?.kind !== 'aircraft') continue
        if (contact && contact.id !== plane.id) continue
        if (plane.destroyed || plane.team === ownerTeam) continue
        if (proj.aircraftOnly && Math.abs(proj.pos.z - plane.pos.z) > 22) continue
        const impact = contact?.point ?? segmentCircleImpact(prevProj.pos, proj.pos, plane.pos, (config.hitRadius + 22) * aaFactor)
        if (!impact) continue
        const damage = proj.aircraftOnly ? Math.min(plane.hp, proj.damage) : proj.damage
        const hp = Math.max(0, plane.hp - damage)
        entities.set(plane.id, hp === 0
          ? { ...plane, hp, destroyed: true, phase: 'crashing', crashTick: state.tick, vel: { ...plane.vel, z: -.4 } }
          : { ...plane, hp })
        events.push(makeHitEvent(state.tick, { ...proj, damage }, plane.id))
        if (ownerTeam === 'player') metrics = recordWeaponHit(metrics, metricId, plane.hp - hp)
        if (hp === 0) events.push({ tick: state.tick, type: 'entity.destroyed', targetId: plane.id, position: { ...plane.pos } })
        proj = { ...proj, destroyed: true }
        hit = true
        break
      }
    }

    if (hit) {
      entities.set(id, proj)
      continue
    }

    if (proj.aircraftOnly) {
      if (proj.lifetime <= 0) events.push(makeMissEvent(state.tick, proj))
      entities.set(id, { ...proj, destroyed: proj.lifetime <= 0 })
      continue
    }

    // Judge arcing shells against the live hull at touchdown, after dispersion and movement.
    const shell = !trace && !!proj.targetPos && (proj.weaponType === 'gun' || proj.weaponType === 'secondary')
    if (shell && proj.lifetime > 0) {
      entities.set(id, proj)
      continue
    }
    let detonation: CombatEvent | undefined
    const candidates = trace === 'rail'
      ? [...ships].sort((a, b) => (a.pos.x - b.pos.x) * proj.vel.x + (a.pos.y - b.pos.y) * proj.vel.y)
      : ownerTeam === 'enemy' ? allies : ships
    const radius = mine ? mineTriggerRadius(mine) : config.hitRadius
    for (const ship of candidates) {
      if (contact && contact.id !== ship.id) continue
      const currentShip = entities.get(ship.id)
      if (!currentShip || currentShip.kind !== 'ship' || currentShip.destroyed) continue
      if (ownerTeam && ownerTeam === currentShip.team) continue
      if (!strategy.canDamageShip(currentShip, proj.weaponId, state)) continue

      if (shore && (currentShip.pos.x - shore.x) * proj.vel.x + (currentShip.pos.y - shore.y) * proj.vel.y > 0) continue
      const onHull = proj.lifetime <= 0 && !laser && (shell || trace === 'rail' || proj.weaponType === 'missile')
        && hullEntry(currentShip, proj.pos, proj.pos) === 0
      const impact = contact?.point ?? (onHull ? proj.pos :
        segmentCircleImpact(shell || mine ? proj.pos : prevProj.pos, proj.pos, currentShip.pos, radius))
      if (impact) {
        if (mine && firstShoreImpact(impact, currentShip.pos, state.mapObstacles)) continue
        const impactProj = { ...proj, pos: impact }
        const updatedShip = shipImpact(currentShip, impactProj, radius)
        const damage = currentShip.hp - updatedShip.hp

        detonation = makeHitEvent(state.tick, impactProj, currentShip.id)
        events.push(detonation, makeDamageEvent(state.tick, { ...impactProj, damage }, currentShip.id))
        if (ownerTeam === 'player') metrics = recordWeaponHit(metrics, metricId, damage)

        if (currentShip.id === 'ship.player') {
          metrics = { ...metrics, playerDamageTaken: metrics.playerDamageTaken + damage }
        }

        if (updatedShip.destroyed && !currentShip.destroyed) {
          events.push({ tick: state.tick, type: 'entity.destroyed', targetId: currentShip.id, position: { ...currentShip.pos } })
          if (currentShip.team === 'enemy') {
            metrics = { ...metrics, enemiesDestroyed: metrics.enemiesDestroyed + 1 }
          }
        }

        entities.set(currentShip.id, updatedShip)
        proj = { ...proj, destroyed: true }
        hit = true
        break
      }
    }

    if (!hit) {
      for (const buildingId of buildings) {
        if (contact && contact.id !== buildingId) continue
        const currentBuilding = entities.get(buildingId)
        if (!currentBuilding || currentBuilding.kind !== 'building' || currentBuilding.destroyed) continue
        if (ownerTeam && currentBuilding.team !== 'neutral' && ownerTeam === currentBuilding.team) continue
        if (!strategy.canTargetBuilding(currentBuilding)) continue

        const airbase = currentBuilding.templateId.includes('airfield')
        // Long paved areas take damage at touchdown, not from shells flying over them.
        const port = isPortSite(currentBuilding)
        if (!laser && (airbase || port) && proj.lifetime > 0) continue
        if (!laser && port && !onPortSite(currentBuilding, proj.pos.x, proj.pos.y)) continue
        const pavement = airbase ? airfieldAxes(currentBuilding,
          proj.pos.x - currentBuilding.pos.x, proj.pos.y - currentBuilding.pos.y) : undefined
        if (!laser && pavement && !onAirfieldPavement(...pavement)) continue
        const impact = contact || pavement || port ? proj.pos :
          segmentCircleImpact(shell ? proj.pos : prevProj.pos, proj.pos, currentBuilding.pos, Math.max(config.hitRadius, currentBuilding.radius))
        if (impact) {
          const impactProj = { ...proj, pos: impact }
          let updatedBuilding = applyDamage(currentBuilding, proj.damage)
          updatedBuilding = checkDestroyed(updatedBuilding)
          if (pavement && onRunway(...pavement)) {
            const [along, across] = pavement
            updatedBuilding.runwayHits = [...(currentBuilding.runwayHits ?? []).slice(-15), { along, across, tick: state.tick }]
          }

          detonation = makeHitEvent(state.tick, impactProj, currentBuilding.id)
          events.push(detonation, makeDamageEvent(state.tick, impactProj, currentBuilding.id))
          if (ownerTeam === 'player') metrics = recordWeaponHit(metrics, metricId, currentBuilding.hp - updatedBuilding.hp)

          if (updatedBuilding.destroyed && !currentBuilding.destroyed) {
            updatedBuilding = recordBuildingDestruction(updatedBuilding, state.tick, events)
          }

          entities.set(currentBuilding.id, updatedBuilding)
          proj = { ...proj, destroyed: true }
          hit = true
          break
        }
      }
    }

    if (!hit && proj.lifetime <= 0) {
      detonation = makeMissEvent(state.tick, proj)
      events.push(detonation)
      proj = { ...proj, destroyed: true }
    }
    if (detonation && ownerTeam) {
      metrics = applyBlast(detonation, proj, ownerTeam, entities, state.mapObstacles, events, metrics, state)
    }
    entities.set(id, proj)
  }

  const blasts = stepPortBlasts(entities, state.tick, events, state)
  metrics.playerDamageTaken += blasts.playerDamage
  metrics.enemiesDestroyed += blasts.enemiesDestroyed
  return { ...state, entities, eventLog: [...state.eventLog, ...events], metrics }
}

function advanceProjectile(proj: ProjectileEntity, shipLaunched: boolean): ProjectileEntity {
  // Stop at the sampled landing point even when the last step is shorter than one tick.
  const navalRound = shipLaunched && (proj.weaponType === 'gun' || proj.weaponType === 'secondary')
  if (proj.lifetime === 1 && proj.targetPos && (navalRound || traceFor(proj.weaponId) || ballisticProfile(proj.weaponId))) {
    return { ...proj, pos: { ...proj.targetPos }, lifetime: 0 }
  }
  // A fractional final tick must not extend a missile, AA or torpedo track.
  // Preserve the heading of each tube in a fan rather than converging on the aim point.
  let fraction = 1
  if (shipLaunched && proj.lifetime === 1 && proj.launchPos && proj.weaponId && !proj.aircraftOnly) {
    const limit = getWeaponConfig(proj.weaponId, proj.weaponType).maxRange
    const travelled = Math.hypot(proj.pos.x - proj.launchPos.x, proj.pos.y - proj.launchPos.y)
    const step = Math.hypot(proj.vel.x, proj.vel.y)
    if (step > 0) fraction = Math.max(0, Math.min(1, (limit - travelled) / step))
  }
  return {
    ...proj,
    pos: { x: proj.pos.x + proj.vel.x * fraction, y: proj.pos.y + proj.vel.y * fraction, z: proj.aircraftOnly ? proj.pos.z + proj.vel.z : 0 },
    lifetime: proj.lifetime - 1,
  }
}

function makeMissEvent(tick: number, proj: ProjectileEntity): CombatEvent {
  return {
    tick,
    type: 'weapon.missed',
    launchPosition: proj.launchPos,
    sourceId: proj.ownerId,
    weaponId: proj.weaponId ?? proj.weaponType,
    position: { ...proj.pos },
  }
}

function makeHitEvent(tick: number, proj: ProjectileEntity, targetId: string): CombatEvent {
  return {
    tick,
    type: 'weapon.hit',
    launchPosition: proj.launchPos,
    sourceId: proj.ownerId,
    targetId,
    damage: proj.damage,
    position: { ...proj.pos },
    weaponId: proj.weaponId ?? proj.weaponType,
  }
}

function makeDamageEvent(tick: number, proj: ProjectileEntity, targetId: string): CombatEvent {
  return {
    tick,
    type: 'damage.taken',
    sourceId: proj.ownerId,
    targetId,
    damage: proj.damage,
  }
}

function distance2d(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.sqrt(dx * dx + dy * dy)
}

function segmentCircleImpact(
  from: Vec3,
  to: Vec3,
  center: Vec3,
  radius: number,
): Vec3 | undefined {
  const sx = to.x - from.x
  const sy = to.y - from.y
  const lenSq = sx * sx + sy * sy
  const t = lenSq > 0
    ? Math.max(0, Math.min(1, ((center.x - from.x) * sx + (center.y - from.y) * sy) / lenSq))
    : 0
  const impact = {
    x: from.x + sx * t,
    y: from.y + sy * t,
    z: 0,
  }

  return distance2d(impact, center) <= radius ? impact : undefined
}
