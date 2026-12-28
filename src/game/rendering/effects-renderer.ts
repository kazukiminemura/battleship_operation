import { traceFor, WAVE_CANNON_ID } from '../data/extended-weapons'
import { isDepthCharge, isSeabedBase } from '../simulation/depth-charge'
import { drawChargeRadius } from './depth-charge-art'
import { pulseTravelTicks } from './energy-traces'
import { fuelTank, isPortSite } from '../data/port'
import { airfield, airfieldPoint } from '../data/airfield'
import { destructionScars } from './runway-damage'
import { drawSurfaceFoam } from './water-impact'
import type { CombatEvent, Entity, MapObstacle, WeaponType } from '../simulation/types'
import { isOnLand } from '../simulation/movement'
import { drawGroundDebris } from './ground-art'
import { shipContactDimensions } from '../simulation/ship-contact'
import { drawBlast } from './blast-art'
import { drawSinking } from './sinking'
import { drawBossSinking, isBossHull } from './boss-sinking'
import { drawImpactCrown, impactLayer } from './impact-art'
import { isLightGun } from './munition-art'
import type { WorldToScreen } from './ship-projection'
import type { ChaseCamera } from './chase-camera'

const hitDiameter: Record<WeaponType, number> = { gun: 236, secondary: 145, aa: 62, missile: 290, torpedo: 335 }

export function impactDuration(weaponId?: string, radius?: number) {
  return isLightGun(weaponId) ? 20 : radius ? 22 + radius * .18 : 42
}

function burst(
  ctx: CanvasRenderingContext2D, x: number, y: number, diameter: number,
  t: number, seed: number, water: boolean, weaponId?: string,
) {
  if (t < 0 || t >= 1 || x < -diameter || x > ctx.canvas.width + diameter ||
    y < -diameter || y > ctx.canvas.height + diameter) return
  // Light on the ground plane fades sooner than the rising incandescent gases.
  ctx.save()
  ctx.translate(x, y)
  if (!water) drawGroundDebris(ctx, diameter, t, seed)
  const impact = weaponId ? impactLayer(weaponId) : undefined
  if (t < .44) {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.scale(1.45, .58)
    const r = diameter * (.32 + .66 * t)
    const flash = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    flash.addColorStop(0, '#fff9cf')
    flash.addColorStop(.28, impact?.color ?? '#ff9a32')
    flash.addColorStop(1, impact ? impact.edge + '00' : 'rgba(220,58,10,0)')
    ctx.globalAlpha = (1 - t / .44) ** 2
    ctx.fillStyle = flash
    ctx.fillRect(-r, -r, 2 * r, 2 * r)
    ctx.restore()
  }
  if (t < .18 && diameter >= 16) {
    // A short hot core, with broken ribbons reflected across the waves.
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = .8 * (1 - t / .18)
    const coreRadius = diameter * (.19 + t * .42)
    const core = ctx.createRadialGradient(0, -.09 * diameter, 0, 0, -.09 * diameter, coreRadius)
    core.addColorStop(0, '#fffff5')
    core.addColorStop(.56, impact?.color ?? '#fff2bc')
    core.addColorStop(1, impact ? impact.edge + '00' : 'rgba(255,110,32,0)')
    ctx.fillStyle = core
    ctx.beginPath()
    ctx.arc(0, -.09 * diameter, coreRadius, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff2bc'
    if (water) for (let i = 0; i < 9; i++) {
      const width = diameter * (.45 - i * .039)
      ctx.globalAlpha *= .84
      ctx.fillRect(diameter * .08 * Math.sin(seed + i * 4 + t * 17) - width / 2,
        diameter * (.08 + i * .043), width, Math.max(1, diameter * .021))
    }
    ctx.restore()
  }
  if (water) drawSurfaceFoam(ctx, 0, 0, diameter * .52, t, seed)
  if (!drawBlast(ctx, diameter * t * .11, -diameter * (.09 + t * .21), diameter, t, seed)) {
    ctx.beginPath()
    ctx.arc(0, -t * diameter * .4, diameter * (.12 + .21 * t), 0, Math.PI * 2)
    ctx.fillStyle = t < .35 ? '#ffad39' : 'rgba(47,42,38,.5)'
    ctx.fill()
  }
  if (impact) {
    drawImpactCrown(ctx, impact, diameter, t, seed)
  } else if (t < .52) {
    ctx.globalAlpha = 1 - t / .52
    ctx.strokeStyle = '#ffd079'
    ctx.lineWidth = Math.max(.75, diameter * .007)
    ctx.beginPath()
    for (let i = 0; i < 12; i++) {
      const angle = seed + i * 2.4
      const vx = Math.cos(angle) * (.52 + .41 * Math.sin(i * 7.1 + seed))
      const vy = Math.sin(angle) * .49 - .72
      const at = (age: number): [number, number] => [diameter * age * vx, diameter * age * (vy + age * 1.56)]
      ctx.moveTo(...at(Math.max(0, t - .035)))
      ctx.lineTo(...at(t))
    }
    ctx.stroke()
  }
  ctx.restore()
}

export function renderShipExplosions(
  ctx: CanvasRenderingContext2D, projection: { scale: number; tiltFactor?: number }, w2s: WorldToScreen,
  events: CombatEvent[], tick: number, entities: Map<string, Entity>, obstacles: readonly MapObstacle[] = [],
  chase?: ChaseCamera, night = false, reducedMotion = false,
) {
  const destruction = new Map<string, number>()
  for (const ev of events) {
    if (ev.type === 'entity.destroyed' && ev.targetId) destruction.set(ev.targetId, ev.tick)
  }
  for (const ev of events) {
    if (!ev.position || ev.type === 'weapon.fired') continue
    const iso = chase?.surfaceAt(ev.position) ?? projection
    const pulse = (ev.type === 'weapon.hit' || ev.type === 'weapon.missed') && ev.launchPosition &&
      ev.weaponId !== WAVE_CANNON_ID && traceFor(ev.weaponId) === 'beam'
    const age = tick - ev.tick - (pulse ? pulseTravelTicks : 0)
    if (age < 0) continue
    if (ev.type === 'tank.exploded' && ev.blastRadius) {
      const [x, y] = w2s(ev.position.x, ev.position.y)
      const seed = ev.position.x + ev.position.y * 11
      const size = Math.max(38, Math.min(280, ev.blastRadius * iso.scale * 1.6))
      if (age < 24) {
        const r = ev.blastRadius * iso.scale * Math.SQRT2 * (1 - (1 - Math.min(1, age / 18)) ** 3)
        ctx.save()
        ctx.globalAlpha = .75 * (1 - age / 24)
        ctx.strokeStyle = '#ffcb77'
        ctx.lineWidth = Math.max(1.5, size * .026 * (1 - age / 24))
        ctx.beginPath()
        ctx.ellipse(x, y, r, r * (iso.tiltFactor ?? 1), 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
      burst(ctx, x, y, size, age / 76, seed, false)
      for (const side of [-1, 1]) {
        const t = (age - (side < 0 ? 5 : 9)) / 55
        burst(ctx, x + side * size * .19, y - size * (.09 + t * .24), size * .61, t, seed + side, false)
      }
      continue
    }
    if (ev.type === 'weapon.missed' && ev.blastRadius && isDepthCharge(ev.weaponId)) {
      const [x, y] = w2s(ev.position.x, ev.position.y)
      if (age < 23) drawChargeRadius(ctx, iso, x, y, ev.blastRadius, age)
      continue
    }
    const land = ev.type === 'weapon.missed' && ev.position.z <= 0 && age < impactDuration(ev.weaponId, ev.blastRadius) &&
      isOnLand(ev.position.x, ev.position.y, obstacles)
    // Project the same horizontal radius used by the simulation onto the surface.
    if (ev.blastRadius && age < 14 && (ev.type === 'weapon.hit' || ev.type === 'weapon.missed')) {
      const [x, y] = w2s(ev.position.x, ev.position.y)
      const r = ev.blastRadius * iso.scale * Math.SQRT2 * Math.min(1, (age + 1) / 8)
      ctx.save()
      ctx.globalAlpha = .75 * (1 - age / 14)
      ctx.strokeStyle = land || ev.type === 'weapon.hit' ? '#ffda88' : '#cef4ff'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.ellipse(x, y, r, r * (iso.tiltFactor ?? 1), 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
    if (!land && ev.type !== 'weapon.hit' && ev.type !== 'entity.destroyed') continue
    const target = ev.targetId ? entities.get(ev.targetId) : undefined
    if (!land && target?.kind !== 'ship' && target?.kind !== 'building') continue
    if (target?.kind === 'building' && isSeabedBase(target.templateId)) continue
    const pos = ev.position
    const seed = Math.floor(pos.x + pos.y * 11 + ev.tick)
    const [x, y] = w2s(pos.x, pos.y)
    const water = target?.kind === 'ship'
    const runway = target?.kind === 'building' && target.templateId.includes('airfield')
    if (land || ev.type === 'weapon.hit') {
      const light = isLightGun(ev.weaponId)
      const duration = impactDuration(ev.weaponId, ev.blastRadius)
      if (age >= duration || (!runway && target && destruction.get(target.id) === ev.tick)) continue
      if (light) {
        // Keep the actual damage radius visible in the ring above.
        const diameter = (ev.blastRadius ?? 50) * 2.15 * iso.scale
        burst(ctx, x, y, Math.max(10, diameter), age / duration, seed, water, ev.weaponId)
        continue
      }
      if (ev.blastRadius) {
        const diameter = ev.blastRadius * (3.2 * iso.scale + .05)
        burst(ctx, x, y, Math.min(170, diameter), age / duration, seed, water, ev.weaponId)
        continue
      }
      const id = ev.weaponId ?? ''
      const type = id.includes('torpedo') ? 'torpedo' : id.includes('missile') ? 'missile'
        : id.includes('secondary') ? 'secondary' : id.includes('aa') ? 'aa' : 'gun'
      burst(ctx, x, y, Math.max(9, hitDiameter[type] * iso.scale), age / 42, seed, water, ev.weaponId)
      continue
    }
    if (target?.kind !== 'ship' && target?.kind !== 'building') continue
    if (target.kind === 'building' && isPortSite(target)) {
      const tank = target.templateId === fuelTank
      burst(ctx, x, y, Math.max(24, (tank ? 430 : 350) * iso.scale), age / (tank ? 45 : 50), seed, false)
      continue
    }
    if (runway) {
      for (const [i, scar] of destructionScars.entries()) {
        const t = (age - i * 9) / 58
        const point = airfieldPoint(target, scar.along * airfield.runway, scar.across * airfield.width)
        burst(ctx, ...w2s(...point), Math.max(14, airfield.width * iso.scale * 2.2), t, seed + i, false)
      }
      continue
    }
    if (target.kind === 'ship') {
      if (isBossHull(target)) {
        drawBossSinking(ctx, target, pos, w2s, iso.scale, iso.tiltFactor ?? .5, age, seed, chase, night, reducedMotion)
        continue
      }
      const length = shipContactDimensions(target).length
      const [bx, by] = w2s(pos.x + length * Math.cos(target.angle), pos.y + length * Math.sin(target.angle))
      const size = Math.max(30, Math.min(480, 145 + length * .46) * iso.scale)
      drawSinking(ctx, x, y, bx - x, by - y, size, age, seed)
      continue
    }
    const length = target.radius * 3.2
    const size = Math.max(36, Math.min(560, 215 + length * .4) * iso.scale)
    for (const [i, offset] of [0, -.26, .24].entries()) {
      const t = (age - i * 9) / 83
      const [px, py] = w2s(pos.x + length * offset, pos.y)
      burst(ctx, px, py, size * (i === 0 ? 1 : .74), t, seed + i, water)
    }
  }
}
