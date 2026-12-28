import { shipContactDimensions } from '../simulation/ship-contact'
import { bossWreckTicks, isBossHull, magazineTick } from './boss-sinking'
import { isOnLand } from '../simulation/movement'
import type { CombatEvent, CombatState, MapObstacle, Vec3 } from '../simulation/types'
import { type BillowBatch, puff } from './billow-batch'
import type { ChaseCamera } from './chase-camera'
import { maxSmokeTicks } from './chase-gunfire'
import { caliberMm, isLightGun } from './munition-art'
import { launchKind } from './muzzle-art'
import { shower, SprayBatch } from './spray-batch'
import { railColumnLimit, splashProfile } from './splash-profile'
import { beamPower, type WaveRay } from './wave-cannon-art'
import { impactFamily } from './attack-style'
import { WAVE_CANNON_ID } from '../data/extended-weapons'

function muzzleCloud(batch: BillowBatch, pos: Vec3, d: Vec3, size: number, age: number, t: number, seed: number) {
  const growth = Math.sqrt(t)
  const jet = 1 - (1 - t) ** 6
  const fade = Math.min(1, age / 4) * (1 - t) ** 1.27
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + seed
    const forward = size * (.07 + (.14 + i * .066) * jet)
    const spread = size * jet * (.068 + .19 * Math.sin(3 * a) ** 2)
    const cross = Math.cos(a) * spread
    const x = pos.x + forward * d.x - cross * d.y + size * t * .43
    const y = pos.y + forward * d.y + cross * d.x + size * t * .16
    const z = pos.z + forward * d.z + spread * .72 * Math.sin(a) + size * t * (.29 + i * .04)
    const r = size * (.043 + (.19 + .14 * Math.cos(a * 5) ** 2) * growth)
    batch.add(i % 5 ? puff.powder : puff.soot, x, -y, z, r, (a * .37) % 1, fade * .65)
  }
}

function sprayCloud(batch: BillowBatch, pos: Vec3, radius: number, t: number, seed: number, kind: 'fan' | 'column' | 'rail') {
  // Heavy water falls back first. Suspended mist shears off downwind and
  // stays above the returning wave for the last quarter of its lifetime.
  const growth = Math.sqrt(t)
  const lift = Math.sin(Math.min(1, t / .77) * Math.PI)
  const fade = Math.min(1, 9 * t) * (1 - t)
  for (let i = 0; i < 12; i++) {
    const angle = seed + 2.4 * i
    const top = i < 5
    const reach = radius * (top ? .36 : kind === 'fan' ? 1.8 : 1.32) * growth
    const h = top ? (kind === 'fan' ? .85 : kind === 'rail' ? 3.22 : 1.65) * lift + t * .7 : .12 + .31 * lift
    const x = pos.x + reach * Math.cos(angle) + radius * t * (top ? .83 : .27)
    const y = pos.y + reach * Math.sin(angle)
    const z = radius * h * (.73 + .21 * Math.cos(angle * 4))
    batch.add(puff.steam, x, -y, z, radius * (.22 + .62 * t), angle % 1, fade * .59, top ? 1.36 : .69)
  }
}

function beamSteam(batch: BillowBatch, chase: ChaseCamera, ray: WaveRay, obstacles: readonly MapObstacle[]) {
  const { start, end, age } = ray
  const dx = end.x - start.x, dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  if (length <= 0) return
  const strength = beamPower(age)
  const step = Math.min(length / 43, 133)
  for (let i = 0; i < 42; i++) {
    const f = (i + 1) * step / length
    const rise = (age * .043 + i * .41) % 1
    const across = (i % 2 ? 1 : -1) * (39 + rise * 42)
    const x = start.x + dx * f - across * dy / length
    const y = start.y + dy * f + across * dx / length
    // A beam keeps travelling through land. Only water boils.
    if (chase.forwardDistance(x, y) <= 0 || isOnLand(x, y, obstacles)) continue
    batch.add(puff.steam, x, -y, 8 + 78 * rise, 31 + 54 * rise, i * .37,
      strength * (1 - rise) * .65, 1.32)
  }
}

// Connect the rising magazine burst to the torn hull. The flame retreats
// below the waterline first. A column of oil smoke outlives the sinking.
function wreckCloud(batch: BillowBatch, events: readonly CombatEvent[], state: CombatState, chase: ChaseCamera, height: number) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!
    if (e.type !== 'entity.destroyed' || !e.position || !e.targetId) continue
    const age = state.tick - e.tick
    if (age < magazineTick || age >= bossWreckTicks) continue
    const ship = state.entities.get(e.targetId)
    if (ship?.kind !== 'ship' || !isBossHull(ship)) continue
    const { x, y } = e.position
    const scale = chase.scaleAt(x, y)
    const span = Math.min(shipContactDimensions(ship).length, height * .84 / scale)
    if (span * scale < 75 || chase.forwardDistance(x, y) <= 0) continue
    const growth = Math.min(1, (age - magazineTick) / 18)
    const fade = Math.min(1, (bossWreckTicks - age) / 34)
    const along = Math.cos(ship.angle), across = Math.sin(ship.angle)
    for (let j = 37; j >= 0; j--) {
      const t = (j / 38 + age * .012) % 1
      const phi = t * 5.2 + j * 2.4
      const spread = .038 + t * .093
      const offset = .11 * Math.sin(j * 4.13) * (1 - t)
      const drift = .0012 * (age - magazineTick) * t
      const dx = offset * along + spread * Math.cos(phi) + drift
      const dy = offset * across + spread * Math.sin(phi) + .24 * drift
      const lift = .028 + .024 * Math.sin(j) + t * (.15 + .43 * growth)
      const fire = t < .27 && age < 54 && j % 3 === 0
      const alpha = fire ? Math.min(1, (54 - age) / 19) : .84 - .58 * t
      batch.add(fire ? puff.fire : puff.soot, x + span * dx, -y - span * dy, span * lift,
        span * (.059 + .118 * t) * (.72 + .28 * growth), j * .47, alpha * fade * growth, fire ? 1.54 : 1.12)
    }
  }
}

export class BattleParticles {
  readonly spray = new SprayBatch()
  readonly volumetric = new Set<CombatEvent>()

  update(batch: BillowBatch, events: readonly CombatEvent[], state: CombatState,
    width: number, height: number, chase?: ChaseCamera, ray?: WaveRay) {
    this.volumetric.clear()
    this.spray.begin(state.weather === 'night')
    if (chase) {
      wreckCloud(batch, events, state, chase, height)
      if (ray) beamSteam(batch, chase, ray, state.mapObstacles)
      this.emit(batch, events, state, width, height, chase, true)
      this.emit(batch, events, state, width, height, chase, false)
    }
    this.spray.commit()
  }

  private emit(batch: BillowBatch, events: readonly CombatEvent[], state: CombatState,
    width: number, height: number, chase: ChaseCamera, railPass: boolean) {
    // Prioritize rail columns, then newest visible discharges. Distant shots use the atlas.
    const limit = railPass ? railColumnLimit : 28
    for (let n = 0; n < events.length && this.volumetric.size < limit && batch.remaining >= 55; n++) {
      // Use the same order as the canvas plume to keep older rail columns intact.
      const i = railPass ? n : events.length - n - 1
      const event = events[i]!, age = state.tick - event.tick
      if (age >= maxSmokeTicks) {
        if (railPass) continue
        break
      }
      if (event.weaponId === WAVE_CANNON_ID) continue // Beam steam and the surface trough are drawn separately.
      const rail = event.type === 'weapon.missed' && impactFamily(event.weaponId) === 'rail'
      if (rail !== railPass) continue
      const pos = event.position
      if (age < 0 || !pos || (event.type !== 'weapon.fired' && event.type !== 'weapon.hit' &&
          event.type !== 'weapon.missed') || chase.forwardDistance(pos.x, pos.y) <= 0) continue
      const scale = chase.scaleAt(pos.x, pos.y, pos.z)
      if (scale < .079) continue
      const [x, y] = chase.project(pos.x, pos.y, pos.z)
      if (x < -210 || y < -210 || x > width + 210 || y > height + 330) continue
      const seed = (Math.floor(pos.x + 11 * pos.y) + event.tick) % 67
      const id = event.weaponId ?? ''
      if (event.type === 'weapon.fired') {
        if (!event.bores?.length || launchKind(id) !== 'gun') continue
        const mm = caliberMm(id) || (id.includes('secondary') ? 100 : 203)
        const power = Math.min(1, mm / 460)
        const t = age / (24 + (maxSmokeTicks - 24) * power)
        const size = Math.min(205 / scale, 50 + power * 132)
        if (t >= 1 || size * scale < 29) continue
        let emitted = false
        for (let index = 0; index < event.bores.length; index++) {
          const bore = event.bores[index]
          if (!bore) continue
          emitted = true
          const { origin, direction } = bore
          muzzleCloud(batch, origin, direction, size, age, t, seed + index)
          this.spray.add(shower.muzzle, origin, size, (age + .45) / 8, seed + index, scale, direction)
        }
        if (!emitted) continue
      } else if (event.type === 'weapon.missed') {
        if (pos.z > 0) continue
        const spec = splashProfile(event, state.tick, true)
        if (!spec || spec.progress <= 0 || spec.kind === 'spray' || spec.kind === 'wave' || spec.radius * scale < 13 ||
            isOnLand(pos.x, pos.y, state.mapObstacles)) continue
        const radius = Math.min(spec.radius, height * .15 / scale)
        sprayCloud(batch, pos, radius, spec.progress, seed, spec.kind)
        this.spray.add(rail ? shower.rail : spec.kind === 'fan' ? shower.fan : shower.water, pos, radius, spec.progress / .81, seed, scale)
      } else {
        if (isLightGun(id) || age >= 29 || !event.targetId || impactFamily(id)) continue
        const target = state.entities.get(event.targetId)
        if (target?.kind !== 'ship' && target?.kind !== 'building') continue
        const r = Math.min(124 / scale, event.blastRadius ?? 104)
        if (r * scale < 19) continue
        this.spray.add(shower.steel, pos, r, (age + .5) / 29, seed, scale)
        const t = age / 29
        for (let j = 0; j < 7; j++) {
          const a = seed + j * 2.4
          batch.add(puff.soot, pos.x + r * (.38 * Math.cos(a) + t * .56), -pos.y + r * .37 * Math.sin(a),
            Math.max(0, pos.z) + r * (.22 + t * (.8 + j * .1)), r * (.2 + t * .66), a % 1, .72 * (1 - t))
        }
      }
      this.volumetric.add(event)
    }
  }
}
