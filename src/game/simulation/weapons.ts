import { weaponLocalOffset, weaponMountDimensions, combatModelScale, MODEL_UNITS_PER_METRE, SHIP_DIMS } from '../data/ship-dimensions'
import { isDebugBattery } from '../data/debug-batteries'
import { WAVE_BEAM_TICKS, WAVE_CANNON_ID, WAVE_CHARGE_TICKS, WAVE_PULSE_TICKS } from '../data/extended-weapons'
import { MAX_TORPEDO_TUBES } from '../data/default-armament'
import { bearing, gunPitch, onTarget, turretPivot, visualMuzzles, type Turret } from './turret-traverse'
import { blockedByGun, blockedByStructure } from './gun-line-of-fire'
import { mineKind } from './mines'
import { commandDelayTicks } from './command-delay'
import { isDepthCharge } from './depth-charge'
import { MAX_MAIN_GUN_BARRELS } from './types'
import type { CombatState, ShipEntity, ProjectileEntity, WeaponType, CombatEvent, Vec3, WeaponMount, WeaponState, GunBore } from './types'
import type { SeededRandom } from './random'
import { weaponBallistics, projectileFlightTicks } from './weapon-strategies'
import { recordShots } from './weapon-metrics'
import { ballisticProfile, calcDispersionHalfAngle } from './gun-profiles'
import { radarSpreadReduction } from '../data/system-ratings'
import { firesImmediately, isDirectionWithinFiringArc, mountedFiringArc, pointsInboard } from './firing-arcs'

let projectileCounter = 0

export function stepWeaponCooldowns(state: CombatState, entities = new Map(state.entities)): CombatState {
  for (const [id, ship] of entities) {
    if (ship.kind !== 'ship' || ship.destroyed) continue
    if (!ship.weapons.some(w => w.cooldownTick > 0 || w.autoFireDelayTicks)) continue
    const rushing = id === 'ship.player' && state.tick < (state.rush?.until ?? 0)
    const weapons = ship.weapons.map(w => {
      if (w.cooldownTick <= 0) {
        return w.autoFireDelayTicks ? { ...w, autoFireDelayTicks: w.autoFireDelayTicks - 1 } : w
      }
      const rate = (w.reloadRate ?? 1) * (rushing && w.type !== 'aa' ? 3 : 1)
      const cooldownTick = Math.max(0, Math.round((w.cooldownTick - rate) * 100) / 100)
      // Start the wait on reload completion, even when auto-fire is toggled off.
      if (cooldownTick === 0 && id === 'ship.player') {
        return { ...w, cooldownTick, autoFireDelayTicks: commandDelayTicks(ship.systems?.command ?? 0) }
      }
      return { ...w, cooldownTick }
    })
    entities.set(id, { ...ship, weapons })
  }

  return { ...state, entities }
}

export function fireWeapon(
  state: CombatState,
  actorId: string,
  weaponType: WeaponType,
  target: Vec3,
  rng: SeededRandom
): CombatState {
  const ship = state.entities.get(actorId)
  if (ship?.kind !== 'ship' || ship.destroyed) return state
  const weaponIdx = ship.weapons.findIndex(w => w.type === weaponType)
  if (weaponIdx < 0) return state

  return fireWeaponAtSlot(state, actorId, weaponIdx, target, rng)
}

export function fireWeaponAtSlot(
  state: CombatState,
  actorId: string,
  weaponIdx: number,
  target: Vec3,
  rng: SeededRandom,
  owned?: CombatState['entities'],
): CombatState {
  const ship = state.entities.get(actorId)
  if (ship?.kind !== 'ship' || ship.destroyed) return state
  const weapon = ship.weapons[weaponIdx]
  if (!weapon) return state
  if (ship.damageControl?.jam && weapon.type !== 'aa') return state
  if (weapon.cooldownTick > 0 || weapon.ammo <= 0 || weapon.waveCharge || weapon.waveBeam) return state
  if (weapon.id === WAVE_CANNON_ID) {
    if (slotAim(ship, weaponIdx, target).obstruction) return state
    return setWaveCharge(state, ship, weaponIdx, {
      startedAt: state.tick, fireAt: state.tick + WAVE_CHARGE_TICKS, target: { ...target },
    })
  }
  return launch(state, ship, weaponIdx, target, rng, owned)
}

function setWaveCharge(state: CombatState, ship: ShipEntity, slot: number, waveCharge?: WeaponState['waveCharge']) {
  const weapons = ship.weapons.slice()
  weapons[slot] = { ...weapons[slot]!, waveCharge }
  const entities = new Map(state.entities)
  entities.set(ship.id, { ...ship, weapons })
  return { ...state, entities }
}

// A charge locks a point. After ignition the guns hold the same world
// bearing even as the ship moves, until a mount is blocked or disabled.
export function stepWaveCharges(state: CombatState, rng: SeededRandom) {
  let next = state
  for (const entity of state.entities.values()) {
    if (entity.kind !== 'ship' || !entity.weapons.some(w => w.waveCharge || w.waveBeam)) continue
    for (const [slot, weapon] of entity.weapons.entries()) {
      if (weapon.waveBeam) {
        next = trackWaveBeam(next, next.entities.get(entity.id) as ShipEntity, slot, weapon.waveBeam)
        continue
      }
      const charge = weapon.waveCharge
      if (!charge) continue
      const ship = next.entities.get(entity.id) as ShipEntity
      const blocked = ship.destroyed || ship.hp <= 0 || ship.damageControl?.jam || weapon.ammo <= 0 ||
        weapon.cooldownTick > 0 || slotAim(ship, slot, charge.target).obstruction
      if (!blocked && state.tick < charge.fireAt) continue
      next = setWaveCharge(next, ship, slot)
      if (!blocked) next = launch(next, next.entities.get(ship.id) as ShipEntity, slot, charge.target, rng)
    }
  }
  return next
}

type WaveBeam = NonNullable<WeaponState['waveBeam']>
type Emitter = WaveBeam['emitters'][number]

function waveOrigin(ship: ShipEntity, slot: number, emitter: Emitter, range: number) {
  const { index, barrel, direction } = emitter
  if (ship.destroyed || ship.hp <= 0 || ship.damageControl?.jam || ship.damageControl?.guns[slot + ':' + index]) return
  const weapon = ship.weapons[slot]!
  const entry = weapon.mounts?.[index] ?? weapon
  const turret = ship.traverse?.mounts.find(t => t.slot === slot && t.index === index)
  const pivot = weaponPivot(ship, entry, slot, turret)
  const target = { x: pivot.x + direction.x * range, y: pivot.y + direction.y * range, z: 0 }
  const aim = mountAim(ship, slot, index, entry, target, turret, true)
  if (aim.obstruction) return
  const count = entry.barrels ?? weapon.barrels ?? 1
  const offset = (barrel - (count - 1) / 2) * barrelSpacing('gun', count)
  return aim.bores?.[barrel]?.origin ?? offsetMuzzleByBarrel(aim.muzzle, direction.x, direction.y, offset)
}

function trackWaveBeam(state: CombatState, ship: ShipEntity, slot: number, beam: WaveBeam) {
  const range = weaponBallistics(WAVE_CANNON_ID, 'gun').maxRange
  const emitters = state.tick >= beam.endsAt ? [] : beam.emitters.filter(e => waveOrigin(ship, slot, e, range))
  const weapons = ship.weapons.slice()
  weapons[slot] = { ...weapons[slot]!, waveBeam: emitters.length ? { ...beam, emitters } : undefined }
  const traverse = ship.traverse
  const entities = new Map(state.entities)
  entities.set(ship.id, { ...ship, weapons, ...(traverse && { traverse: {
    ...traverse, mounts: traverse.mounts.map(t => {
      const emitter = t.slot === slot && emitters.find(e => e.index === t.index)
      if (!emitter) return t
      const { x, y } = emitter.direction
      return { ...t, yaw: ship.angle - Math.atan2(y, x) - Math.PI / 2, pitch: 0 }
    }),
  } }) })
  return { ...state, entities }
}

// The wave cannon passes through terrain. Both contact tests and rendering
// use the full range from each live barrel, even when aiming at an island.
export function waveBeamRays(ship: ShipEntity, slot: number) {
  const beam = ship.weapons[slot]?.waveBeam
  const rays: { start: Vec3; end: Vec3; emitter: Emitter }[] = []
  if (!beam) return rays
  const range = weaponBallistics(WAVE_CANNON_ID, 'gun').maxRange
  for (const emitter of beam.emitters) {
    const start = waveOrigin(ship, slot, emitter, range)
    if (!start) continue
    const { direction } = emitter
    const limit = { x: start.x + direction.x * range, y: start.y + direction.y * range, z: 0 }
    rays.push({ start, end: limit, emitter })
  }
  return rays
}

export function waveChargeMuzzles(ship: ShipEntity, slot: number, visual = false): Vec3[] {
  const weapon = ship.weapons[slot]
  if (!weapon?.waveCharge || ship.destroyed || ship.damageControl?.jam || weapon.ammo <= 0) return []
  const entries = weapon.mounts?.length ? weapon.mounts : [weapon]
  const origins: Vec3[] = []
  for (const [index, entry] of entries.entries()) {
    if (ship.damageControl?.guns[slot + ':' + index]) continue
    const turret = ship.traverse?.mounts.find(t => t.slot === slot && t.index === index)
    const aim = mountAim(ship, slot, index, entry, weapon.waveCharge.target, turret, true)
    if (aim.obstruction) continue
    const tips = visual && turret && visualMuzzles(ship, turret)
    if (tips) origins.push(...tips)
    else if (aim.bores?.length) origins.push(...aim.bores.map(bore => bore.origin))
    else origins.push(aim.muzzle)
  }
  return origins.slice(0, weapon.ammo)
}

function launch(state: CombatState, ship: ShipEntity, weaponIdx: number, target: Vec3, rng: SeededRandom, owned?: CombatState['entities']) {
  const actorId = ship.id
  const weapon = ship.weapons[weaponIdx]!
  const weaponType = weapon.type
  const instant = firesImmediately(actorId, weaponType)
  const cfg = weaponBallistics(weapon.id, weaponType)
  const profile = (weaponType === 'gun' || weaponType === 'secondary')
    ? ballisticProfile(weapon.id)
    : undefined

  // Most firing orders wait for traverse or clearance. Copy the fleet only on discharge.
  let entities: CombatState['entities'] | undefined
  const muzzlePositions: Vec3[] = []
  const bores: NonNullable<CombatEvent['bores']> = []
  const emitters: Emitter[] = []
  const firing = new Map<Turret, Turret>()
  const mountEntries = weapon.mounts?.length
    ? weapon.mounts
    : [weapon]
  const leader = actorId.startsWith('ship.escort.') ? state.entities.get('ship.player') : undefined
  const command = leader?.kind === 'ship' && !leader.destroyed ? leader.systems?.command ?? 0 : 0
  const dispersion = (1 - (ship.systems?.accuracy ?? 0) / 200) * (1 - command / 200)
  const areaFactor = Math.sqrt(1 - (ship.systems?.dispersionArea ?? 0) / 100)
  let ammoRemaining = weapon.ammo
  let firstTarget = target
  let firstMuzzle: Vec3 | null = null

  for (const [index, mountEntry] of mountEntries.entries()) {
    if (ship.damageControl?.guns[`${weaponIdx}:${index}`]) continue
    const turret = ship.traverse?.mounts.find(t => t.slot === weaponIdx && t.index === index)
    if (!instant && turret && !onTarget(ship, turret, target)) continue
    if (ammoRemaining <= 0) break
    const { muzzle, dx, dy, range, distance, obstruction, bores: tubes, pitch } = mountAim(ship, weaponIdx, index, mountEntry, target, turret, true)
    if (obstruction || (!instant && distance > cfg.maxRange)) continue
    entities ??= owned ?? new Map(state.entities)
    if (turret && tubes) {
      const aimed = { ...turret, yaw: bearing(ship, turret, target), pitch }
      firing.set(turret, aimed)
      const tips = visualMuzzles(ship, aimed)
      // One simulated bore may illuminate several optical channels.
      if (tips) tubes.forEach((bore, i) => { bore.visualOrigins = tubes.length === 1 ? tips : [tips[i]!] })
    }

    // Keep the aim direction on distant clicks, including beams that snap to targetPos.
    const baseDirX = dx / range
    const baseDirY = dy / range
    const dist = Math.min(distance, cfg.maxRange)
    const endpoint = distance > dist
      ? { ...target, x: muzzle.x + baseDirX * dist, y: muzzle.y + baseDirY * dist }
      : target
    if (!firstMuzzle) firstTarget = endpoint
    const requestedBarrels = mountEntry.barrels ?? weapon.barrels ?? defaultBarrelsForWeapon(weapon.id, weaponType)
    const count = salvoSize(weaponType, Math.min(requestedBarrels, ammoRemaining))
    const spacing = barrelSpacing(weaponType, count)
    const grouped = weapon.ammo > 1 && (mountEntries.length > 1 || count > 1)
    const concentration = grouped ? ship.systems?.concentration ?? 0 : 0
    const interference = barrelInterference(count)
    const longRange = Math.max(0, 2 * dist / cfg.maxRange - 1)
    const radarFactor = ship.damageControl?.jam ? 1 : 1 - radarSpreadReduction(ship.systems?.radar ?? 0) * longRange
    const spread = profile ? calcDispersionHalfAngle(profile, dist, cfg.maxRange)
      * dispersion * (1 - concentration / 200) * areaFactor * interference * radarFactor : 0
    const lateralScale = profile ? lateralSpreadScale(dist) : 0
    const flightTicks = projectileFlightTicks(dist, cfg)
    const speed = cfg.speed

    for (let barrelIndex = 0; barrelIndex < count; barrelIndex++) {
      const barrelOffset = (barrelIndex - (count - 1) / 2) * spacing
      let dirX = baseDirX
      let dirY = baseDirY
      let landing = endpoint
      let ticks = flightTicks
      const bore = tubes?.[barrelIndex]
      const launchPos = weapon.id === WAVE_CANNON_ID && bore
        ? bore.origin : offsetMuzzleByBarrel(muzzle, baseDirX, baseDirY, barrelOffset)

      if (profile) {
        // Reflect overshoots so shells do not cluster at maximum range.
        const phase = rng.next() * Math.PI * 2
        const radius = Math.sqrt(rng.next()) * spread
        const sampled = dist * (1 + 1.25 * radius * Math.sin(phase))
        const range = cfg.maxRange - Math.abs(cfg.maxRange - sampled)
        ;[dirX, dirY] = rotateDir(dirX, dirY, lateralScale * radius * Math.cos(phase))
        landing = { x: launchPos.x + dirX * range, y: launchPos.y + dirY * range, z: endpoint.z }
        ticks = projectileFlightTicks(range, cfg)
      } else if (weaponType === 'torpedo') {
        ;[dirX, dirY] = rotateDir(dirX, dirY, torpedoFanAngle(barrelIndex, count))
        if (barrelOffset && (mineKind(weapon.id) || isDepthCharge(weapon.id))) {
          landing = { x: launchPos.x + dirX * dist, y: launchPos.y + dirY * dist, z: 0 }
        }
      }

      firstMuzzle ??= weapon.id === WAVE_CANNON_ID ? launchPos : muzzle
      muzzlePositions.push(launchPos)
      bores.push(bore)
      const damage = rng.nextFloat(cfg.damageMin, cfg.damageMax) * (weapon.damageRate ?? 1)
      if (weapon.id === WAVE_CANNON_ID) {
        // The opening front can pierce a fully armoured VII battleship.
        // Later contacts share one more rated shot over the remaining pulses.
        const remainingPulses = Math.ceil(WAVE_BEAM_TICKS / WAVE_PULSE_TICKS) - 1
        emitters.push({ index, barrel: barrelIndex, direction: { x: dirX, y: dirY, z: 0 },
          initialDamage: damage * 3, pulseDamage: damage / remainingPulses })
        ammoRemaining--
        continue
      }
      const projId = `proj.${actorId}.${weaponType}.${projectileCounter++}`

      const lifetime = Math.min(cfg.lifetime, ticks)
      const projectile: ProjectileEntity = {
        kind: 'projectile',
        id: projId,
        pos: launchPos,
        vel: { x: dirX * speed, y: dirY * speed, z: 0 },
        ownerId: actorId,
        weaponId: weapon.id,
        weaponType,
        launchPos,
        ...(bore && { bore }),
        targetPos: { ...landing },
        damage,
        lifetime,
        initialLifetime: lifetime,
        maxHeight: cfg.maxHeight,
        destroyed: false,
      }

      entities.set(projId, projectile)
      ammoRemaining--
    }
  }
  if (!firstMuzzle || !entities) return state

  const updatedWeapons = ship.weapons.slice()
  const discharged = { ...weapon, cooldownTick: cfg.cooldown, autoFireDelayTicks: 0, ammo: ammoRemaining }
  if (emitters.length) {
    discharged.waveBeam = { startedAt: state.tick, endsAt: state.tick + WAVE_BEAM_TICKS, emitters,
      aimDistance: Math.hypot(target.x - firstMuzzle.x, target.y - firstMuzzle.y) }
  }
  updatedWeapons[weaponIdx] = discharged

  const firedEvent: CombatEvent = {
    tick: state.tick,
    type: 'weapon.fired',
    sourceId: actorId,
    weaponId: weapon.id,
    position: { ...firstMuzzle },
    targetPosition: { ...firstTarget },
    salvoCount: muzzlePositions.length,
    muzzlePositions,
    ...(bores.some(Boolean) && { bores }),
  }

  const traverse = ship.traverse
  entities.set(actorId, { ...ship, weapons: updatedWeapons,
    ...(traverse && { traverse: { ...traverse,
      mounts: traverse.mounts.map(t => firing.get(t) ?? t),
      orders: traverse.orders.filter(order => order.slot !== weaponIdx) } }),
  })

  const metrics = ship.team === 'player' ? recordShots(state.metrics, weapon.id, muzzlePositions.length) : state.metrics
  return { ...state, entities, metrics, eventLog: [...state.eventLog, firedEvent] }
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
  const limit = weaponType === 'missile' ? 30
    : weaponType === 'gun' ? MAX_MAIN_GUN_BARRELS
      : weaponType === 'torpedo' ? MAX_TORPEDO_TUBES : 4
  return Math.min(limit, Math.max(1, Math.round(Number.isFinite(barrels) ? barrels : 1)))
}

function barrelInterference(count: number) {
  return 1 + .12 * (count - 1)
}

function lateralSpreadScale(distance: number) {
  // Bound the added lateral error beyond 1 km to preserve long-range fire control.
  return Math.max(.85, 1.35 / Math.sqrt(Math.max(1, distance / 1000)))
}

// Nominal full width at 1 km, including muzzle spacing, before ship bonuses.
export function nominalGunSpread(id: string, type: 'gun' | 'secondary', barrels: number) {
  const profile = ballisticProfile(id)
  const distance = 1000
  const { maxRange } = weaponBallistics(id, type)
  if (!profile || maxRange < distance) return
  const count = salvoSize(type, barrels)
  const angle = calcDispersionHalfAngle(profile, distance, maxRange)
    * barrelInterference(count) * lateralSpreadScale(distance)
  return (count - 1) * barrelSpacing(type, count) + 2 * distance * Math.sin(angle)
}

function barrelSpacing(weaponType: WeaponType, count: number) {
  return weaponType === 'gun' ? 5.2
    : weaponType === 'secondary' ? 3.4
      : weaponType === 'torpedo' ? 4.2
        : weaponType === 'missile' ? Math.min(3.2, 12 / count)
          : 1.1
}

function offsetMuzzleByBarrel(
  muzzle: Vec3,
  dirX: number,
  dirY: number,
  lateralOffset: number,
): Vec3 {
  return {
    x: muzzle.x - dirY * lateralOffset,
    y: muzzle.y + dirX * lateralOffset,
    z: muzzle.z,
  }
}

function defaultBarrelsForWeapon(weaponId: string, weaponType: WeaponType): number {
  if (weaponId.includes('single') || isDepthCharge(weaponId)) return 1
  if (weaponId.includes('.twin')) return 2
  if (weaponType === 'torpedo' || weaponType === 'missile') return 4
  if (weaponType === 'aa') return 2
  return 1
}

function isWithinFiringArc(ship: ShipEntity, weapon: WeaponState, entry: WeaponMount, dx: number, dy: number): boolean {
  const relative = Math.atan2(dy, dx) - ship.angle
  const arc = mountedFiringArc(weapon.id, weapon.type, entry)
  return isDirectionWithinFiringArc(relative, arc)
}

type Obstruction = '射角外' | '射線遮断'

// Immediate traverse never overrides the designed sector or a blocked line of fire.
function mountAim(ship: ShipEntity, slot: number, index: number, entry: WeaponMount, target: Vec3, turret: Turret | undefined, firing = false) {
  const weapon = ship.weapons[slot]!
  const muzzleGeometry = entry.muzzle ?? weapon.muzzle
  const pivot = weaponPivot(ship, entry, slot, turret)
  const dx = target.x - pivot.x
  const dy = target.y - pivot.y
  const gun = weapon.type === 'gun' || weapon.type === 'secondary'
  const scale = muzzleGeometry ? combatModelScale(ship.templateId, ship.superweaponScale) * MODEL_UNITS_PER_METRE : 1
  const barrel = muzzleGeometry ? muzzleGeometry.extensionM * scale
    : weaponMuzzleExtension(weapon.type, weapon.id, SHIP_DIMS[ship.templateId] ?? weaponMountDimensions(ship.templateId)) * (ship.superweaponScale ?? 1)
  const range = Math.hypot(dx, dy)
  // A nearby click sets the wave beam's bearing only. Check the entire path
  // through our own mounts and structures before locking the ship or using ammo.
  const reachFactor = weapon.id === WAVE_CANNON_ID && range > 0
    ? weaponBallistics(weapon.id, weapon.type).maxRange / range : 1
  const end = reachFactor === 1 ? target : { x: pivot.x + dx * reachFactor, y: pivot.y + dy * reachFactor, z: 0 }
  let obstruction: Obstruction | undefined = pointsInboard(ship, slot, index, end) || !isWithinFiringArc(ship, weapon, entry, dx, dy) ? '射角外'
    : range <= barrel || (gun && blockedByGun(ship, slot, index, end)) ? '射線遮断' : undefined
  const extension = range > 0 ? barrel / range : 0
  const muzzle = { x: pivot.x + dx * extension, y: pivot.y + dy * extension, z: (muzzleGeometry?.heightM ?? 0) * scale }
  // Aim previews need the obstruction check, but never use muzzle geometry.
  const bores: GunBore[] | undefined = firing && turret?.barrel ? [] : undefined
  let pitch = 0
  if (!obstruction && turret?.barrel && (bores || ship.traverse?.structures?.length)) {
    const geometry = turret.barrel
    const units = combatModelScale(ship.templateId, ship.superweaponScale)
    pitch = gunPitch(ship, turret, target)
    const direction = { x: dx / range, y: dy / range, z: Math.tan(pitch) }
    const reach = geometry.length * units * Math.cos(pitch)
    for (const offset of geometry.offsets) {
      const root = {
        x: pivot.x + units * (geometry.forward * direction.x - offset * direction.y),
        y: pivot.y + units * (geometry.forward * direction.y + offset * direction.x),
        z: ship.pos.z + geometry.height * units,
      }
      if (blockedByStructure(ship, root, { x: root.x + dx * reachFactor, y: root.y + dy * reachFactor,
        z: root.z + range * reachFactor * direction.z })) {
        obstruction = '射線遮断'
        break
      }
      bores?.push({ direction, origin: {
        x: root.x + reach * direction.x, y: root.y + reach * direction.y, z: root.z + reach * direction.z,
      } })
    }
  }
  return { muzzle, dx, dy, range, distance: Math.max(0, range - barrel), obstruction, bores, pitch }
}

export function slotAim(ship: ShipEntity, slot: number, target: Vec3): { distance: number; obstruction?: Obstruction } {
  const weapon = ship.weapons[slot]!
  const entries = weapon.mounts?.length ? weapon.mounts : [weapon]
  let obstruction: Obstruction = '射角外'
  for (const [index, entry] of entries.entries()) {
    if (ship.damageControl?.guns[slot + ':' + index]) continue
    const turret = ship.traverse?.mounts.find(t => t.slot === slot && t.index === index)
    const aim = mountAim(ship, slot, index, entry, target, turret)
    if (!aim.obstruction) return aim
    if (aim.obstruction === '射線遮断') obstruction = aim.obstruction
  }
  return { distance: 0, obstruction }
}

function weaponPivot(
  ship: ShipEntity,
  weapon: WeaponMount,
  weaponIdx: number,
  turret?: Turret,
) {
  if (turret) return turretPivot(ship, turret)
  const dim = weaponMountDimensions(ship.templateId, ship.superweaponScale)
  const offset = weapon.mount
    ? weaponMountOffset(weapon.mount, dim)
    : weaponLocalOffset(ship.weapons[weaponIdx]!.id, weaponIdx, dim) ?? { lon: 0, lat: 0 }
  const cosA = Math.cos(ship.angle)
  const sinA = Math.sin(ship.angle)
  return {
    x: ship.pos.x + cosA * offset.lon + sinA * offset.lat,
    y: ship.pos.y + sinA * offset.lon - cosA * offset.lat,
  }
}

function weaponMountOffset(mount: { x: number; y: number }, dim: { l: number; w: number }): { lon: number; lat: number } {
  return {
    lon: -mount.y * dim.l * 0.42,
    lat: -mount.x * dim.w * 0.30,
  }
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
