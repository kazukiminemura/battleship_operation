import { hudLayout } from './battle-viewport'
import { weaponFault } from '../simulation/damage-control'
import { isOnLand } from '../simulation/movement'
import type { MapObstacle, ShipEntity, Vec3, WeaponState } from '../simulation/types'
import { slotAim } from '../simulation/weapons'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { getWeaponConfig, projectileFlightTicks, projectileSpeedMps } from '../simulation/weapon-strategies'

export function aimStatus(player: ShipEntity, weapon: WeaponState, point: Vec3, obstacles: readonly MapObstacle[]) {
  const config = getWeaponConfig(weapon.id, weapon.type)
  const slot = player.weapons.indexOf(weapon)
  const fault = weaponFault(player, slot)
  const { distance, obstruction } = slot < 0
    ? { distance: Math.hypot(point.x - player.pos.x, point.y - player.pos.y), obstruction: undefined }
    : slotAim(player, slot, point)
  const disabled = weapon.ammo <= 0 ? '弾切れ' : fault === '砲停止' || fault === '妨害中' ? fault : ''
  const warning = disabled || (weapon.type === 'torpedo' && isOnLand(point.x, point.y, obstacles) ? '陸地'
    : distance > config.maxRange ? '射程外' : obstruction ?? '')
  const progress = 1 - Math.min(1, Math.max(0, weapon.cooldownTick) / Math.max(1, config.cooldown))
  const ticks = projectileFlightTicks(distance, config)
  const speed = projectileSpeedMps(weapon.id, config)
  const flight = warning || distance === 0 || ticks > config.lifetime ? undefined
    : speed === null ? '瞬着' : speed + ' m/s · 着弾約' + (ticks / TICKS_PER_SECOND).toFixed(2) + '秒'
  return { progress, warning, disabled: !!disabled, flight }
}

const quarter = Math.PI / 2
const full = Math.PI * 2

export function drawReticle(ctx: CanvasRenderingContext2D, origin: [number, number], target: [number, number],
  { progress, warning, disabled, flight }: ReturnType<typeof aimStatus>, reducedMotion: boolean, bottom: number) {
  const { scale } = hudLayout(ctx.canvas)
  const [x, y] = target
  const loading = progress < 1 && !disabled
  const color = loading || disabled ? '#ff564f' : '#4aff99'
  const dark = '#041421'
  ctx.save()
  ctx.translate(x, y)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(origin[0] - x, origin[1] - y)
  ctx.lineTo(0, 0)
  ctx.setLineDash([6, 6])
  ctx.strokeStyle = warning ? '#ffb06499' : '#d9fcff77'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.setLineDash([])

  ctx.scale(scale, scale)
  // A dark keyline keeps the illuminated sight legible over foam and gun flashes.
  function trace(width: number, ink = color) {
    ctx.strokeStyle = dark
    ctx.lineWidth = width + 2
    ctx.stroke()
    ctx.strokeStyle = ink
    ctx.lineWidth = width
    ctx.stroke()
  }

  const radius = 16
  ctx.beginPath()
  ctx.arc(0, 0, radius, 0, full)
  ctx.strokeStyle = '#05121ed9'
  ctx.lineWidth = 4
  ctx.stroke()
  if (loading) {
    ctx.beginPath()
    ctx.arc(0, 0, radius, -quarter, full * progress - quarter)
    ctx.strokeStyle = color
    ctx.lineWidth = 2.5
    ctx.stroke()
  }

  // The four jaws follow actual reload progress, even when salvo speed changes.
  const travel = loading && !reducedMotion ? 1 - progress ** 3 : 0
  ctx.save()
  ctx.rotate(travel * Math.PI / 4)
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    const edge = 21 + 5 * travel
    ctx.moveTo(-7, -edge + 3)
    ctx.lineTo(-4, -edge)
    ctx.lineTo(4, -edge)
    ctx.lineTo(7, -edge + 3)
    if (!loading && !disabled) {
      ctx.moveTo(0, -14)
      ctx.lineTo(0, -7)
    }
    ctx.rotate(quarter)
  }
  trace(2)
  ctx.restore()

  ctx.beginPath()
  if (warning) {
    ctx.moveTo(-4, -4)
    ctx.lineTo(4, 4)
    ctx.moveTo(-4, 4)
    ctx.lineTo(4, -4)
    trace(2, '#ffd48c')
  } else {
    ctx.arc(0, 0, 2.5, 0, full)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = dark
    ctx.lineWidth = 1
    ctx.stroke()
  }

  const percent = Math.floor(progress * 100) + '%'
  const label = warning ? warning + (loading ? ' · ' + percent : '') : loading ? '装填 ' + percent : '装填完了'
  ctx.font = 'bold 11px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const width = Math.max(ctx.measureText(label).width, flight ? ctx.measureText(flight).width : 0)
  const half = Math.ceil(width / 2) + 6
  const offset = Math.max(half - x / scale, Math.min(0, (ctx.canvas.width - x) / scale - half))
  const height = flight ? 33 : 17
  const labelY = y + (37 + height) * scale > bottom ? -22 - height : 39
  ctx.fillStyle = '#041421e6'
  ctx.fillRect(offset - half, labelY - 9, half * 2, height)
  ctx.fillStyle = warning ? '#ffd48c' : loading ? '#ff938a' : color
  ctx.fillText(label, offset, labelY)
  if (flight) {
    ctx.fillStyle = '#d5f1ff'
    ctx.fillText(flight, offset, labelY + 16)
  }
  ctx.restore()
}
