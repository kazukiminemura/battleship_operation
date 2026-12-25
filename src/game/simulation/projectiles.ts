import { applyBlast } from './projectile-blast'
import { applyOngoingDamage } from './damage-control'
import { shipImpact } from './ship-impact'
import { TICKS_PER_SECOND } from './ticker'
import { traceFor } from '../data/extended-weapons'
import { firstShoreImpact } from './shore-contact'
import { isPortSite, onPortSite } from '../data/port'
import { recordBuildingDestruction, stepPortBlasts } from './port-damage'
import { airfieldAxes, onAirfieldPavement, onRunway } from '../data/airfield'
import type { BuildingEntity, CombatEvent, CombatState, ProjectileEntity, ShipEntity } from './types'
import type { SeededRandom } from './random'
import { applyDamage, checkDestroyed } from './damage'
import { isInterceptableProjectile, projectileInterceptRadius } from './interception'
import { getWeaponConfig, getWeaponStrategy } from './weapon-strategies'

export function stepProjectiles(state: CombatState, _rng: SeededRandom): CombatState {
  const entities = new Map(state.entities)
  // An aircraft attack can leave dozens of short-lived tracers each second.
  for (const [id, e] of entities) {
    if (e.kind === 'projectile' && (e.aircraftOnly || traceFor(e.weaponId)) && e.destroyed) entities.delete(id)
  }
  const events: CombatEvent[] = []
  let metrics = { ...state.metrics }
  applyOngoingDamage(entities, state.tick, events, metrics)

  const ships = [...entities.values()].filter(
    e => e.kind === 'ship' && !e.destroyed,
  ) as ShipEntity[]

  const buildings = [...entities.values()].filter(
    e => e.kind === 'building' && !e.destroyed,
  ) as BuildingEntity[]

  const projectiles = [...entities.values()].filter(
    e => e.kind === 'projectile' && !e.destroyed,
  ) as ProjectileEntity[]

  const projectileEntries = [...entities.entries()]
    .filter(([, entity]) => entity.kind === 'projectile')
    .sort(([, a], [, b]) => projectilePriority(b as ProjectileEntity) - projectilePriority(a as ProjectileEntity))

  for (const [id] of projectileEntries) {
    const entity = entities.get(id)
    if (!entity || entity.kind !== 'projectile' || entity.destroyed) continue

    const prevProj = entity as ProjectileEntity
    const mine = prevProj.weaponId?.startsWith('weapon.torpedo.mine.')
    const anchored = mine && !prevProj.vel.x && !prevProj.vel.y
    let proj = advanceProjectile(prevProj)
    if (mine && !anchored && proj.lifetime <= 0) {
      const lifetime = (proj.weaponId?.endsWith('.timer') ? 4 : 20) * TICKS_PER_SECOND
      proj = { ...proj, vel: { x: 0, y: 0, z: 0 }, lifetime, initialLifetime: lifetime }
    }
    const shore = proj.weaponType === 'torpedo'
      ? firstShoreImpact(prevProj.pos, proj.pos, state.mapObstacles) : undefined
    if (shore) proj = { ...proj, pos: shore, lifetime: 0, vel: prevProj.vel }

    const strategy = getWeaponStrategy(proj.weaponType)
    const config = getWeaponConfig(proj.weaponId ?? proj.weaponType, proj.weaponType)
    // Gallery AA reports its shots as a single battery.
    const metricId = proj.aircraftOnly ? 'aa' : proj.weaponId ?? proj.weaponType
    const owner = entities.get(proj.ownerId)
    const aaFactor = owner?.kind === 'ship' ? 1 + (owner.systems?.aaControl ?? 0) / 200 : 1
    const ownerTeam = owner && (owner.kind === 'ship' || owner.kind === 'aircraft') ? owner.team : undefined
    let hit = false

    if (proj.weaponType === 'aa' && !proj.aircraftOnly) {
      for (const targetProjectile of projectiles) {
        const currentProjectile = entities.get(targetProjectile.id)
        if (!currentProjectile || currentProjectile.kind !== 'projectile' || currentProjectile.destroyed) continue
        if (currentProjectile.id === proj.id) continue
        if (!isInterceptableProjectile(currentProjectile)) continue

        const targetOwner = entities.get(currentProjectile.ownerId)
        const targetOwnerTeam = targetOwner?.kind === 'ship' ? targetOwner.team : undefined
        if (ownerTeam && targetOwnerTeam && ownerTeam === targetOwnerTeam) continue

        const impactRadius = (config.hitRadius + projectileInterceptRadius(currentProjectile)) * aaFactor
        const impact = segmentCircleImpact(prevProj.pos, proj.pos, currentProjectile.pos, impactRadius)
        if (impact) {
          const impactProj = { ...proj, pos: impact }
          events.push(
            makeHitEvent(state.tick, impactProj, currentProjectile.id),
            { tick: state.tick, type: 'entity.destroyed', targetId: currentProjectile.id, position: { ...currentProjectile.pos } },
          )
          if (ownerTeam === 'player') metrics = recordWeaponIntercept(metrics, metricId)
          entities.set(currentProjectile.id, { ...currentProjectile, destroyed: true })
          proj = { ...proj, pos: impact, destroyed: true }
          hit = true
          break
        }
      }
    }

    if (!hit && proj.weaponType === 'aa') {
      for (const plane of entities.values()) {
        if (plane.kind !== 'aircraft' || plane.destroyed || plane.team === ownerTeam) continue
        if (proj.aircraftOnly && Math.abs(proj.pos.z - plane.pos.z) > 22) continue
        const impact = segmentCircleImpact(prevProj.pos, proj.pos, plane.pos, (config.hitRadius + 22) * aaFactor)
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

    let detonation: CombatEvent | undefined
    // A single beam can cross several ships. Resolve by distance along the shot.
    const candidates = traceFor(proj.weaponId)
      ? [...ships].sort((a, b) => (a.pos.x - b.pos.x) * proj.vel.x + (a.pos.y - b.pos.y) * proj.vel.y)
      : ships
    for (const ship of candidates) {
      const currentShip = entities.get(ship.id)
      if (!currentShip || currentShip.kind !== 'ship' || currentShip.destroyed) continue
      if (ownerTeam && ownerTeam === currentShip.team) continue
      if (!strategy.canDamageShip(currentShip)) continue

      if (shore && (currentShip.pos.x - shore.x) * proj.vel.x + (currentShip.pos.y - shore.y) * proj.vel.y > 0) continue
      const guided = anchored && proj.weaponId?.endsWith('.guided')
      const radius = guided ? 75 : config.hitRadius
      const impact = segmentCircleImpact(prevProj.pos, proj.pos, currentShip.pos, radius)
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
      for (const building of buildings) {
        const currentBuilding = entities.get(building.id)
        if (!currentBuilding || currentBuilding.kind !== 'building' || currentBuilding.destroyed) continue
        if (ownerTeam && currentBuilding.team !== 'neutral' && ownerTeam === currentBuilding.team) continue
        if (!strategy.canTargetBuilding(currentBuilding)) continue

        const airbase = currentBuilding.templateId.includes('airfield')
        // Long paved areas take damage at touchdown, not from shells flying over them.
        const port = isPortSite(currentBuilding)
        if ((airbase || port) && proj.lifetime > 0) continue
        if (port && !onPortSite(currentBuilding, proj.pos.x, proj.pos.y)) continue
        const pavement = airbase ? airfieldAxes(currentBuilding,
          proj.pos.x - currentBuilding.pos.x, proj.pos.y - currentBuilding.pos.y) : undefined
        if (pavement && !onAirfieldPavement(...pavement)) continue
        const impact = pavement || port ? proj.pos :
          segmentCircleImpact(prevProj.pos, proj.pos, currentBuilding.pos, Math.max(config.hitRadius, currentBuilding.radius))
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
      metrics = applyBlast(detonation, proj, ownerTeam, entities, state.mapObstacles, events, metrics)
    }
    entities.set(id, proj)
  }

  const blasts = stepPortBlasts(entities, state.tick, events)
  metrics.playerDamageTaken += blasts.playerDamage
  metrics.enemiesDestroyed += blasts.enemiesDestroyed
  return { ...state, entities, eventLog: [...state.eventLog, ...events], metrics }
}

function projectilePriority(proj: ProjectileEntity): number {
  return proj.weaponType === 'aa' ? 1 : 0
}

function advanceProjectile(proj: ProjectileEntity): ProjectileEntity {
  // The final step of a fast, unscattered shot must stop at the aim point.
  if (proj.lifetime === 1 && proj.targetPos && traceFor(proj.weaponId)) {
    return { ...proj, pos: { ...proj.targetPos }, lifetime: 0 }
  }
  return {
    ...proj,
    pos: { x: proj.pos.x + proj.vel.x, y: proj.pos.y + proj.vel.y, z: proj.aircraftOnly ? proj.pos.z + proj.vel.z : 0 },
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

function recordWeaponHit(
  metrics: CombatState['metrics'],
  weaponType: string,
  damage: number,
): CombatState['metrics'] {
  return {
    ...metrics,
    hitCountByWeapon: {
      ...metrics.hitCountByWeapon,
      [weaponType]: (metrics.hitCountByWeapon[weaponType] ?? 0) + 1,
    },
    damageByWeapon: {
      ...metrics.damageByWeapon,
      [weaponType]: (metrics.damageByWeapon[weaponType] ?? 0) + damage,
    },
  }
}

function recordWeaponIntercept(
  metrics: CombatState['metrics'],
  weaponType: string,
): CombatState['metrics'] {
  return {
    ...metrics,
    hitCountByWeapon: {
      ...metrics.hitCountByWeapon,
      [weaponType]: (metrics.hitCountByWeapon[weaponType] ?? 0) + 1,
    },
  }
}

function distance2d(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.sqrt(dx * dx + dy * dy)
}

function segmentCircleImpact(
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  center: { x: number; y: number; z: number },
  radius: number,
): { x: number; y: number; z: number } | undefined {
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
