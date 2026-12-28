import { TEST_SHIP } from '../data/debug-batteries'
import type { ShipEntity } from '../simulation/types'
import { scaledShipDims } from '../data/ship-dimensions'
import type { ThreeBattlefieldRenderer } from './three-battlefield-renderer'
import { type DamageSmokeRenderer, damageSmokeLevel } from './damage-smoke'
import { type BattleLayer, signedNoise, renderTargetLabel, surfaceScale } from './battle-layer'

export function renderShipFires(view: BattleLayer, ships: readonly ShipEntity[], tick: number, detailed?: ReadonlySet<string>): void {
  const { ctx } = view

  for (const ship of ships) {
    const hpRatio = ship.maxHp > 0 ? ship.hp / ship.maxHp : 1
    const scale = surfaceScale(view, ship.pos)
    if (ship.damageControl?.smoke) {
      const [x, y] = view.project(ship.pos.x, ship.pos.y)
      const radius = Math.max(16, Math.min(100, scale * 140))
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(1, .55)
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4 + tick * .012
        const cx = Math.cos(angle) * radius, cy = Math.sin(angle) * radius
        const cloud = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
        cloud.addColorStop(0, 'rgba(226,239,240,.48)')
        cloud.addColorStop(1, 'rgba(192,211,218,0)')
        ctx.fillStyle = cloud
        ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
      }
      ctx.restore()
    }
    if (detailed?.has(ship.id) || (hpRatio > 0.64 && !ship.damageControl?.fire)) continue

    const dim = scaledShipDims(ship.templateId, ship.armorBonus, ship.superweaponScale)
    const cosA = Math.cos(ship.angle)
    const sinA = Math.sin(ship.angle)
    const damage = Math.max(ship.damageControl?.fire ? .6 : 0, 1 - hpRatio)
    const sourceCount = hpRatio < 0.25 ? 4 : hpRatio < 0.45 ? 3 : 2

    for (let i = 0; i < sourceCount; i++) {
      const lon = dim.l * signedNoise(ship.id.length, i, 1140) * 0.30
      const lat = dim.w * signedNoise(i, ship.id.length, 1150) * 0.26
      const wx = ship.pos.x + cosA * lon + sinA * lat
      const wy = ship.pos.y + sinA * lon - cosA * lat
      const [sx, sy] = view.project(wx, wy)
      const phase = tick * 0.18 + i * 1.91 + ship.id.length
      const pulse = 0.76 + Math.sin(phase) * 0.24
      const baseR = Math.max(2.5, dim.w * scale * (0.18 + damage * 0.22))
      const lift = dim.h * scale * (0.62 + damage * 0.85)

      ctx.save()
      ctx.globalCompositeOperation = 'screen'
      ctx.translate(sx, sy - lift)
      ctx.scale(1.18, 0.86)
      const fire = ctx.createRadialGradient(0, 0, 0, 0, 0, baseR * (2.0 + pulse))
      fire.addColorStop(0, `rgba(255,244,182,${0.45 * damage})`)
      fire.addColorStop(0.34, `rgba(255,111,24,${0.42 * damage})`)
      fire.addColorStop(1, 'rgba(120,24,8,0)')
      ctx.beginPath()
      ctx.arc(0, 0, baseR * (2.0 + pulse), 0, Math.PI * 2)
      ctx.fillStyle = fire
      ctx.fill()
      ctx.restore()
    }
  }
}

export function renderShipSmoke(
  view: BattleLayer, ships: readonly ShipEntity[], tick: number,
  threeRenderer: Pick<ThreeBattlefieldRenderer, 'shipWaterlinePoint' | 'detailedFires'>, damageSmoke: DamageSmokeRenderer,
) {
  const { ctx } = view
  for (const ship of ships) {
    if (threeRenderer.detailedFires.has(ship.id)) continue
    const severity = damageSmokeLevel(ship.hp, ship.maxHp)
    if (!severity) continue
    const anchor = threeRenderer.shipWaterlinePoint(ship.id, 0.06)
    if (!anchor) continue
    const dim = scaledShipDims(ship.templateId, ship.armorBonus, ship.superweaponScale)
    const scale = surfaceScale(view, ship.pos)
    damageSmoke.render(ctx, anchor[0], anchor[1] - dim.h * scale * .8,
      Math.max(5, dim.w * scale * .8), severity, tick, ship.id.length)
  }
}

export function renderShipStatusOverlays(
  view: BattleLayer, ships: readonly ShipEntity[], compactView: boolean, zoomLevel: number,
  threeRenderer: Pick<ThreeBattlefieldRenderer, 'shipWaterlinePoint'> & Partial<Pick<ThreeBattlefieldRenderer, 'shipMastY'>>,
): void {
  const { ctx } = view
  const crowded = ships.length >= 48
  const distant: number[] = []
  for (const ship of ships) {
    if (view.chase && ship.id === 'ship.player') continue
    const dim = scaledShipDims(ship.templateId, ship.armorBonus, ship.superweaponScale)
    const [cx, cy] = view.project(ship.pos.x, ship.pos.y)
    const scale = surfaceScale(view, ship.pos)
    const hPx = dim.h * scale * (view.chase ? 3.2 : .9)
    const barW = Math.min(view.chase ? 72 : Infinity, Math.max(12, dim.l * scale * 0.65))
    const transport = ship.templateId === 'hull.enemy.transport'
    const player = ship.id === 'ship.player'
    const boss = ship.team === 'enemy' && ship.templateId === 'hull.enemy.boss.dreadnought'
    if (crowded && ship.team === 'enemy' && !transport && !boss && dim.l * scale < 12 && ship.hp >= ship.maxHp) {
      distant.push(cx, cy)
      continue
    }
    let barY = transport || player
      ? Math.min(threeRenderer.shipWaterlinePoint(ship.id, -.5)?.[1] ?? cy,
        threeRenderer.shipWaterlinePoint(ship.id, .5)?.[1] ?? cy) - dim.w * scale * 2 - 9
      : cy - hPx - 12
    if (ship.superweaponScale) {
      // Clear both the tall central superstructure and the uphill end of a turning hull.
      const top = Math.min(threeRenderer.shipWaterlinePoint(ship.id, -.5)?.[1] ?? cy,
        threeRenderer.shipWaterlinePoint(ship.id, .5)?.[1] ?? cy)
      const peak = threeRenderer.shipMastY?.(ship.id) ?? Infinity
      barY = Math.max(30, Math.min(top - dim.h * scale, cy - dim.h * scale * 3.3, peak - 4) - 12)
    }
    const hpRatio = Math.max(0, Math.min(1, ship.hp / ship.maxHp))
    const accent = ship.team === 'player' ? '94,234,212' : '250,204,21'
    const compact = (compactView || zoomLevel < 1) && ship.team !== 'player'

    ctx.save()
    // Preserve the physical hull size for aiming. Use a heading arrow for
    // friendly ships and a diamond for detected enemies below readable size.
    if (dim.l * scale < 12) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.beginPath()
      if (ship.team === 'player') {
        const [sx, sy] = view.project(ship.pos.x + Math.cos(ship.angle), ship.pos.y + Math.sin(ship.angle))
        ctx.rotate(Math.atan2(sy - cy, sx - cx))
        ctx.moveTo(8, 0); ctx.lineTo(-6, -5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 5)
        ctx.fillStyle = ship.id === 'ship.player' ? '#8bffeb' : '#85beff'
      } else {
        ctx.moveTo(0, -5); ctx.lineTo(5, 0); ctx.lineTo(0, 5); ctx.lineTo(-5, 0)
        ctx.fillStyle = boss ? '#ffaff1' : '#ff856f'
      }
      ctx.closePath()
      ctx.lineWidth = 2.5
      ctx.strokeStyle = '#031421'
      ctx.stroke()
      ctx.fill()
      ctx.restore()
    }
    if (!compact && (boss || (ship.team === 'player' && !player))) {
      ctx.globalCompositeOperation = 'screen'
      ctx.strokeStyle = `rgba(${accent},0.30)`
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(cx + barW * 0.28, barY + 2)
      ctx.lineTo(cx + barW * 0.72, barY - 18)
      ctx.lineTo(cx + barW * 1.04, barY - 18)
      ctx.stroke()
    }

    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = 'rgba(0,12,18,0.48)'
    ctx.fillRect(cx - barW / 2 - 2, barY - 2, barW + 4, 8)
    ctx.fillStyle = hpRatio > 0.55 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444'
    ctx.fillRect(cx - barW / 2, barY, barW * hpRatio, 4)
    ctx.strokeStyle = `rgba(${accent},0.70)`
    ctx.lineWidth = 0.8
    ctx.strokeRect(cx - barW / 2 - 1, barY - 1, barW + 2, 6)

    if (ship.team === 'enemy' && !boss) {
      if (transport) renderTargetLabel(ctx, '輸送船', cx, barY)
      ctx.restore()
      continue
    }
    ctx.font = 'bold 10px monospace'
    ctx.fillStyle = `rgba(${accent},0.72)`
    ctx.textAlign = 'left'
    if (boss) {
      const x = compact ? cx + barW / 2 + 3 : cx + barW * 1.07
      const y = compact ? barY + 5 : barY - 14
      ctx.font = 'bold 13px sans-serif'
      ctx.strokeStyle = '#150f16'
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeText('BOSS', x, y)
      ctx.fillStyle = '#ffaff1'
      ctx.fillText('BOSS', x, y)
    } else if (ship.id === 'ship.player') {
      const label = ship.templateId === TEST_SHIP.templateId ? TEST_SHIP.name : '自艦'
      ctx.font = 'bold 12px sans-serif'
      ctx.strokeStyle = '#061725'
      ctx.lineWidth = 2
      ctx.textAlign = 'center'
      ctx.strokeText(label, cx, barY - 7)
      ctx.fillStyle = '#90ffec'
      ctx.fillText(label, cx, barY - 7)
    } else if (ship.id.startsWith('ship.escort.')) ctx.fillText('僚' + ship.id.slice(-1), cx + barW / 2 + 3, barY + 5)
    else ctx.fillText(ship.id === 'ship.transport' ? '輸送' : 'ALLY', cx + barW * 1.07, barY - 14)
    ctx.restore()
  }
  if (!distant.length) return
  // Put tiny undamaged contacts behind the health bars, in one path.
  ctx.save()
  ctx.globalCompositeOperation = 'destination-over'
  ctx.beginPath()
  for (let i = 0; i < distant.length; i += 2) {
    const x = distant[i]!, y = distant[i + 1]!
    ctx.moveTo(x, y - 4)
    ctx.lineTo(x + 4, y)
    ctx.lineTo(x, y + 4)
    ctx.lineTo(x - 4, y)
    ctx.closePath()
  }
  ctx.fillStyle = '#ff8971'
  ctx.fill()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#031421'
  ctx.stroke()
  ctx.restore()
}
