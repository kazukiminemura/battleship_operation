import { elevatedPoint } from './battle-layer'
import { specialVisual, type SpecialVisual } from './special-visuals'
import { traceFor, WAVE_CANNON_ID } from '../data/extended-weapons'
import { drawChannel, sourceFlare } from './energy-channel'
import { impactFamily, visualTrace } from './attack-style'
import type { CombatEvent, Vec3 } from '../simulation/types'
import type { WorldToScreen } from './projectile-renderer'
import type { ChaseCamera } from './chase-camera'
import { drawDischarge, visibleRay } from './chase-energy'

export const pulseTravelTicks = 3

function muzzle(ctx: CanvasRenderingContext2D, visual: SpecialVisual, age: number, reduced: boolean) {
  const { tier, color, family, index, impact } = visual
  const r = (9 + tier * 2.7) * (1 - age * .12)
  sourceFlare(ctx, r, impact === 'rail', color)
  if (reduced) return
  ctx.strokeStyle = color
  ctx.lineWidth = 1 + tier * .14
  ctx.beginPath()
  if (family === 'LR' || impact === 'particle') {
    const count = family === 'LR' ? index + 1 : Math.ceil(tier / 2)
    for (let i = 0; i < count; i++) {
      const size = r * (.58 + .31 * i + age * .26)
      const tilt = family === 'LR' ? 0 : (i + age * .25) * Math.PI / count
      ctx.moveTo(size * .55 * Math.cos(tilt), size * .55 * Math.sin(tilt))
      ctx.ellipse(0, 0, size * .55, size, tilt, 0, Math.PI * 2)
    }
  } else {
    const count = family === 'EX' && index === 4 ? 3 : tier + 3
    for (let i = 0; i < count; i++) {
      const a = i * Math.PI * 2 / count + index * .41
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r
      ctx.moveTo(dx * .36, dy * .36)
      if (impact === 'rail') ctx.lineTo(dx + dy * .23, dy - dx * .23)
      const size = (impact === 'rail' ? 1.68 : 1.1) + .18 * Math.sin(i * 41 + age)
      ctx.lineTo(dx * size, dy * size)
    }
  }
  ctx.stroke()
}

// Instant hits need a short visual transit. Travelling rounds already have world positions.
export function renderEnergyImpacts(ctx: CanvasRenderingContext2D, w2s: WorldToScreen, events: CombatEvent[], tick: number,
  chase?: ChaseCamera, reduced = false, heightScale = 0) {
  let remaining = reduced ? 1 : 4
  let flashes = remaining
  // The hit and discharge share the simulated launch point. Resolve each
  // barrel separately, even when several shots land on the same tick.
  let origins: Map<Vec3, Vec3[]> | undefined
  for (const event of events) {
    if (event.weaponId === WAVE_CANNON_ID) continue
    const age = tick - event.tick
    if (age < 0 || age > pulseTravelTicks + 4 || !event.position) continue
    if (event.type === 'weapon.fired') {
      const style = visualTrace(event.weaponId)
      if (!style) continue
      const visual = specialVisual(event.weaponId)
      const positions = event.muzzlePositions?.length ? event.muzzlePositions : [event.position]
      for (const [i, point] of positions.entries()) {
        const bore = event.bores?.[i]
        const tips = bore?.visualOrigins ?? [bore?.origin ?? point]
        if (bore) (origins ??= new Map()).set(point, tips)
        for (const pos of tips) {
          if (age >= 3 || flashes-- <= 0 || (chase && chase.forwardDistance(pos.x, pos.y) <= 0)) continue
          ctx.save()
          ctx.translate(...(chase ? chase.project(pos.x, pos.y, pos.z) : elevatedPoint(w2s, pos, heightScale)))
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = (1 - age / 3) * (reduced ? .35 : .8)
          if (visual) muzzle(ctx, visual, age, reduced)
          else sourceFlare(ctx, 15 - age * 2, style === 'rail')
          ctx.restore()
        }
      }
      continue
    }
    if (!event.launchPosition || age >= pulseTravelTicks + 4) continue
    // Flash colour is visual only. Only instantaneous laser events need synthetic travel.
    const trace = traceFor(event.weaponId)
    if (!trace) continue
    const beam = trace === 'beam'
    const end = event.position
    const family = impactFamily(event.weaponId)
    const elapsed = beam ? age - pulseTravelTicks : age
    if (elapsed >= 4) continue
    const p = (age + 1) / (pulseTravelTicks + 1)
    const fade = Math.max(0, elapsed / 4)
    const strength = family ? (1 - fade ** (beam ? 3 : 1)) * (reduced ? .55 : 1) : (1 - fade) ** 2
    for (const start of origins?.get(event.launchPosition) ?? [event.launchPosition]) {
      if (remaining-- <= 0) return
      const head = elapsed >= 0 ? end : {
        x: start.x + (end.x - start.x) * p, y: start.y + (end.y - start.y) * p,
        z: start.z + (end.z - start.z) * p,
      }
      drawEnergyTrace(ctx, w2s, start, head, beam, strength, chase, event.weaponId, tick, heightScale)
    }
    if ((!family || family === 'pulse') && chase && !reduced && elapsed >= 0) drawDischarge(ctx, chase, end, beam, elapsed)
  }
}

export function drawEnergyTrace(ctx: CanvasRenderingContext2D, w2s: WorldToScreen, start: Vec3, end: Vec3, beam: boolean,
  strength: number, chase?: ChaseCamera, id?: string, phase = 0, heightScale = 0) {
  const ray = chase ? visibleRay(chase, start, end) : { start: elevatedPoint(w2s, start, heightScale), end: elevatedPoint(w2s, end, heightScale) }
  if (!ray) return
  const scale = chase ? Math.max(.45, Math.min(1.3, chase.scaleAt(end.x, end.y, end.z) * 2)) : 1
  drawChannel(ctx, ...ray.start, ...ray.end, beam, strength, phase, scale,
    !chase || chase.forwardDistance(start.x, start.y) > 0, specialVisual(id), id ? undefined : chase ? 165 : 64)
}
