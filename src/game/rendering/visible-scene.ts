import { shipInViewport } from './ship-projection'
import { shipContactDimensions } from '../simulation/ship-contact'
import type { AircraftEntity, BuildingEntity, CombatEvent, CombatState, Entity, ShipEntity, ProjectileEntity, Vec3 } from '../simulation/types'
import { fleetObservers } from '../simulation/detection'
import { isSubmerged } from '../simulation/anti-submarine'
import { isDepthCharge } from '../simulation/depth-charge'
import { mineKind } from '../simulation/mines'
import { muzzleTicks } from './muzzle-art'
import { sinkingTicks } from './sinking'
import { type BattleLayer, surfaceScale } from './battle-layer'

function travelsOnSea(id?: string) {
  return !isDepthCharge(id) && !mineKind(id) && !id?.includes('yukimura.')
}

export function visibleScene(view: BattleLayer, effectLog: readonly CombatEvent[], state: CombatState) {
  const { width, height } = view.ctx.canvas
  const player = state.entities.get('ship.player') as ShipEntity | undefined
  const inFront = (ship: ShipEntity) => !view.chase ||
    view.chase.forwardDistance(ship.pos.x, ship.pos.y) > -shipContactDimensions(ship).length * .55
  const inView = (ship: ShipEntity) => inFront(ship) && shipInViewport(ship, view.project(ship.pos.x, ship.pos.y),
    surfaceScale(view, ship.pos), width, height)
  const observers = fleetObservers(state)
  const canSeePosition = (pos: Vec3 | undefined): boolean => (
    !pos || !player || player.destroyed || observers.some(o => distanceSq(pos, o.pos) <= o.range ** 2)
  )
  const canSeeEvent = (ev: CombatEvent): boolean => {
    if (ev.position) return canSeePosition(ev.position)
    const source = ev.sourceId ? state.entities.get(ev.sourceId) : undefined
    const target = ev.targetId ? state.entities.get(ev.targetId) : undefined
    return canSeeEntity(source, state, canSeePosition) || canSeeEntity(target, state, canSeePosition)
  }

  const visibleEffects = effectLog.filter(canSeeEvent)
  const tubeLaunches: CombatEvent[] = []
  const muzzleBursts: CombatEvent[] = []
  const sinking = new Map<ShipEntity, number>()
  for (const ev of visibleEffects) {
    if (ev.type === 'weapon.fired') {
      if (ev.weaponId?.includes('torpedo') && travelsOnSea(ev.weaponId)) {
        if (state.tick - ev.tick < muzzleTicks) tubeLaunches.push(ev)
      } else muzzleBursts.push(ev)
      continue
    }
    if (ev.type !== 'entity.destroyed' || !ev.targetId || !ev.position) continue
    const age = state.tick - ev.tick
    if (age < 0 || age >= sinkingTicks) continue
    const ship = state.entities.get(ev.targetId)
    if (ship?.kind !== 'ship' || !ship.destroyed || isSubmerged(ship, {
      tick: ev.tick, engagementTick: state.engagementTick, entryPath: state.entryPath,
    })) continue
    if (inView(ship)) {
      sinking.set(ship, age / sinkingTicks)
    }
  }

  const ships: ShipEntity[] = []
  const torpedoes: ProjectileEntity[] = []
  const projectiles: ProjectileEntity[] = []
  const buildings: BuildingEntity[] = []
  const aircraft: AircraftEntity[] = []
  let roughSea = state.weather === 'rain'
  for (const e of state.entities.values()) {
    if (e.kind === 'ship' && !e.destroyed) {
      // The boss stirs up the sea even before detection, without changing the sortie's weather.
      if (e.templateId === 'hull.enemy.boss.dreadnought') roughSea = true
      if (e.team === 'player' ? inFront(e) : state.detectedByPlayer.has(e.id) && inView(e)) {
        ships.push(e)
      }
    } else if (e.kind === 'projectile' && !e.destroyed && canSeePosition(e.pos)) {
      if (e.weaponType === 'torpedo' && travelsOnSea(e.weaponId)) {
        if (view.chase && view.chase.forwardDistance(e.pos.x, e.pos.y) <= 0) continue
        const [x, y] = view.project(e.pos.x, e.pos.y)
        const margin = view.chase ? 80 : 60 + view.iso.scale * 900
        if (x >= -margin && x <= width + margin && y >= -margin && y <= height + margin) torpedoes.push(e)
      } else projectiles.push(e)
    } else if (e.kind === 'building' && canSeeEntity(e, state, canSeePosition)) {
      buildings.push(e)
    } else if (e.kind === 'aircraft' && state.detectedByPlayer.has(e.id)) {
      aircraft.push(e)
    }
  }
  ships.sort((a, b) => a.pos.y - b.pos.y)
  buildings.sort((a, b) => (a.pos.x + a.pos.y) - (b.pos.x + b.pos.y))
  return { player, roughSea, ships, sinking, projectiles, torpedoes, buildings, aircraft, visibleEffects, tubeLaunches, muzzleBursts }
}

function distanceSq(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return dx * dx + dy * dy
}

function canSeeEntity(
  entity: Entity | undefined,
  state: CombatState,
  canSeePosition: (pos: Vec3 | undefined) => boolean,
): boolean {
  if (!entity) return false
  if (entity.kind === 'objective') return true
  if (entity.kind === 'ship') return entity.team === 'player' || state.detectedByPlayer.has(entity.id)
  if (entity.kind === 'building') return state.detectedByPlayer.has(entity.id) || canSeePosition(entity.pos)
  if (entity.kind === 'projectile') return canSeePosition(entity.pos)
  return false
}
