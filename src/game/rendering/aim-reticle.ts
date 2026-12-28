import { hudLayout } from './battle-viewport'
import { WAVE_CANNON_ID, WAVE_CHARGE_TICKS } from '../data/extended-weapons'
import { weaponFault } from '../simulation/damage-control'
import { isOnLand } from '../simulation/movement'
import type { MapObstacle, ShipEntity, Vec3, WeaponState } from '../simulation/types'
import { slotAim } from '../simulation/weapons'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { getWeaponConfig, projectileFlightTicks, projectileSpeedMps } from '../simulation/weapon-strategies'

export const waveChargeHint = (WAVE_CHARGE_TICKS / TICKS_PER_SECOND).toFixed(1) + '秒チャージ'
export const waveStopLabel = '波動砲・強制停止'

// The reticle and both HUD layouts follow the same simulation clock, including
// pauses and fast-forward. Round remaining time up until the shot is due.
export function waveStatus(weapon: WeaponState | undefined, tick?: number, fault = '') {
  if (!weapon) return
  const { waveBeam: beam, waveCharge: charge } = weapon
  const phase = beam ?? charge
  if (!phase || (!beam && (weapon.ammo <= 0 || fault === '砲停止' || fault === '妨害中'))) return
  const end = beam?.endsAt ?? charge!.fireAt
  const now = Math.max(phase.startedAt, tick ?? phase.startedAt)
  if (now >= end) return
  const duration = end - phase.startedAt
  const seconds = (Math.ceil((end - now) * 10 / TICKS_PER_SECOND) / 10).toFixed(1) + '秒'
  if (beam) return { progress: (end - now) / duration, label: '照射中',
    countdown: '貫通・継続ダメージ　残り ' + seconds, color: '#c8ff96' }
  const elapsed = now - phase.startedAt
  const progress = elapsed / duration
  return { progress, label: 'チャージ ' + Math.floor(progress * 100) + '%',
    countdown: '強制停止中　発射まで ' + seconds, color: '#74ebff' }
}

export function aimStatus(player: ShipEntity, weapon: WeaponState, point: Vec3, obstacles: readonly MapObstacle[], tick?: number) {
  // Ammo is consumed on ignition. Even the last round keeps dealing damage
  // along its locked ray until the beam ends.
  const active = waveStatus(weapon, tick)
  if (weapon.waveBeam && active) {
    return { progress: active.progress, warning: '', disabled: false, flight: active.countdown, wave: active }
  }
  const config = getWeaponConfig(weapon.id, weapon.type)
  const slot = player.weapons.indexOf(weapon)
  const fault = weaponFault(player, slot)
  const { distance, obstruction } = slot < 0
    ? { distance: Math.hypot(point.x - player.pos.x, point.y - player.pos.y), obstruction: undefined }
    : slotAim(player, slot, point)
  const disabled = weapon.ammo <= 0 ? '弾切れ' : fault === '砲停止' || fault === '妨害中' ? fault : ''
  const warning = disabled || (weapon.type === 'torpedo' && isOnLand(point.x, point.y, obstacles) ? '陸地'
    : distance > config.maxRange ? '射程外' : obstruction ?? '')
  const wave = warning ? undefined : active
  const progress = wave?.progress ?? 1 - Math.min(1, Math.max(0, weapon.cooldownTick) / Math.max(1, config.cooldown))
  const ticks = projectileFlightTicks(distance, config)
  const speed = projectileSpeedMps(weapon.id, config)
  const flight = warning ? undefined
    : weapon.id === WAVE_CANNON_ID ? wave?.countdown ?? (progress < 1 ? undefined : waveChargeHint + '（自艦は強制停止）')
    : distance === 0 || ticks > config.lifetime ? undefined
    : speed === null ? '瞬着' : speed + ' m/s · 着弾約' + (ticks / TICKS_PER_SECOND).toFixed(2) + '秒'
  return { progress, warning, disabled: !!disabled, flight, wave }
}

const quarter = Math.PI / 2
const full = Math.PI * 2

export function drawReticle(ctx: CanvasRenderingContext2D, origin: [number, number], target: [number, number],
  { progress, warning, disabled, flight, wave }: ReturnType<typeof aimStatus>, reducedMotion: boolean, bottom: number) {
  const { scale } = hudLayout(ctx.canvas)
  const [x, y] = target
  const loading = (progress < 1 || !!wave) && !disabled
  const color = wave?.color ?? (loading || disabled ? '#ff564f' : '#4aff99')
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

  // The jaws turn on reload and stay fixed on the locked charge target.
  const travel = loading && !wave && !reducedMotion ? 1 - progress ** 3 : 0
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
  const label = wave?.label ?? (warning ? warning + (loading ? ' · ' + percent : '') : loading ? '装填 ' + percent : '装填完了')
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
  ctx.fillStyle = warning ? '#ffd48c' : loading && !wave ? '#ff938a' : color
  ctx.fillText(label, offset, labelY)
  if (flight) {
    ctx.fillStyle = '#d5f1ff'
    ctx.fillText(flight, offset, labelY + 16)
  }
  ctx.restore()
}
