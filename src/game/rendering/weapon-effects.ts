import { traceFor } from '../data/extended-weapons'
import { drawEnergyTrace } from './energy-traces'
import { drawWaterImpact } from './water-impact'
import { isDepthCharge } from '../simulation/depth-charge'
import { batteryColor } from './facility-art'
import type { CombatEvent, CombatState, MapObstacle, ProjectileEntity, WeaponType } from '../simulation/types'
import { isOnLand } from '../simulation/movement'
import { renderProjectile as renderProjectileEntity } from './projectile-renderer'
import { SHIP_SHAPES } from '../data/ship-dimensions'
import { type BattleLayer, surfaceScale } from './battle-layer'

export function renderWaterSplashes(view: BattleLayer, events: CombatEvent[], tick: number, obstacles: readonly MapObstacle[]): void {
  const { ctx } = view
  const duration = 40

  for (const ev of events) {
    if (ev.type !== 'weapon.missed' || traceFor(ev.weaponId) === 'beam' || !ev.position || ev.position.z > 0) continue
    if (isOnLand(ev.position.x, ev.position.y, obstacles)) continue
    const age = tick - ev.tick
    if (age < 0 || age >= duration) continue

    const t   = age / duration
    const pos = ev.position
    const wtype = weaponTypeFromId(ev.weaponId)
    const s   = surfaceScale(view, pos)
    const [cx, cy] = view.project(pos.x, pos.y)

    const maxR = wtype === 'torpedo' ? 190 : wtype === 'missile' ? 150 : wtype === 'gun' ? 85 : wtype === 'secondary' ? 65 : 42
    const radius = (ev.blastRadius ? ev.blastRadius * 1.5 : maxR) * s
    const margin = radius * 3
    if (cx < -margin || cx > ctx.canvas.width + margin || cy < -margin || cy > ctx.canvas.height + margin) continue
    // Let the pressure wave break the surface before the plume rises.
    const splash = isDepthCharge(ev.weaponId) && ev.blastRadius ? (age - 4) / (duration - 4) : t
    const kind = wtype === 'torpedo' || wtype === 'missile' || ev.weaponId === 'weapon.aircraft.bomb'
      ? 'fan' : wtype === 'aa' ? 'spray' : 'column'
    drawWaterImpact(ctx, cx, cy, radius, splash, Math.floor(pos.x + pos.y * 11 + ev.tick), kind)
  }
}

export { renderMuzzleBursts } from './muzzle-art'

export function renderProjectile(view: BattleLayer, proj: ProjectileEntity, state: CombatState): void {
  const trace = traceFor(proj.weaponId)
  if ((trace === 'rail' || proj.weaponId === 'weapon.aa.pulse-laser.ii') && proj.launchPos) {
    drawEnergyTrace(view.ctx, view.project, proj.launchPos, proj.pos, trace !== 'rail', 1)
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
    ctx.moveTo(...view.project(proj.pos.x, proj.pos.y))
    ctx.lineTo(...view.project(proj.targetPos.x, proj.targetPos.y))
    ctx.stroke()
    ctx.restore()
    return
  }
  const shape = owner?.kind === 'ship' ? SHIP_SHAPES[owner.templateId] : undefined
  const projection = view.chase ? { ...view.chase.surfaceAt(proj.pos), chase: view.chase } : view.iso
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
