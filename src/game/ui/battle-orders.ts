import { battleViewport } from '../rendering/battle-viewport'
import { FLAGSHIP_ID } from '../simulation/mission'
import { superweaponMode } from '../simulation/superweapon'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import type { CombatState } from '../simulation/types'
import type { ClickRegion } from './hud'

const modes = {
  dash: '高速突撃', recover: '減速離脱', launch: '艦載機発進可', grounded: '飛行甲板破壊',
  missile: '重装甲・誘導弾', gun: '主砲速射', torpedo: '接近雷撃',
}
const tasks = { recover: '◆に接近・暗号回収', intercept: '敵艦撃沈', fuel: '燃料庫破壊', airfield: '滑走路破壊' }

export function drawOrders(ctx: CanvasRenderingContext2D, state: CombatState, regions: ClickRegion[], guidance?: string, bossDirection?: string) {
  const { width, height } = ctx.canvas
  const { compact, stacked, radar } = battleViewport(width, height)
  const narrow = stacked && width < 460
  const w = narrow ? Math.min(300, width - radar - 16) : compact ? Math.min(330, width - radar - 176) : 342
  const x = narrow ? 6 : compact ? 162 + (width - radar - 176 - w) / 2 : (width - w) / 2
  // BattleSequence reserves y=139..165 for the campaign objective on desktop.
  let y = narrow ? 125 : compact ? 56 : state.stage === 99 ? 141 : 167
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 12px sans-serif'
  function line(label: string, color: string, background = 'rgba(3,17,29,.88)') {
    ctx.fillStyle = background
    ctx.fillRect(x, y, w, 21)
    ctx.fillStyle = color
    ctx.fillRect(x, y, 3, 21)
    ctx.fillText(label, x + w / 2, y + 11, w - 10)
    regions.push({ id: 'orders', x, y, w, h: 21 })
    y += 22
  }

  if (bossDirection) {
    line('■ ボス出現　' + bossDirection, '#fff0ab', '#891b3d')
  }
  if (guidance) line(guidance, '#ffb5a6')
  if (state.stage >= 90) {
    ctx.restore()
    return
  }
  const boss = state.entities.get(FLAGSHIP_ID)
  if (boss?.kind === 'ship' && boss.superweapon && !boss.destroyed) {
    const ratio = boss.hp / boss.maxHp
    const mode = superweaponMode(state.stage, ratio, state.tick)
    const hp = bossDirection ? '' : ' ' + Math.ceil(100 * ratio) + '%'
    if (mode) line('超兵器「' + boss.superweapon + '」' + hp + '　' + modes[mode], '#ffac8e')
  }
  const task = state.bonus
  if (task) {
    const time = Math.ceil((task.deadline - state.tick) / TICKS_PER_SECOND)
    const count = task.required > 1 ? ' ' + task.progress + '/' + task.required : ''
    const status = task.status === 'complete' ? '達成・勝利で +' + task.reward
      : task.status === 'expired' ? '時間切れ' : count + '　' + time + '秒　+' + task.reward
    line('追加　' + tasks[task.kind] + ' ' + status, task.status === 'expired' ? '#b8c6cc' : '#ffdf87')
  }
  const escorts = []
  for (let i = 1; i <= 3; i++) {
    const ship = state.entities.get('ship.escort.' + i)
    if (ship?.kind !== 'ship') continue
    const role = ship.weapons.some(w => w.type === 'aa') ? '防空' : ship.weapons.some(w => w.type === 'torpedo') ? '雷撃' : '護衛'
    escorts.push(role + i + ' ' + (ship.destroyed ? '沈没' : Math.ceil(ship.hp / ship.maxHp * 100) + '%'))
  }
  if (escorts.length) line(escorts.join('　'), '#8deada')
  ctx.restore()
}

export function plotOrders(ctx: CanvasRenderingContext2D, state: CombatState, project: (x: number, y: number) => [number, number]) {
  ctx.save()
  ctx.fillStyle = '#87fff3'
  for (let i = 1; i <= 3; i++) {
    const escort = state.entities.get('ship.escort.' + i)
    if (escort?.kind !== 'ship' || escort.destroyed) continue
    const [x, y] = project(escort.pos.x, escort.pos.y)
    ctx.fillRect(x - 2, y - 2, 4, 4)
  }
  const target = state.bonus?.target
  if (target && state.bonus?.status === 'active') {
    const [x, y] = project(target.x, target.y)
    ctx.translate(x, y)
    ctx.rotate(Math.PI / 4)
    ctx.strokeStyle = '#ffe678'
    ctx.lineWidth = 2
    ctx.strokeRect(-4, -4, 8, 8)
  }
  ctx.restore()
}
