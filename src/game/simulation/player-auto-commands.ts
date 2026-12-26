import type { BuildingEntity, CombatState, Command, Entity, ShipEntity, Vec3, ProjectileEntity } from './types'
import { canAttackSubmarine, isSubmarine, isSubmerged } from './anti-submarine'
import { isDepthCharge, isSeabedBase } from './depth-charge'
import { isInterceptableProjectile } from './interception'
import { getWeaponConfig } from './weapon-strategies'
import { observerRange } from './detection'
import { slotAim } from './weapons'

type Blocked = (slot: number, reason: 'range' | 'arc') => void

export function generateAutoFireCommands(state: CombatState, salvo = state.tick < (state.rush?.until ?? 0), manual: readonly Command[] = [], blocked?: Blocked): Command[] {
  const player = state.entities.get('ship.player')
  return player?.kind === 'ship' ? generateShipFireCommands(state, player, salvo, manual, blocked) : []
}

export function generateShipFireCommands(state: CombatState, player: ShipEntity, salvo = false, manual: readonly Command[] = [], blocked?: Blocked): Command[] {
  const cmds: Command[] = []
  // Spot contacts during approach without starting automatic fire before engagement.
  if (state.entryPath?.length || player.destroyed || player.team !== 'player') return cmds

  const enabled = (w: ShipEntity['weapons'][number], slot: number) => {
    if (w.ammo <= 0 || !(w.autoFire || (salvo && w.type !== 'aa'))) return false
    if (player.damageControl?.jam && w.type !== 'aa') return false
    const mounts = w.mounts?.length ? w.mounts : [w]
    return mounts.some((_, index) => !player.damageControl?.guns[`${slot}:${index}`])
  }
  if (!player.weapons.some((w, slot) => enabled(w, slot) && w.cooldownTick <= 0)) return cmds

  const enemies = [...state.entities.values()].filter(
    e => e.kind === 'ship' && !(e as ShipEntity).destroyed && (e as ShipEntity).team === 'enemy' &&
         state.detectedByPlayer.has(e.id)
  ) as ShipEntity[]

  // Rally on the same visible ship, even if another escort is closer to a different target.
  const leader = state.entities.get('ship.player')
  const focus = (state.escortOrders?.[player.id] ?? state.fleetOrder) === 'focus' && leader?.kind === 'ship'
    ? enemies.reduce<ShipEntity | undefined>((best, ship) => {
      const distance = (s: ShipEntity) => Math.hypot(s.pos.x - leader.pos.x, s.pos.y - leader.pos.y)
      return !best || distance(ship) < distance(best) ? ship : best
    }, undefined)
    : undefined
  const buildings = [...state.entities.values()].filter(
    e => e.kind === 'building' && !(e as BuildingEntity).destroyed && (e as BuildingEntity).team === 'enemy' &&
         state.detectedByPlayer.has(e.id)
  ) as BuildingEntity[]

  const surfaceTargets = [
    ...enemies.map(e => ({ pos: e.pos, vel: e.vel, kind: 'ship' as const,
      submerged: isSubmerged(e, state), submarine: isSubmarine(e) })),
    ...buildings.map(b => ({ pos: b.pos, vel: { x: 0, y: 0, z: 0 }, kind: 'building' as const,
      seabed: isSeabedBase(b.templateId) })),
  ]

  const projectileTargets: { pos: Vec3; vel: Vec3; kind: 'projectile' }[] = [...state.entities.values()]
    .filter(e => e.kind === 'projectile')
    .map(e => e as ProjectileEntity)
    .filter(p => isIncomingThreat(p, player, state.entities, state.weather))
    .map(p => ({ pos: p.pos, vel: p.vel, kind: 'projectile' as const }))

  const aircraftTargets = [...state.entities.values()]
    .filter(e => e.kind === 'aircraft' && !e.destroyed && state.detectedByPlayer.has(e.id))
    .map(e => { const plane = e as import('./types').AircraftEntity; return { pos: plane.pos, vel: plane.vel, kind: 'aircraft' as const } })

  if (surfaceTargets.length === 0 && projectileTargets.length === 0 && aircraftTargets.length === 0) return cmds

  type Target = (typeof surfaceTargets | typeof projectileTargets | typeof aircraftTargets)[number]
  const diving = (target: Target) => target.kind === 'ship' && target.submerged === true
  const underwater = (target: Target) => (target.kind === 'ship' && target.submarine) ||
    (target.kind === 'building' && target.seabed)
  const assigned = new Map<Target, number>()
  const manualSlots = new Set<number>()
  for (const cmd of manual) {
    if (cmd.actorId !== player.id || cmd.type !== 'fire.slot' || cmd.value === undefined || !cmd.target) continue
    manualSlots.add(cmd.value)
    const weapon = player.weapons[cmd.value]
    if (!weapon) continue
    const radius = getWeaponConfig(weapon.id, weapon.type).hitRadius
    const aim = cmd.target
    const selected = surfaceTargets.find(t => Math.hypot(t.pos.x - aim.x, t.pos.y - aim.y) <= radius)
    if (selected) assigned.set(selected, (assigned.get(selected) ?? 0) + 1)
  }

  const plans: { slot: number, options: { target: Target, distance: number, aim: Vec3 }[] }[] = []
  for (const [weaponSlot, weapon] of player.weapons.entries()) {
    // Keep a slot's place in the distribution while it reloads.
    if (manualSlots.has(weaponSlot) || !enabled(weapon, weaponSlot)) continue

    const countermeasure = weapon.id.startsWith('weapon.aa.chaff') || weapon.id === 'weapon.aa.decoy'
    if (countermeasure && !projectileTargets.length) continue
    const charge = isDepthCharge(weapon.id)
    const candidates = weapon.type === 'torpedo' && !charge
      ? surfaceTargets.filter(t => t.kind === 'ship')
      : weapon.type === 'aa' && projectileTargets.length > 0
        ? projectileTargets
        : weapon.type === 'aa' && aircraftTargets.length > 0
          ? aircraftTargets
          : surfaceTargets
    if (candidates.length === 0) continue

    const options: typeof plans[number]['options'] = []
    const { maxRange, speed } = getWeaponConfig(weapon.id, weapon.type)
    let inRange = false
    for (const target of candidates) {
      if (target.kind === 'building' && target.seabed !== charge) continue
      if (diving(target) && !canAttackSubmarine(weapon.id)) continue
      const dx = target.pos.x - player.pos.x
      const dy = target.pos.y - player.pos.y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (!charge && d > maxRange) continue
      const aim = target.kind === 'aircraft' || ((weapon.type !== 'aa' || canAttackSubmarine(weapon.id)) && target.kind === 'ship')
        ? predictLeadPosition(player.pos, target, speed) : { ...target.pos }
      const solution = slotAim(player, weaponSlot, aim)
      if ((charge || weapon.type === 'gun' || weapon.type === 'secondary') && solution.distance > maxRange) continue
      inRange = true
      if (solution.obstruction) continue
      options.push({ target, distance: d, aim })
    }
    if (options.length) plans.push({ slot: weaponSlot, options })
    else if (weapon.cooldownTick <= 0 && weapon.type !== 'aa') blocked?.(weaponSlot, inRange ? 'arc' : 'range')
  }

  // Give constrained weapons first choice. Break ties by distance, then entity order.
  plans.sort((a, b) => a.options.length - b.options.length)
  for (const { slot: weaponSlot, options } of plans) {
    const weapon = player.weapons[weaponSlot]!
    const { target: selected, aim: aimPos } = options.reduce((best, option) => {
      // Reserve suitable weapons for submerged contacts when the sonar sees one.
      if (diving(option.target) !== diving(best.target)) return diving(option.target) ? option : best
      if (isDepthCharge(weapon.id) && underwater(option.target) !== underwater(best.target)) {
        return underwater(option.target) ? option : best
      }
      if (focus) {
        if (option.target.pos === focus.pos) return option
        if (best.target.pos === focus.pos) return best
      }
      const diff = (assigned.get(option.target) ?? 0) - (assigned.get(best.target) ?? 0)
      return diff < 0 || (diff === 0 && option.distance < best.distance) ? option : best
    })
    assigned.set(selected, (assigned.get(selected) ?? 0) + 1)
    if (weapon.cooldownTick > 0) continue
    cmds.push({
      tick: state.tick,
      actorId: player.id,
      type: 'fire.slot',
      value: weaponSlot,
      target: aimPos,
    })
  }

  return cmds.sort((a, b) => a.value! - b.value!)
}

function isIncomingThreat(
  projectile: ProjectileEntity,
  player: ShipEntity,
  entities: Map<string, Entity>,
  weather: CombatState['weather'],
): boolean {
  if (!isInterceptableProjectile(projectile)) return false
  const owner = entities.get(projectile.ownerId)
  const ownerTeam = owner?.kind === 'ship' || owner?.kind === 'building' ? owner.team : undefined
  if (ownerTeam !== 'enemy') return false
  const dx = projectile.pos.x - player.pos.x
  const dy = projectile.pos.y - player.pos.y
  const detectionRange = observerRange(player, weather)
  return dx * dx + dy * dy <= detectionRange * detectionRange
}

export function predictLeadPosition(
  shooterPos: Vec3,
  target: { pos: Vec3; vel: Vec3 },
  projectileSpeed: number,
): Vec3 {
  let predicted = { ...target.pos }
  for (let i = 0; i < 3; i++) {
    const dx = predicted.x - shooterPos.x
    const dy = predicted.y - shooterPos.y
    const dist = Math.sqrt(dx * dx + dy * dy)
    const tof = dist / projectileSpeed
    predicted = {
      x: target.pos.x + target.vel.x * tof,
      y: target.pos.y + target.vel.y * tof,
      z: target.pos.z,
    }
  }
  return predicted
}
