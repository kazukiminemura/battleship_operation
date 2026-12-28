import type { AircraftEntity, BuildingEntity, CombatState, Command, Entity, ShipEntity, Vec3, ProjectileEntity } from './types'
import { canAttackSubmarine, isSubmarine } from './anti-submarine'
import { isDepthCharge } from './depth-charge'
import { isInterceptableProjectile } from './interception'
import { getWeaponConfig } from './weapon-strategies'
import { activeRadar, missileRange, observerRange } from './detection'
import { slotAim } from './weapons'
import { WAVE_CANNON_ID, WAVE_CHARGE_TICKS } from '../data/extended-weapons'

type Blocked = (slot: number, reason: 'range' | 'arc') => void

export function generateAutoFireCommands(state: CombatState, salvo = state.tick < (state.rush?.until ?? 0), manual: readonly Command[] = [], blocked?: Blocked): Command[] {
  const player = state.entities.get('ship.player')
  return player?.kind === 'ship' ? generateShipFireCommands(state, player, salvo, manual, blocked) : []
}

export function generateShipFireCommands(state: CombatState, player: ShipEntity, salvo = false, manual: readonly Command[] = [], blocked?: Blocked): Command[] {
  const cmds: Command[] = []
  if (player.destroyed || player.team !== 'player') return cmds

  const enabled = (w: ShipEntity['weapons'][number], slot: number) => {
    if (w.waveCharge || w.waveBeam || w.ammo <= 0 || !(w.autoFire || (salvo && w.type !== 'aa'))) return false
    if (player.damageControl?.jam && w.type !== 'aa') return false
    const mounts = w.mounts?.length ? w.mounts : [w]
    return mounts.some((_, index) => !player.damageControl?.guns[`${slot}:${index}`])
  }
  const ready = (w: ShipEntity['weapons'][number]) =>
    w.cooldownTick <= 0 && ((salvo && w.type !== 'aa') || !w.autoFireDelayTicks)
  if (!player.weapons.some((w, slot) => enabled(w, slot) && ready(w))) return cmds

  const { enemies, surfaceTargets, projectileTargets, airTargets, leader } = fireTargets(state)
  if (!surfaceTargets.length && !airTargets.length) return cmds

  // Rally on the same visible ship, even if another escort is closer to a different target.
  const focus = (state.escortOrders?.[player.id] ?? state.fleetOrder) === 'focus' && leader?.kind === 'ship'
    ? enemies.reduce<ShipEntity | undefined>((best, ship) => {
      const distance = (s: ShipEntity) => Math.hypot(s.pos.x - leader.pos.x, s.pos.y - leader.pos.y)
      return !best || distance(ship) < distance(best) ? ship : best
    }, undefined)
    : undefined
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
    const charge = isDepthCharge(weapon.id)
    const wave = weapon.id === WAVE_CANNON_ID
    if (wave && !ready(weapon)) continue
    const candidates = countermeasure ? projectileTargets
      : weapon.type === 'torpedo' && !charge ? enemies
      : weapon.type === 'aa' && airTargets.length ? airTargets
      : surfaceTargets
    if (candidates.length === 0) continue

    const options: typeof plans[number]['options'] = []
    const { maxRange, speed } = getWeaponConfig(weapon.id, weapon.type)
    let inRange = false
    for (const target of candidates) {
      // Reserve this battery for incoming rounds only if it can engage one.
      if (target.kind === 'aircraft' && options[0]?.target.kind === 'projectile') break
      if (target.kind === 'building' && charge) continue
      const dx = target.pos.x - player.pos.x
      const dy = target.pos.y - player.pos.y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (!charge && d > maxRange) continue
      const aim = target.kind === 'aircraft' || ((weapon.type !== 'aa' || canAttackSubmarine(weapon.id)) && target.kind === 'ship')
        ? predictLeadPosition(player.pos, target, speed, wave ? WAVE_CHARGE_TICKS : 0)
        : { ...target.pos }
      const solution = slotAim(player, weaponSlot, aim)
      if ((charge || weapon.type === 'gun' || weapon.type === 'secondary') && solution.distance > maxRange) continue
      inRange = true
      if (solution.obstruction) continue
      options.push({ target, distance: d, aim })
    }
    if (options.length) plans.push({ slot: weaponSlot, options })
    else if (ready(weapon) && weapon.type !== 'aa') blocked?.(weaponSlot, inRange ? 'arc' : 'range')
  }

  // Give constrained weapons first choice. Break ties by distance, then entity order.
  plans.sort((a, b) => a.options.length - b.options.length)
  for (const { slot: weaponSlot, options } of plans) {
    const weapon = player.weapons[weaponSlot]!
    const { target: selected, aim: aimPos } = options.reduce((best, option) => {
      if (isDepthCharge(weapon.id) && submarine(option.target) !== submarine(best.target)) {
        return submarine(option.target) ? option : best
      }
      if (boss(option.target) !== boss(best.target)) return boss(option.target) ? option : best
      if (focus) {
        if (option.target.pos === focus.pos) return option
        if (best.target.pos === focus.pos) return best
      }
      const diff = (assigned.get(option.target) ?? 0) - (assigned.get(best.target) ?? 0)
      return diff < 0 || (diff === 0 && option.distance < best.distance) ? option : best
    })
    assigned.set(selected, (assigned.get(selected) ?? 0) + 1)
    if (!ready(weapon)) continue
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

type Target = ShipEntity | BuildingEntity | ProjectileEntity | AircraftEntity

const boss = (target: Target) => target.kind === 'ship' && target.templateId === 'hull.enemy.boss.dreadnought'
const submarine = (target: Target) => target.kind === 'ship' && isSubmarine(target)

function fireTargets(state: CombatState) {
  const leader = state.entities.get('ship.player')
  const radar = leader?.kind === 'ship' && activeRadar(leader) ? leader : undefined
  const enemies: ShipEntity[] = []
  const buildings: BuildingEntity[] = []
  const projectileTargets: ProjectileEntity[] = []
  const aircraftTargets: AircraftEntity[] = []
  for (const entity of state.entities.values()) {
    if (entity.kind === 'projectile') {
      if (radar && isIncomingThreat(entity, radar, state.entities, state.weather)) projectileTargets.push(entity)
      continue
    }
    if (entity.kind === 'objective' || entity.destroyed || !state.detectedByPlayer.has(entity.id) || !state.radarLocks.has(entity.id)) continue
    if (entity.kind === 'aircraft') aircraftTargets.push(entity)
    else if (entity.team === 'enemy') {
      if (entity.kind === 'ship') enemies.push(entity)
      else buildings.push(entity)
    }
  }
  // Keep projectiles first for interception and ships first for surface tie-breaking.
  const airTargets = projectileTargets.length ? [...projectileTargets, ...aircraftTargets] : aircraftTargets
  return { enemies, surfaceTargets: [...enemies, ...buildings], projectileTargets, airTargets, leader }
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
  const detectionRange = projectile.weaponType === 'missile' ? missileRange(player, weather) : observerRange(player, weather)
  return dx * dx + dy * dy <= detectionRange * detectionRange
}

export function predictLeadPosition(
  shooterPos: Vec3,
  target: { pos: Vec3; vel: Vec3 },
  projectileSpeed: number,
  delayTicks = 0,
): Vec3 {
  let predicted = { ...target.pos }
  for (let i = 0; i < 4; i++) {
    const dx = predicted.x - shooterPos.x
    const dy = predicted.y - shooterPos.y
    const dist = Math.sqrt(dx * dx + dy * dy)
    const tof = delayTicks + dist / projectileSpeed
    predicted = {
      x: target.pos.x + target.vel.x * tof,
      y: target.pos.y + target.vel.y * tof,
      z: target.pos.z,
    }
  }
  return predicted
}
