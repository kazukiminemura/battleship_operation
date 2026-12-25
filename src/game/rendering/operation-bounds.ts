import { RECOVERY_RANGE } from '../simulation/bonus-mission'
import { FLAGSHIP_ID } from '../simulation/mission'
import { operationRadius, operationTarget } from '../simulation/operations'
import type { CombatState, Vec3 } from '../simulation/types'

type Surface = 'battle' | 'briefing' | 'map' | 'radar'
type Project = (x: number, y: number) => [number, number]
type Marker = { pos: Vec3; label: string; radius?: number; bonus?: boolean }
const areas = { recon: '偵察', withdraw: '退避', defend: '防衛' }

// An objective with a radius has an exact distance check. Other targets get
// corner brackets only, so they cannot be mistaken for a capture area.
export function operationBounds(state: CombatState, surface: Surface, radarShips?: ReadonlySet<string>): Marker[] {
  const player = state.entities.get('ship.player')
  if (state.stage >= 90 || state.missionResult !== 'none' || player?.kind !== 'ship') return []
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
        marks.push({ pos: e.pos, label: site === 'command' ? '司令部' : '飛行場' })
      }
    }
  }

  // Briefing shows the published deployment. In combat never point to a
  // hidden ship or follow a lost contact. Radar contacts use their own sweep.
  const showFacility = surface !== 'radar' && !marks.length && state.facilityGoal
  let facility: Vec3 | undefined
  let nearest = Infinity
  for (const e of state.entities.values()) {
    if ((e.kind !== 'ship' && e.kind !== 'building') || e.destroyed || e.team !== 'enemy') continue
    if (surface !== 'briefing' && !state.detectedByPlayer.has(e.id)) continue
    if (e.kind === 'building') {
      if (!showFacility) continue
      const distance = Math.hypot(player.pos.x - e.pos.x, player.pos.y - e.pos.y)
      if (distance < nearest) { nearest = distance; facility = e.pos }
      continue
    }
    if (surface === 'radar' && !radarShips?.has(e.id)) continue
    const flagship = e.id === FLAGSHIP_ID
    const intercept = task?.kind === 'intercept'
    if (state.flagshipGoal && !flagship && !intercept) continue
    const label = flagship ? (state.flagshipGoal ? '旗艦' : '決戦') : intercept ? '迎撃' : '撃沈目標'
    marks.push({ pos: e.pos, label, bonus: intercept })
  }
  if (facility) marks.push({ pos: facility, label: '施設' })
  if (task?.target) {
    if (task.kind === 'recover') marks.push({ pos: task.target, label: '回収', bonus: true, radius: RECOVERY_RANGE })
    else marks.push({ pos: task.target, label: task.kind === 'fuel' ? '燃料庫' : '滑走路', bonus: true })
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

export function drawOperationBounds(ctx: CanvasRenderingContext2D, state: CombatState, project: Project, surface: Surface, radarShips?: ReadonlySet<string>) {
  const battle = surface === 'battle'
  const small = surface === 'map' || surface === 'radar'
  const marks = operationBounds(state, surface, radarShips)
  if (!marks.length) return
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.setLineDash([])
  for (const mark of marks) {
    const { pos, radius, bonus, label } = mark
    const [x, y] = project(pos.x, pos.y)
    const color = bonus ? '#ffda68' : '#72f7e6'
    const size = battle ? (bonus ? 27 : 20) : small ? (bonus ? 9 : 6) : 11
    const [rx, ry] = radius ? projectedRadii(project, pos, radius) : [size, battle ? size * .72 : size]
    if (battle && (x + rx + 70 < 0 || x - rx - 70 > ctx.canvas.width ||
      y + ry + 24 < 0 || y - ry - 24 > ctx.canvas.height)) continue
    ctx.beginPath()
    if (radius) {
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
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
    const text = radius ? label + '範囲 ' + radius + 'm' : (bonus ? '◆ ' : '') + label
    ctx.font = 'bold 12px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const width = ctx.measureText(text).width + 12
    const cy = bonus ? y - ry - 14 : y + ry + 14
    ctx.fillStyle = 'rgba(2,20,33,.92)'
    ctx.fillRect(x - width / 2, cy - 9, width, 18)
    ctx.fillStyle = color
    ctx.fillText(text, x, cy)
  }
  ctx.restore()
}
