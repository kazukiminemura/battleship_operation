import { isOpeningTarget } from '../data/enemy-formation'
import { EXTRACTION_RADIUS } from '../simulation/extraction'
import { RECOVERY_RANGE } from '../simulation/bonus-mission'
import { FLAGSHIP_ID } from '../simulation/mission'
import { operationRadius, operationTarget, requiresOperation } from '../simulation/operations'
import type { CombatState, Vec3 } from '../simulation/types'
import { battleViewport } from './battle-viewport'
import type { ChaseCamera } from './chase-camera'

type Surface = 'battle' | 'briefing' | 'map' | 'radar'
type Project = (x: number, y: number) => [number, number]
type Marker = { pos: Vec3; label: string; ground?: boolean; radius?: number; bonus?: boolean }
const areas = { recon: '偵察', withdraw: '退避', defend: '防衛' }
const fleetLabel = (mark: Marker) => mark.label.endsWith('撃沈目標') || mark.label === '迎撃'

// An objective with a radius has an exact distance check. Other targets get
// corner brackets only, so they cannot be mistaken for a capture area.
export function operationBounds(state: CombatState, surface: Surface, radarShips?: ReadonlySet<string>): Marker[] {
  const player = state.entities.get('ship.player')
  if (state.stage >= 90 || state.missionResult !== 'none' || player?.kind !== 'ship') return []
  if (state.extraction) return [{ pos: state.extraction.target, label: '離脱', radius: EXTRACTION_RADIUS }]
  const chart = surface === 'map' || surface === 'briefing'
  if (!chart && state.entryPath?.length) return []
  const marks: Marker[] = []
  const point = operationTarget(state)
  const kind = state.operation?.kind
  const task = state.bonus?.status === 'active' ? state.bonus : undefined
  if (point && (kind === 'recon' || kind === 'withdraw' || kind === 'defend')) {
    marks.push({ pos: point, label: areas[kind], radius: operationRadius[kind] })
  } else if (point && kind === 'escort') {
    marks.push({ pos: point, label: '護衛' })
  } else if (point && (kind === 'raid' || kind === 'siege')) {
    for (const site of kind === 'raid' ? ['airfield'] : ['command', 'airfield']) {
      const e = state.entities.get('building.stage' + state.stage + '.' + site)
      if (e?.kind === 'building' && !e.destroyed) {
        marks.push({ pos: e.pos, ground: true, label: site === 'command' ? '司令部' : '飛行場' })
      }
    }
  }

  // Charts carry fixed mission sites and escort objectives, never hostile ship positions.
  const showShips = !requiresOperation(state.stage) || (kind === 'withdraw' && !point)
  const showFacility = surface !== 'radar' && !marks.length && state.facilityGoal
  let facility: Vec3 | undefined
  let nearest = Infinity
  for (const e of state.entities.values()) {
    if ((e.kind !== 'ship' && e.kind !== 'building') || e.destroyed || e.team !== 'enemy') continue
    if (chart ? e.kind === 'ship' : !state.detectedByPlayer.has(e.id)) continue
    if (e.kind === 'building') {
      if (!showFacility) continue
      const distance = Math.hypot(player.pos.x - e.pos.x, player.pos.y - e.pos.y)
      if (distance < nearest) { nearest = distance; facility = e.pos }
      continue
    }
    if (surface === 'radar' && !radarShips?.has(e.id)) continue
    if (!isOpeningTarget(state.opening, e.templateId) && task?.kind !== 'intercept') continue
    const flagship = e.id === FLAGSHIP_ID
    const intercept = task?.kind === 'intercept'
    if (!intercept && (!showShips || (state.flagshipGoal && !flagship))) continue
    const target = e.templateId === 'hull.enemy.submarine' ? '潜水艦'
      : e.templateId === 'hull.enemy.boat' ? '高速ボート' : e.templateId === 'hull.enemy.patrol' ? '哨戒艇' : ''
    const label = flagship ? (state.flagshipGoal ? '旗艦' : '決戦') : intercept ? '迎撃' : target ? target + '・撃沈目標' : '撃沈目標'
    marks.push({ pos: e.pos, label, bonus: intercept })
  }
  if (facility) marks.push({ pos: facility, ground: true, label: '施設' })
  if (task?.target) {
    if (task.kind === 'recover') marks.push({ pos: task.target, label: '回収', bonus: true, radius: RECOVERY_RANGE })
    else marks.push({ pos: task.target, ground: true, label: task.kind === 'fuel' ? '燃料庫' : '滑走路', bonus: true })
  }
  return marks
}

// The battlefield rotates and flattens the sea. Both charts use north-up
// coordinates. Row lengths of each linear projection give the screen radii.
export function projectedRadii(project: Project, pos: Vec3, radius: number) {
  const [x, y] = project(pos.x, pos.y)
  const [ax, ay] = project(pos.x + radius, pos.y)
  const [bx, by] = project(pos.x, pos.y + radius)
  return [Math.hypot(ax - x, bx - x), Math.hypot(ay - y, by - y)] as const
}

export function drawOperationBounds(ctx: CanvasRenderingContext2D, state: CombatState, project: Project,
  surface: Surface, radarShips?: ReadonlySet<string>, chase?: ChaseCamera) {
  const battle = surface === 'battle'
  if (surface !== 'briefing' && state.entryPath?.length && state.missionResult === 'none') {
    const ship = state.entities.get('ship.player')
    if (ship?.kind === 'ship') drawRoute(ctx, project, ship.pos, state.entryPath, battle, false, chase)
    if (surface !== 'map') return
  }
  const small = surface === 'map' || surface === 'radar'
  const marks = operationBounds(state, surface, radarShips)
  if (!marks.length) return
  const player = state.entities.get('ship.player')
  if (state.extraction && player?.kind === 'ship') {
    drawRoute(ctx, project, player.pos, [state.extraction.target], battle, true, chase)
  }
  // Reserve space for unique objectives first. Every ship still gets its brackets.
  if (battle) marks.sort((a, b) => Number(fleetLabel(a)) - Number(fleetLabel(b)))
  const occupied: { x: number; y: number; width: number }[] = []
  const view = battleViewport(ctx.canvas.width, ctx.canvas.height)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.setLineDash([])
  for (const mark of marks) {
    const { pos, radius, bonus, label } = mark
    const [x, y] = project(pos.x, pos.y)
    const color = bonus ? '#ffda68' : '#72f7e6'
    const size = battle ? (bonus ? 27 : 20) : small ? (bonus ? 9 : 6) : 11
    const ring = radius && chase ? chase.ring(pos, radius) : undefined
    const [rx, ry] = radius && !ring ? projectedRadii(project, pos, radius) : [size, battle ? size * .72 : size]
    if (battle && !ring && (x + rx + 70 < 0 || x - rx - 70 > ctx.canvas.width ||
      y + ry + 24 < 0 || y - ry - 24 > ctx.canvas.height)) continue
    ctx.beginPath()
    if (radius) {
      if (ring) {
        for (const point of ring) ctx.lineTo(...point)
        ctx.closePath()
      } else ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
      ctx.fillStyle = bonus ? 'rgba(244,185,37,.12)' : 'rgba(32,233,210,.11)'
      ctx.fill()
    } else {
      const arm = size * .45
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        ctx.moveTo(x + dx * (rx - arm), y + dy * ry)
        ctx.lineTo(x + dx * rx, y + dy * ry)
        ctx.lineTo(x + dx * rx, y + dy * (ry - arm))
      }
    }
    ctx.lineWidth = small ? 3 : 4
    ctx.strokeStyle = '#042132'
    ctx.stroke()
    ctx.lineWidth = small ? 1.25 : 2
    ctx.strokeStyle = color
    ctx.stroke()

    if (!battle) continue
    let text = radius ? label + '範囲 ' + radius + 'm' : (bonus ? '◆ ' : '') + label
    if (chase && mark.ground && player?.kind === 'ship') {
      // A target beyond the ridge still needs a range cue in pursuit view.
      const range = Math.hypot(player.pos.x - pos.x, player.pos.y - pos.y)
      text += ' ' + (range < 1000 ? Math.round(range) + 'm' : (range / 1000).toFixed(1) + 'km')
    }
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const width = ctx.measureText(text).width + 12
    const cy = bonus ? y - ry - 14 : y + ry + 14
    if (fleetLabel(mark)) {
      if (x < width / 2 || x + width / 2 > ctx.canvas.width ||
          cy - 9 < view.top || cy + 9 > ctx.canvas.height - view.bottom) continue
      if (view.compact && x + width / 2 > ctx.canvas.width - view.radar - 6 &&
          cy - 9 < view.top + 5 + view.radar) continue
      if (occupied.some(rect => Math.abs(cy - rect.y) < 21 &&
          Math.abs(x - rect.x) < (width + rect.width) / 2 + 3)) continue
    }
    occupied.push({ x, y: cy, width })
    ctx.fillStyle = 'rgba(2,20,33,.92)'
    ctx.fillRect(x - width / 2, cy - 9, width, 18)
    ctx.fillStyle = color
    ctx.fillText(text, x, cy)
  }
  ctx.restore()
}

// Route distances are measured in world space. Use the same projection as
// the hull so the bearing also follows rotation and zoom on the battlefield.
function drawRoute(ctx: CanvasRenderingContext2D, project: Project, from: Vec3,
  points: readonly { x: number; y: number }[], battle: boolean, leaving = false, chase?: ChaseCamera) {
  ctx.save()
  const accent = leaving ? '#72f7e6' : '#98e1ff'
  const [sx, sy] = project(from.x, from.y)
  ctx.lineJoin = 'round'
  ctx.setLineDash(battle ? [10, 7] : [4, 3])
  ctx.beginPath()
  if (chase && points[0]) {
    // Leave the after deck, bridge and mast clear of the navigation line.
    const [x, y] = project(points[0].x, points[0].y)
    const dx = x - sx, dy = y - sy
    const clearance = (ctx.canvas.height - chase.horizon) * .35
    const t = Math.min(1, clearance / Math.hypot(dx * 1.9, dy))
    ctx.moveTo(sx + t * dx, sy + t * dy)
  } else ctx.moveTo(sx, sy)
  for (const point of points) ctx.lineTo(...project(point.x, point.y))
  ctx.strokeStyle = '#03243b'
  ctx.lineWidth = battle ? 4 : 3
  ctx.stroke()
  ctx.strokeStyle = accent
  ctx.lineWidth = battle ? 2 : 1.5
  ctx.stroke()
  ctx.setLineDash([])
  for (const [index, point] of points.entries()) {
    const [x, y] = project(point.x, point.y)
    const radius = (battle ? 10 : 4) * (index ? .55 : 1)
    ctx.fillStyle = '#03243b'
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    if (index) continue
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(x, y, radius * .4, 0, Math.PI * 2)
    ctx.fill()
    if (battle && !leaving) {
      const distance = Math.round(Math.hypot(from.x - point.x, from.y - point.y))
      const text = (points.length === 1 ? '進入終点' : '通過点') + ' ' + distance + 'm'
      ctx.save()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.font = 'bold 12px sans-serif'
      ctx.strokeStyle = '#03243b'
      ctx.lineWidth = 3
      const view = battleViewport(ctx.canvas.width, ctx.canvas.height)
      const nearControls = x > ctx.canvas.width - 165 && y < view.top + 95
      const baseline = nearControls || y < view.top + 35 || (chase && view.stacked) ? y + 26 : y - 17
      ctx.strokeText(text, x, baseline)
      ctx.fillText(text, x, baseline)
      ctx.restore()
    }
  }
  ctx.restore()
}
