import { traceFor } from '../data/extended-weapons'
import { drawEnergyTrace } from './energy-traces'
import { drawWaterImpact } from './water-impact'
import { isDepthCharge } from '../simulation/depth-charge'
import { batteryColor } from './facility-art'
import type { CombatEvent, CombatState, Entity, MapObstacle, ProjectileEntity, WeaponType } from '../simulation/types'
import { isOnLand } from '../simulation/movement'
import { renderProjectile as renderProjectileEntity } from './projectile-renderer'
import { SHIP_SHAPES } from '../data/ship-dimensions'
import { type BattleLayer, signedNoise } from './battle-layer'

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
    const s   = view.iso.scale
    const [cx, cy] = view.project(pos.x, pos.y)

    const maxR = wtype === 'torpedo' ? 190 : wtype === 'missile' ? 150 : wtype === 'gun' ? 85 : wtype === 'secondary' ? 65 : 42
    const radius = (ev.blastRadius ? ev.blastRadius * 1.5 : maxR) * s
    const margin = radius * 3
    if (cx < -margin || cx > ctx.canvas.width + margin || cy < -margin || cy > ctx.canvas.height + margin) continue
    // Let the pressure wave break the surface before the plume rises.
    const splash = isDepthCharge(ev.weaponId) && ev.blastRadius ? (age - 4) / (duration - 4) : t
    drawWaterImpact(ctx, cx, cy, radius, splash, Math.floor(pos.x + pos.y * 11 + ev.tick))
  }
}

export function renderLandDust(view: BattleLayer, events: CombatEvent[], tick: number, entities: Map<string, Entity>, obstacles: readonly MapObstacle[]): void {
  const { ctx } = view
  const duration = 46

  for (const ev of events) {
    if (!ev.position) continue

    const target = ev.targetId ? entities.get(ev.targetId) : undefined
    const isLandImpact =
      (ev.type === 'weapon.missed' && ev.position.z <= 0 && isOnLand(ev.position.x, ev.position.y, obstacles)) ||
      (ev.type === 'weapon.hit' && target?.kind === 'building')
    if (!isLandImpact) continue

    const age = tick - ev.tick
    if (age < 0 || age >= duration) continue

    const t = age / duration
    const pos = ev.position
    const s = view.iso.scale
    const [cx, cy] = view.project(pos.x, pos.y)
    const wtype = weaponTypeFromId(ev.weaponId)
    const maxR = ev.blastRadius ?? impactWorldRadius(wtype) * 0.82

    if (t < 0.18) {
      const ft = t / 0.18
      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(1.35, 0.55)
      const flashR = maxR * s * (0.18 + ft * 0.45)
      const flash = ctx.createRadialGradient(0, 0, 0, 0, 0, flashR)
      flash.addColorStop(0, `rgba(255,245,190,${(1 - ft) * 0.75})`)
      flash.addColorStop(0.45, `rgba(232,154,74,${(1 - ft) * 0.32})`)
      flash.addColorStop(1, 'rgba(232,154,74,0)')
      ctx.beginPath()
      ctx.arc(0, 0, flashR, 0, Math.PI * 2)
      ctx.fillStyle = flash
      ctx.fill()
      ctx.restore()
    }

    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(1.48, 0.64)
    const groundR = maxR * s * (0.20 + t * 0.90)
    const ground = ctx.createRadialGradient(0, 0, 0, 0, 0, groundR)
    ground.addColorStop(0, `rgba(96,74,48,${(1 - t) * 0.36})`)
    ground.addColorStop(0.62, `rgba(148,112,75,${(1 - t) * 0.22})`)
    ground.addColorStop(1, 'rgba(148,112,75,0)')
    ctx.beginPath()
    ctx.arc(0, 0, groundR, 0, Math.PI * 2)
    ctx.fillStyle = ground
    ctx.fill()
    ctx.restore()

    const puffCount = wtype === 'missile' ? 22 : wtype === 'torpedo' ? 16 : wtype === 'gun' ? 14 : wtype === 'secondary' ? 11 : 8
    for (let i = 0; i < puffCount; i++) {
      const n = Math.abs(signedNoise(pos.x, pos.y, i + 190))
      const a = (i / puffCount) * Math.PI * 2 + signedNoise(pos.y, pos.x, i + 203) * 0.65
      const spread = maxR * (0.10 + n * 0.88) * Math.min(1, t * 1.7)
      const [px, pyBase] = view.project(pos.x + Math.cos(a) * spread, pos.y + Math.sin(a) * spread)
      const lift = maxR * s * (0.18 + n * 0.62) * Math.sin(Math.PI * Math.min(1, t * 1.15))
      const r = Math.max(1.4, maxR * s * (0.026 + n * 0.050) * (1 - t * 0.28))
      const alpha = Math.max(0, (1 - t) * (0.28 + n * 0.24))
      ctx.beginPath()
      ctx.arc(px, pyBase - lift, r, 0, Math.PI * 2)
      ctx.fillStyle = i % 3 === 0 ? `rgba(64,58,51,${alpha})` : `rgba(153,126,90,${alpha})`
      ctx.fill()
    }
  }
}

export function renderMuzzleBursts(view: BattleLayer, events: CombatEvent[], tick: number): void {
  const { ctx } = view
  const duration = 9

  for (const ev of events) {
    if (ev.type !== 'weapon.fired' || !ev.position || traceFor(ev.weaponId)) continue
    const age = tick - ev.tick
    if (age < 0 || age >= duration) continue

    const t = age / duration
    const isTorpedo = ev.weaponId?.includes('torpedo') && !isDepthCharge(ev.weaponId)
    const muzzlePositions = ev.muzzlePositions?.length ? ev.muzzlePositions : [ev.position]
    if (isTorpedo) {
      for (const pos of muzzlePositions) {
        const [cx, cy] = view.project(pos.x, pos.y)
        const target = ev.targetPosition ?? { x: pos.x + 1, y: pos.y, z: 0 }
        const dx = target.x - pos.x
        const dy = target.y - pos.y
        const len = Math.hypot(dx, dy) || 1
        const wakeStart = view.project(pos.x - (dx / len) * 42, pos.y - (dy / len) * 42)
        const wakeEnd = view.project(pos.x + (dx / len) * 28, pos.y + (dy / len) * 28)

        ctx.save()
        ctx.globalCompositeOperation = 'screen'
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(wakeStart[0], wakeStart[1])
        ctx.lineTo(wakeEnd[0], wakeEnd[1])
        ctx.strokeStyle = `rgba(159,232,255,${(1 - t) * 0.82})`
        ctx.lineWidth = Math.max(1.4, 8 * view.iso.scale * (1 - t * 0.25))
        ctx.stroke()
        ctx.beginPath()
        ctx.ellipse(cx, cy, Math.max(2, 18 * view.iso.scale * (1 + t)), Math.max(1, 7 * view.iso.scale * (1 + t)), -Math.PI * 0.2, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(221,250,255,${(1 - t) * 0.70})`
        ctx.lineWidth = Math.max(0.8, 2.5 * view.iso.scale)
        ctx.stroke()
        ctx.restore()
      }
      continue
    }

    const isMissile  = ev.weaponId?.includes('missile')   ?? false
    const isAa       = ev.weaponId?.includes('aa')        ?? false
    const isSecondary = ev.weaponId?.includes('secondary') ?? false
    const r = (isMissile ? 38 : isAa ? 18 : isSecondary ? 22 : 28) * view.iso.scale * (1 + t * 1.5)

    for (const pos of muzzlePositions) {
      const [cx, cy] = view.project(pos.x, pos.y)
      ctx.save()
      ctx.translate(cx, cy - pos.z * view.iso.scale)
      ctx.scale(1.35, 0.55)
      const flash = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(3, r))
      flash.addColorStop(0, `rgba(255,244,160,${(1 - t) * 0.95})`)
      flash.addColorStop(0.42, `rgba(255,184,45,${(1 - t) * 0.55})`)
      flash.addColorStop(1, 'rgba(255,184,45,0)')
      ctx.beginPath()
      ctx.arc(0, 0, Math.max(3, r), 0, Math.PI * 2)
      ctx.fillStyle = flash
      ctx.fill()
      ctx.restore()
    }
  }
}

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
  renderProjectileEntity(view.ctx, view.iso, view.project, proj, shape, !!owner && 'team' in owner && owner.team === 'enemy')
}

function impactWorldRadius(type: WeaponType): number {
  return type === 'torpedo' ? 210 : type === 'missile' ? 185 : type === 'gun' ? 120 : type === 'secondary' ? 90 : 64
}

function weaponTypeFromId(weaponId: string | undefined): WeaponType {
  if (!weaponId) return 'gun'
  if (weaponId.includes('torpedo')) return 'torpedo'
  if (weaponId.includes('missile')) return 'missile'
  if (weaponId.includes('secondary')) return 'secondary'
  if (weaponId.includes('aa')) return 'aa'
  return 'gun'
}
