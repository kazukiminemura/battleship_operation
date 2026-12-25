import { weaponMountDimensions, combatModelScale, MODEL_UNITS_PER_METRE, SHIP_DIMS } from '../data/ship-dimensions'
import { isDebugBattery } from '../data/debug-batteries'
import { onTarget, turretPivot, type Turret } from './turret-traverse'
import { blockedByGun } from './gun-line-of-fire'
import { MAX_MAIN_GUN_BARRELS } from './types'
import type { CombatState, ShipEntity, ProjectileEntity, WeaponType, CombatEvent } from './types'
import type { SeededRandom } from './random'
import { getWeaponConfig } from './weapon-strategies'
import { GUN_PROFILES, calcDispersionHalfAngle } from './gun-profiles'
import { firesImmediately, firingArcForWeapon, isDirectionWithinFiringArc } from './firing-arcs'
export { WEAPON_CONFIGS } from './weapon-strategies'

let projectileCounter = 0

export function stepWeaponCooldowns(state: CombatState): CombatState {
  const entities = new Map(state.entities)

  for (const [id, entity] of entities) {
    if (entity.kind !== 'ship' || entity.destroyed) continue
    const ship = entity as ShipEntity
    const rushing = id === 'ship.player' && state.tick < (state.rush?.until ?? 0)
    const weapons = ship.weapons.map(w => {
      if (w.cooldownTick <= 0) return w
      const rate = (w.reloadRate ?? 1) * (rushing && w.type !== 'aa' ? 3 : 1)
      return { ...w, cooldownTick: Math.max(0, Math.round((w.cooldownTick - rate) * 100) / 100) }
    })
    entities.set(id, { ...ship, weapons })
  }

  return { ...state, entities }
}

export function fireWeapon(
  state: CombatState,
  actorId: string,
  weaponType: WeaponType,
  target: { x: number; y: number; z: number },
  rng: SeededRandom
): CombatState {
  const actor = state.entities.get(actorId)
  if (!actor || actor.kind !== 'ship' || actor.destroyed) return state

  const ship = actor as ShipEntity
  const weaponIdx = ship.weapons.findIndex(w => w.type === weaponType)
  if (weaponIdx < 0) return state

  return fireWeaponAtSlot(state, actorId, weaponIdx, target, rng)
}

export function fireWeaponAtSlot(
  state: CombatState,
  actorId: string,
  weaponIdx: number,
  target: { x: number; y: number; z: number },
  rng: SeededRandom
): CombatState {
  const actor = state.entities.get(actorId)
  if (!actor || actor.kind !== 'ship' || actor.destroyed) return state

  const ship = actor as ShipEntity
  const weapon = ship.weapons[weaponIdx]!
  if (!weapon) return state
  if (ship.damageControl?.jam && weapon.type !== 'aa') return state
  if (weapon.cooldownTick > 0 || weapon.ammo <= 0) return state

  const weaponType = weapon.type
  const instant = firesImmediately(actorId, weaponType)
  const cfg = getWeaponConfig(weapon.id, weaponType)
  const profile = (weaponType === 'gun' || weaponType === 'secondary')
    ? GUN_PROFILES[weapon.id]
    : undefined

  const entities = new Map(state.entities)
  const muzzlePositions: Array<{ x: number; y: number; z: number }> = []
  const mountEntries = weapon.mounts?.length
    ? weapon.mounts
    : [weapon]
  const leader = actorId.startsWith('ship.escort.') ? entities.get('ship.player') : undefined
  const command = leader?.kind === 'ship' && !leader.destroyed ? leader.systems?.command ?? 0 : 0
  const dispersion = (1 - (ship.systems?.accuracy ?? 0) / 200) * (1 - command / 200)
  let ammoRemaining = weapon.ammo
  let totalShots = 0
  let firstTarget = target
  let firstMuzzle: { x: number; y: number; z: number } | null = null

  for (const [index, mountEntry] of mountEntries.entries()) {
    if (ship.damageControl?.guns[`${weaponIdx}:${index}`]) continue
    const turret = ship.traverse?.mounts.find(t => t.slot === weaponIdx && t.index === index)
    if (!instant && turret && !onTarget(ship, turret, target)) continue
    if (ammoRemaining <= 0) break
    const mountedWeapon = { ...weapon, mount: mountEntry.mount, firingArc: mountEntry.firingArc,
      barrels: mountEntry.barrels, muzzle: mountEntry.muzzle ?? weapon.muzzle }
    const muzzle = weaponMuzzlePosition(ship, mountedWeapon, weaponIdx, target, turret)
    const dx = target.x - muzzle.x
    const dy = target.y - muzzle.y
    const distance = Math.sqrt(dx * dx + dy * dy)
    if (!instant) {
      if (distance > cfg.maxRange || !isWithinFiringArc(ship, mountedWeapon, dx, dy)) continue
      if ((weaponType === 'gun' || weaponType === 'secondary') &&
        blockedByGun(ship, weaponIdx, index, target)) continue
    }

    // Keep the aim direction on distant clicks, including beams that snap to targetPos.
    const baseDirX = distance > 0 ? dx / distance : 1
    const baseDirY = distance > 0 ? dy / distance : 0
    const dist = Math.min(distance, cfg.maxRange)
    const endpoint = distance > dist
      ? { ...target, x: muzzle.x + baseDirX * dist, y: muzzle.y + baseDirY * dist }
      : target
    if (!firstMuzzle) firstTarget = endpoint
    const requestedBarrels = mountEntry.barrels ?? weapon.barrels ?? defaultBarrelsForWeapon(weapon.id, weaponType)
    const barrelOffsets = barrelMuzzleOffsets(Math.min(requestedBarrels, ammoRemaining), weaponType)
    const grouped = weapon.ammo > 1 && (mountEntries.length > 1 || barrelOffsets.length > 1)
    const concentration = grouped ? ship.systems?.concentration ?? 0 : 0
    const flightTicks = Math.max(1, Math.ceil(dist / cfg.speed))
    const speed = distance > dist ? dist / flightTicks : cfg.speed

    for (let barrelIndex = 0; barrelIndex < barrelOffsets.length; barrelIndex++) {
      const barrelOffset = barrelOffsets[barrelIndex]!
      let dirX = baseDirX
      let dirY = baseDirY

      if (profile) {
        const halfAngle = calcDispersionHalfAngle(profile, dist, cfg.maxRange) * dispersion * (1 - concentration / 200)
        const spread = rng.nextFloat(-halfAngle, halfAngle)
        ;[dirX, dirY] = rotateDir(dirX, dirY, spread)
      } else if (weaponType === 'torpedo') {
        ;[dirX, dirY] = rotateDir(dirX, dirY, torpedoFanAngle(barrelIndex, barrelOffsets.length))
      }

      const launchPos = offsetMuzzleByBarrel(muzzle, baseDirX, baseDirY, barrelOffset)
      firstMuzzle ??= muzzle
      muzzlePositions.push(launchPos)
      const damage = rng.nextFloat(cfg.damageMin, cfg.damageMax) * (weapon.damageRate ?? 1)
      const projId = `proj.${actorId}.${weaponType}.${projectileCounter++}`

      const projectile: ProjectileEntity = {
        kind: 'projectile',
        id: projId,
        pos: launchPos,
        vel: { x: dirX * speed, y: dirY * speed, z: 0 },
        ownerId: actorId,
        weaponId: weapon.id,
        weaponType,
        launchPos,
        targetPos: { ...endpoint },
        damage,
        lifetime: Math.min(cfg.lifetime, flightTicks),
        initialLifetime: Math.min(cfg.lifetime, flightTicks),
        maxHeight: cfg.maxHeight,
        destroyed: false,
      }

      entities.set(projId, projectile)
      ammoRemaining--
      totalShots++
    }
  }
  if (totalShots === 0 || !firstMuzzle) return state

  const updatedWeapons = ship.weapons.map((w, i) =>
    i === weaponIdx ? { ...w, cooldownTick: cfg.cooldown, ammo: ammoRemaining } : w
  )

  const firedEvent: CombatEvent = {
    tick: state.tick,
    type: 'weapon.fired',
    sourceId: actorId,
    weaponId: weapon.id,
    position: { ...firstMuzzle },
    targetPosition: { ...firstTarget },
    salvoCount: totalShots,
    muzzlePositions,
  }

  const traverse = ship.traverse
  entities.set(actorId, { ...ship, weapons: updatedWeapons,
    ...(traverse && { traverse: { ...traverse, orders: traverse.orders.filter(order => order.slot !== weaponIdx) } }),
  })

  return { ...state, entities, eventLog: [...state.eventLog, firedEvent] }
}

function torpedoFanAngle(index: number, count: number): number {
  if (count <= 1) return 0
  const totalFan = Math.min(0.34, 0.10 + count * 0.055)
  return (index - (count - 1) / 2) * (totalFan / (count - 1))
}

function rotateDir(x: number, y: number, angle: number): [number, number] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [x * c - y * s, x * s + y * c]
}

export function salvoSize(weaponType: WeaponType, barrels: number): number {
  const limit = weaponType === 'missile' ? 30 : weaponType === 'gun' ? MAX_MAIN_GUN_BARRELS : 4
  return Math.min(limit, Math.max(1, Math.round(Number.isFinite(barrels) ? barrels : 1)))
}

function barrelMuzzleOffsets(barrels: number, weaponType: WeaponType): number[] {
  const count = salvoSize(weaponType, barrels)
  const step = weaponType === 'gun' ? 5.2
    : weaponType === 'secondary' ? 3.4
      : weaponType === 'torpedo' ? 4.2
        : weaponType === 'missile' ? Math.min(3.2, 12 / count)
          : 1.1
  return Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * step)
}

function offsetMuzzleByBarrel(
  muzzle: { x: number; y: number; z: number },
  dirX: number,
  dirY: number,
  lateralOffset: number,
): { x: number; y: number; z: number } {
  return {
    x: muzzle.x - dirY * lateralOffset,
    y: muzzle.y + dirX * lateralOffset,
    z: muzzle.z,
  }
}

function defaultBarrelsForWeapon(weaponId: string, weaponType: WeaponType): number {
  if (weaponId.includes('single')) return 1
  if (weaponId.includes('.twin')) return 2
  if (weaponType === 'torpedo' || weaponType === 'missile') return 4
  if (weaponType === 'aa') return 2
  return 1
}

function isWithinFiringArc(ship: ShipEntity, weapon: ShipEntity['weapons'][number], dx: number, dy: number): boolean {
  const relative = Math.atan2(dy, dx) - ship.angle
  const arc = weapon.firingArc ?? firingArcForWeapon(weapon.type, weapon.mount ?? legacyMountFromWeaponId(weapon.id))
  return isDirectionWithinFiringArc(relative, arc)
}

function legacyMountFromWeaponId(weaponId: string): { x: number; y: number } | undefined {
  if (weaponId.includes('.port')) return { x: -0.7, y: 0 }
  if (weaponId.includes('.starboard')) return { x: 0.7, y: 0 }
  if (weaponId.includes('.aft')) return { x: 0, y: 0.7 }
  if (weaponId.includes('.forward')) return { x: 0, y: -0.7 }
  return undefined
}

function weaponMuzzlePosition(
  ship: ShipEntity,
  weapon: ShipEntity['weapons'][number],
  weaponIdx: number,
  target?: { x: number; y: number; z: number },
  turret?: Turret,
): { x: number; y: number; z: number } {
  const dim = weaponMountDimensions(ship.templateId)
  const offset = weapon.mount
    ? weaponMountOffset(weapon.mount, dim)
    : weaponLocalOffset(weapon.id, weaponIdx, dim)
  const cosA = Math.cos(ship.angle)
  const sinA = Math.sin(ship.angle)
  const mountWorld = turret ? { ...turretPivot(ship, turret), z: 0 } : {
    x: ship.pos.x + cosA * offset.lon + sinA * offset.lat,
    y: ship.pos.y + sinA * offset.lon - cosA * offset.lat,
    z: 0,
  }
  if (!target) return mountWorld

  const scale = weapon.muzzle ? combatModelScale(ship.templateId) * MODEL_UNITS_PER_METRE : 1
  if (weapon.muzzle) mountWorld.z = weapon.muzzle.heightM * scale
  const barrel = weapon.muzzle ? weapon.muzzle.extensionM * scale
    : weaponMuzzleExtension(weapon.type, weapon.id, SHIP_DIMS[ship.templateId] ?? dim)
  if (barrel <= 0) return mountWorld

  const dx = target.x - mountWorld.x
  const dy = target.y - mountWorld.y
  const dist = Math.hypot(dx, dy)
  if (dist <= 0.001) return mountWorld

  return {
    x: mountWorld.x + (dx / dist) * barrel,
    y: mountWorld.y + (dy / dist) * barrel,
    z: mountWorld.z,
  }
}

function weaponMountOffset(mount: { x: number; y: number }, dim: { l: number; w: number }): { lon: number; lat: number } {
  return {
    lon: -mount.y * dim.l * 0.42,
    lat: -mount.x * dim.w * 0.30,
  }
}

function weaponLocalOffset(weaponId: string, weaponIdx: number, dim: { l: number; w: number }): { lon: number; lat: number } {
  if (weaponId.includes('forward')) return { lon: dim.l * 0.34, lat: 0 }
  if (weaponId.includes('center')) return { lon: dim.l * 0.10, lat: 0 }
  if (weaponId.includes('aft')) return { lon: -dim.l * 0.32, lat: 0 }
  if (weaponId.includes('port')) return { lon: -dim.l * 0.08, lat: dim.w * 0.28 }
  if (weaponId.includes('starboard')) return { lon: -dim.l * 0.08, lat: -dim.w * 0.28 }
  if (weaponId.includes('torpedo')) return { lon: -dim.l * 0.03, lat: weaponIdx % 2 === 0 ? dim.w * 0.36 : -dim.w * 0.36 }
  if (weaponId.includes('aa')) return { lon: -dim.l * 0.02, lat: 0 }
  if (weaponId.includes('missile')) return { lon: -dim.l * 0.18, lat: 0 }
  if (weaponIdx === 0) return { lon: dim.l * 0.26, lat: 0 }
  if (weaponIdx === 1) return { lon: -dim.l * 0.26, lat: 0 }
  return { lon: 0, lat: 0 }
}

function weaponMuzzleExtension(type: WeaponType, weaponId: string, dim: { l: number; w: number }): number {
  if (type === 'torpedo') return dim.w * 0.20
  if (type === 'aa') return dim.w * 0.14
  if (type === 'missile') return dim.w * 0.28
  if (isDebugBattery(weaponId) || weaponId.includes('460mm')) return dim.l * 0.10
  if (weaponId.includes('406mm')) return dim.l * 0.085
  if (type === 'secondary') return dim.l * 0.045
  return dim.l * 0.060
}
