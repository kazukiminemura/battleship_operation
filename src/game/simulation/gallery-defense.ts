import { galleryGuns } from '../data/yamato-aa'
import { recordShots } from './weapon-metrics'
import { combatModelScale } from '../data/ship-dimensions'
import { predictLeadPosition } from './player-auto-commands'
import type { SeededRandom } from './random'
import { TICKS_PER_SECOND } from './ticker'
import { commandDelayTicks } from './command-delay'
import { blockedByStructure } from './gun-line-of-fire'
import type { AircraftEntity, CombatState, Vec3 } from './types'

export interface GalleryMount {
  type: keyof typeof galleryGuns
  x: number; z: number; height: number
  bearing: number; forward: number; length: number; spacing: number
  rest: number; yaw: number; pitch: number
  ready: number; spent: number
}

const degree = Math.PI / 180
function approach(current: number, goal: number, limit: number) {
  return current + Math.max(-limit, Math.min(limit, goal - current))
}

// Each gun stays in its outboard sector. Never wrap through the superstructure
// when an aircraft crosses the bow or stern.
export function stepGalleryDefense(state: CombatState, rng: SeededRandom, owned?: CombatState['entities']): CombatState {
  const ship = state.entities.get('ship.player')
  if (ship?.kind !== 'ship' || ship.destroyed || !ship.gallery?.length || state.missionResult !== 'none') return state
  const planes: AircraftEntity[] = []
  for (const id of state.radarLocks.keys()) {
    if (!state.detectedByPlayer.has(id)) continue
    const target = state.entities.get(id)
    if (target?.kind === 'aircraft' && !target.destroyed && target.team !== ship.team &&
        target.phase !== 'crashing' && target.phase !== 'crashed' && target.pos.z > 0) planes.push(target)
  }
  if (!planes.length && ship.gallery.every(g => g.yaw === 0 && g.pitch === g.rest)) return state
  const scale = combatModelScale(ship.templateId, ship.superweaponScale)
  const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
  const entities = owned ?? new Map(state.entities)
  const eventLog = [...state.eventLog]
  let shots = 0
  const delay = commandDelayTicks(ship.systems?.command ?? 0)
  const gallery = ship.gallery.map((g, index) => {
    const gun = galleryGuns[g.type]
    const pivot = {
      x: ship.pos.x + scale * (c * g.x - s * g.z),
      y: ship.pos.y + scale * (s * g.x + c * g.z),
      z: ship.pos.z + scale * g.height,
    }
    const home = ship.angle + g.bearing
    let best = Infinity
    let target: Vec3 | undefined
    let azimuth = 0, elevation = g.rest
    for (const plane of planes) {
      if (g.spent >= gun.reserve) break
      const distance = Math.hypot(plane.pos.x - pivot.x, plane.pos.y - pivot.y, plane.pos.z - pivot.z)
      if (distance >= best || distance > gun.range) continue
      const aim = predictLeadPosition(pivot, plane, gun.speed)
      const dx = aim.x - pivot.x, dy = aim.y - pivot.y
      // A rotated bridge can leave the opposite broadside inside the mount's own arc.
      if (g.z * (dy * c - dx * s) < 0) continue
      const delta = Math.atan2(dy, dx) - home
      const yaw = Math.atan2(Math.sin(delta), Math.cos(delta))
      const pitch = Math.atan2(aim.z - pivot.z, Math.hypot(dx, dy) - g.forward * scale)
      if (Math.abs(yaw) > gun.arc * degree || pitch < 0 || pitch > 80 * degree) continue
      if (blockedByStructure(ship, pivot, aim)) continue
      best = distance
      target = aim
      azimuth = yaw
      elevation = pitch
    }
    const slew = gun.slew * degree / TICKS_PER_SECOND
    const yaw = approach(g.yaw, azimuth, slew)
    const pitch = approach(g.pitch, elevation, slew)
    const trained = { ...g, yaw, pitch }
    const fireTick = g.ready + (g.spent > 0 ? delay : 0)
    if (!target || state.tick < fireTick || Math.abs(yaw - azimuth) > .001 || Math.abs(pitch - elevation) > .001) return trained

    const direction = home + yaw
    const reach = (g.forward + g.length * Math.cos(pitch)) * scale
    const muzzle = {
      x: pivot.x + reach * Math.cos(direction), y: pivot.y + reach * Math.sin(direction),
      z: pivot.z + g.length * scale * Math.sin(pitch),
    }
    const distance = Math.hypot(target.x - muzzle.x, target.y - muzzle.y, target.z - muzzle.z)
    if (distance > gun.range || distance < 1) return trained
    const lifetime = Math.ceil(distance / gun.speed)
    const muzzlePositions: Vec3[] = []
    for (let i = 0; i < gun.barrels; i++) {
      const lateral = (i - (gun.barrels - 1) / 2) * scale * g.spacing
      const launchPos = { x: muzzle.x - lateral * Math.sin(direction), y: muzzle.y + lateral * Math.cos(direction), z: muzzle.z }
      const spread = rng.nextFloat(-gun.spread, gun.spread)
      const speed = Math.hypot(target.x - muzzle.x, target.y - muzzle.y) / lifetime
      const id = ['gallery', ship.id, state.tick, index, i].join('.')
      entities.set(id, {
        kind: 'projectile', id, ownerId: ship.id, weaponType: 'aa', weaponId: gun.id, aircraftOnly: true,
        launchPos, pos: launchPos, targetPos: target, initialLifetime: lifetime, lifetime,
        vel: { x: speed * Math.cos(direction + spread), y: speed * Math.sin(direction + spread), z: (target.z - muzzle.z) / lifetime },
        damage: gun.damage, maxHeight: 0, destroyed: false,
      })
      muzzlePositions.push(launchPos)
    }
    shots += gun.barrels
    eventLog.push({ type: 'weapon.fired', tick: state.tick, sourceId: ship.id, weaponId: gun.id,
      position: muzzle, targetPosition: target, salvoCount: gun.barrels, muzzlePositions })
    return { ...trained, ready: state.tick + Math.round(gun.reload * TICKS_PER_SECOND), spent: g.spent + gun.barrels }
  })
  entities.set(ship.id, { ...ship, gallery })
  return { ...state, entities, eventLog, metrics: recordShots(state.metrics, 'aa', shots) }
}
