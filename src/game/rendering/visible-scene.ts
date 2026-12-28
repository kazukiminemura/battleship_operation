import { shipInViewport } from './ship-projection'
import { shipContactDimensions } from '../simulation/ship-contact'
import type { AircraftEntity, BuildingEntity, CombatEvent, CombatState, Entity, ShipEntity, ProjectileEntity, Vec3 } from '../simulation/types'
import { fleetObservers } from '../simulation/detection'
import { isSubmerged } from '../simulation/anti-submarine'
import { sinkingTicks } from './sinking'
import { type BattleLayer, surfaceScale } from './battle-layer'

export type WeatherMode = 'clear' | 'storm'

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
  const sinking = new Map<ShipEntity, number>()
  for (const ev of visibleEffects) {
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
  const projectiles: ProjectileEntity[] = []
  const buildings: BuildingEntity[] = []
  const aircraft: AircraftEntity[] = []
  let weather: WeatherMode = 'clear'
  for (const e of state.entities.values()) {
    if (e.kind === 'ship' && !e.destroyed) {
      // Boss weather applies outside the camera and before detection.
      if (e.templateId === 'hull.enemy.boss.dreadnought') weather = 'storm'
      if (e.team === 'player' ? inFront(e) : state.detectedByPlayer.has(e.id) && inView(e)) {
        ships.push(e)
      }
    } else if (e.kind === 'projectile' && !e.destroyed && canSeePosition(e.pos)) {
      projectiles.push(e)
    } else if (e.kind === 'building' && canSeeEntity(e, state, canSeePosition)) {
      buildings.push(e)
    } else if (e.kind === 'aircraft' && state.detectedByPlayer.has(e.id)) {
      aircraft.push(e)
    }
  }
  ships.sort((a, b) => a.pos.y - b.pos.y)
  buildings.sort((a, b) => (a.pos.x + a.pos.y) - (b.pos.x + b.pos.y))
  return { player, weather, ships, sinking, projectiles, buildings, aircraft, visibleEffects }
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
