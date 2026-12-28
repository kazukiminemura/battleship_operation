import { traceFor, WAVE_CANNON_ID } from '../data/extended-weapons'
import { drawEnergyTrace, pulseTravelTicks } from './energy-traces'
import { drawReflectedPulse } from './chase-energy'
import { drawWaterImpact } from './water-impact'
import { isDepthCharge } from '../simulation/depth-charge'
import { batteryColor } from './facility-art'
import type { CombatEvent, CombatState, MapObstacle, ProjectileEntity, WeaponType } from '../simulation/types'
import { isOnLand } from '../simulation/movement'
import { renderProjectile as renderProjectileEntity } from './projectile-renderer'
import { SHIP_SHAPES } from '../data/ship-dimensions'
import type { BattleLayer } from './battle-layer'

export function renderWaterSplashes(view: BattleLayer, events: CombatEvent[], tick: number, obstacles: readonly MapObstacle[]): void {
  const { ctx, chase } = view
  for (const ev of events) {
    if (ev.type !== 'weapon.missed' || !ev.position || ev.position.z > 0) continue
    // A laser throws up a brief steam plume when its visible pulse arrives.
    const wave = ev.weaponId === WAVE_CANNON_ID
    const beam = !wave && traceFor(ev.weaponId) === 'beam'
    if (beam && !chase) continue
    const duration = beam ? 20 : 40
    const age = tick - ev.tick - (beam && ev.launchPosition ? pulseTravelTicks : 0)
    if (age < 0 || age >= duration) continue

    const t   = age / duration
    const pos = ev.position
    if (chase && chase.forwardDistance(pos.x, pos.y) <= 0) continue
    const wtype = weaponTypeFromId(ev.weaponId)
    const surface = chase?.surfaceAt(pos)
    const s = surface?.scale ?? view.iso.scale
    const [cx, cy] = view.project(pos.x, pos.y)

    const maxR = wtype === 'torpedo' ? 190 : wtype === 'missile' ? 150 : wtype === 'gun' ? 85 : wtype === 'secondary' ? 65 : 42
    const projected = (wave ? 150 : beam ? 46 : ev.blastRadius ? ev.blastRadius * 1.5 : maxR) * s
    // Keep a point-blank salvo from obscuring the entire chase view.
    const radius = chase ? Math.min(projected, ctx.canvas.height * .15) : projected
    const margin = radius * 3
    if (cx < -margin || cx > ctx.canvas.width + margin || cy < -margin || cy > ctx.canvas.height + margin) continue
    if (isOnLand(pos.x, pos.y, obstacles)) continue
    // Let the pressure wave break the surface before the plume rises.
    const splash = isDepthCharge(ev.weaponId) && ev.blastRadius ? (age - 4) / (duration - 4) : t
    const kind = wtype === 'torpedo' || wtype === 'missile' || ev.weaponId === 'weapon.aircraft.bomb'
      ? 'fan' : beam || wtype === 'aa' ? 'spray' : 'column'
    drawWaterImpact(ctx, cx, cy, radius, splash, Math.floor(pos.x + pos.y * 11 + ev.tick), kind,
      chase && surface ? { chase, pos, radius: radius / s, tilt: surface.tiltFactor, night: view.night } : undefined)
    if (beam && surface) drawReflectedPulse(ctx, cx, cy, radius, surface.tiltFactor, age)
  }
}

export { renderMuzzleBursts } from './muzzle-art'

export function renderProjectile(view: BattleLayer, proj: ProjectileEntity, state: CombatState): void {
  const trace = traceFor(proj.weaponId)
  if ((trace === 'rail' || proj.weaponId === 'weapon.aa.pulse-laser.ii') && proj.launchPos) {
    drawEnergyTrace(view.ctx, view.project, view.chase && proj.bore ? proj.bore.origin : proj.launchPos,
      proj.pos, trace !== 'rail', 1, view.chase)
    return
  }
  const owner = state.entities.get(proj.ownerId)
  // Coastal beams charge at the muzzle until the final tick. Mark their locked aim before impact.
  if (trace === 'beam' && owner?.kind === 'building' && proj.targetPos) {
    const ctx = view.ctx
    ctx.save()
    ctx.setLineDash([7, 5])
    ctx.lineWidth = 2
    ctx.strokeStyle = batteryColor.laser
    ctx.globalAlpha = 1 - .55 * proj.lifetime / proj.initialLifetime
    ctx.beginPath()
    const { pos, targetPos } = proj
    ctx.moveTo(...(view.chase?.project(pos.x, pos.y, pos.z) ?? view.project(pos.x, pos.y)))
    ctx.lineTo(...(view.chase?.project(targetPos.x, targetPos.y, targetPos.z) ?? view.project(targetPos.x, targetPos.y)))
    ctx.stroke()
    ctx.restore()
    return
  }
  const shape = owner?.kind === 'ship' ? SHIP_SHAPES[owner.templateId] : undefined
  const projection = view.chase ? { ...view.chase.surfaceAt(proj.pos), chase: view.chase, night: view.night } : view.iso
  renderProjectileEntity(view.ctx, projection, view.project, proj, shape, !!owner && 'team' in owner && owner.team === 'enemy')
}

function weaponTypeFromId(weaponId: string | undefined): WeaponType {
  if (!weaponId) return 'gun'
  if (weaponId.includes('torpedo')) return 'torpedo'
  if (weaponId.includes('missile')) return 'missile'
  if (weaponId.includes('secondary')) return 'secondary'
  if (weaponId.includes('aa')) return 'aa'
  return 'gun'
}
