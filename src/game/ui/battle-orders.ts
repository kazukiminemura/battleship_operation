import { isSubmerged } from '../simulation/enemy-tactics'
import { EXTRACTION_RADIUS } from '../simulation/extraction'
import { openingOrders } from '../data/enemy-formation'
import { ordersTop } from './rush-hud'
import { damageStatus } from '../simulation/damage-control'
import { operationBrief, operationStatus, operationTarget } from '../simulation/operations'
import { battleViewport, hudLayout } from '../rendering/battle-viewport'
import { FLAGSHIP_ID, flagshipSunk, missionProgress } from '../simulation/mission'
import { superweaponMode } from '../simulation/superweapon'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import type { CombatState } from '../simulation/types'
import type { ClickRegion } from './hud'
import { approachLabels } from './approach-labels'
import { stations } from '../simulation/escort-formation'

const modes = {
  dash: '高速突撃', recover: '減速離脱', launch: '艦載機発進可', grounded: '飛行甲板破壊',
  missile: '重装甲・誘導弾', gun: '主砲速射', torpedo: '接近雷撃',
}
const tasks = { recover: '回収範囲に進入・暗号回収', intercept: '敵艦撃沈', fuel: '燃料庫破壊', airfield: '滑走路破壊' }

export function missionObjective(state: CombatState) {
  if (state.extraction) {
    if (state.missionResult === 'completed') return '海域離脱完了'
    if (state.missionResult === 'failed') return '海域離脱失敗'
    return '目標達成・海域離脱'
  }
  if (state.entryPath?.length && state.missionResult === 'none') {
    return '任務開始前　進入中・' + approachLabels[state.approachRoute ?? 'standard']
  }
  const objective = operationStatus(state) || operationBrief(state.stage)
  if (objective) return objective
  const p = missionProgress(state)
  if (state.opening === 'submarines') {
    const diving = isSubmerged({ templateId: 'hull.enemy.submarine' }, state)
    return `潜水艦撃破　${p.sunk} / ${p.ships}　${diving ? '潜航中' : '浮上中'}`
  }
  if (state.opening) return openingOrders[state.opening] + '   ' + p.sunk + ' / ' + p.ships
  return state.flagshipGoal
    ? `敵旗艦撃沈   ${flagshipSunk(state) ? 1 : 0} / 1`
    : state.facilityGoal
      ? `施設破壊 ${p.percent}% / ${state.facilityGoal}%   または   撃沈 ${p.sunk} / ${p.ships}`
      : `敵艦撃沈   ${p.sunk} / ${p.ships}`
}

export function drawOrders(ctx: CanvasRenderingContext2D, state: CombatState, regions: ClickRegion[], guidance?: string, bossDirection?: string, torpedo?: string, missile?: string) {
  const { width, height } = hudLayout(ctx.canvas)
  const { compact, radar, bottom } = battleViewport(width, height)
  const rush = regions.find(r => r.id === 'command:rush')
  const x = compact ? 6 : 12
  const w = compact ? Math.min(224, width - radar - 16) : rush?.w ?? 240
  // Compact controls reserve the top left for zoom and the debug FPS counter.
  const chainHeight = state.rush?.chain ? 37 : 0
  let y = compact ? (state.stage === 99 ? 125 : 107)
    : ordersTop + chainHeight
  const row = compact ? 19 : 23
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 12px sans-serif'
  function line(label: string, color: string, background = 'rgba(3,17,29,.88)') {
    ctx.fillStyle = background
    ctx.fillRect(x, y, w, row - 1)
    ctx.fillStyle = color
    ctx.fillRect(x, y, 3, row - 1)
    ctx.fillText(label, x + 10, y + row / 2, w - 16)
    regions.push({ id: 'orders', x, y, w, h: row })
    y += row
  }

  if (state.stage !== 99) {
    ctx.font = 'bold 13px sans-serif'
    line(missionObjective(state), '#f8de91', 'rgba(3,19,28,.96)')
    ctx.font = 'bold 12px sans-serif'
  }
  const player = state.entities.get('ship.player')
  if (player?.kind === 'ship') {
    if (missile) line('⚠ ミサイル接近　' + missile, '#fff4a1', '#88222b')
    if (torpedo) line('⚠ 魚雷接近　' + torpedo, '#fff4a1', '#88222b')
    if (player.systems?.barrier) line('防壁　' + Math.ceil(player.barrier ?? 0) + ' / ' + player.systems.barrier, '#8aebff')
    const damage = damageStatus(player)
    if (damage) line('応急　' + damage, '#ffecba', '#8a3122')
  }
  if (state.entryPath?.length && state.missionResult === 'none') {
    if (guidance) line(guidance, '#98e1ff')
    line('終点400m内か敵艦4km内で開始', '#cde9f9')
    ctx.restore()
    return
  }
  if (state.extraction) {
    if (state.missionResult === 'none') {
      if (guidance) line(guidance, '#80fff0')
      const helm = player?.kind === 'ship' && player.autoPilot ? '自動航行中' : '手動操艦'
      line(`${helm}　離脱地点の${EXTRACTION_RADIUS}m以内へ`, '#cde9f9')
    }
    ctx.restore()
    return
  }
  if (bossDirection) {
    line('■ ボス出現　' + bossDirection, '#fff0ab', '#891b3d')
  }
  if (guidance) line(guidance, operationTarget(state) ? '#80fff0' : '#ffb5a6')
  if (state.stage >= 90) {
    ctx.restore()
    return
  }
  const boss = state.entities.get(FLAGSHIP_ID)
  if (boss?.kind === 'ship' && boss.superweapon && !boss.destroyed) {
    const ratio = boss.hp / boss.maxHp
    const mode = superweaponMode(state.stage, ratio, state.tick - (state.engagementTick ?? 0), boss.brokenSection)
    const hp = bossDirection ? '' : ' ' + Math.ceil(100 * ratio) + '%'
    if (boss.brokenSection && mode !== 'grounded') line(boss.brokenSection + '破壊', '#80fff0')
    if (mode) line('超兵器「' + boss.superweapon + '」' + hp + '　' + (state.stage === 20 ? '砲撃戦' : modes[mode]), '#ffac8e')
  }
  const task = state.bonus
  if (task) {
    const time = Math.ceil((task.deadline - state.tick) / TICKS_PER_SECOND)
    const count = task.required > 1 ? ' ' + task.progress + '/' + task.required : ''
    const status = task.status === 'complete' ? '達成・勝利で +' + task.reward
      : task.status === 'expired' ? '時間切れ' : count + '　' + time + '秒　+' + task.reward
    line('追加　' + tasks[task.kind] + ' ' + status, task.status === 'expired' ? '#b8c6cc' : '#ffdf87')
  }
  const escorts: string[] = []
  let alive = 0
  let selected = ''
  for (const [index, { id }] of stations.entries()) {
    const ship = state.entities.get(id)
    if (ship?.kind !== 'ship') continue
    const role = ship.weapons.some(w => w.type === 'aa') ? '防空' : ship.weapons.some(w => w.type === 'torpedo') ? '雷撃' : '護衛'
    const label = role + (index + 1) + ' ' + (ship.destroyed ? '沈没' : Math.ceil(ship.hp / ship.maxHp * 100) + '%')
    escorts.push(label)
    if (!ship.destroyed) {
      alive++
      if (state.selectedEscort === id) selected = label
    }
  }
  if (escorts.length) {
    // Keep each row readable and leave the helm controls unobstructed on short screens.
    const limit = regions.reduce((edge, region) => {
      if (region.id === 'command:speed.up') return Math.min(edge, region.y - 4)
      if (region.id === 'gallery-status' || region.id === 'subtitle') return Math.min(edge, region.y)
      return edge
    }, height - bottom)
    const space = limit - y
    if (space >= Math.ceil(escorts.length / 3) * row) {
      for (let i = 0; i < escorts.length; i += 3) line(escorts.slice(i, i + 3).join('　'), '#8deada')
    } else if (space >= row) {
      line(`僚艦 生存 ${alive}/${escorts.length}　${selected}`, '#8deada')
    }
  }
  ctx.restore()
}

export function plotOrders(ctx: CanvasRenderingContext2D, state: CombatState, project: (x: number, y: number) => [number, number]) {
  ctx.save()
  ctx.fillStyle = '#87fff3'
  for (const { id } of stations) {
    const escort = state.entities.get(id)
    if (escort?.kind !== 'ship' || escort.destroyed) continue
    const [x, y] = project(escort.pos.x, escort.pos.y)
    ctx.fillRect(x - 2, y - 2, 4, 4)
  }
  const target = state.bonus?.target
  if (!state.extraction && target && state.bonus?.status === 'active') {
    const [x, y] = project(target.x, target.y)
    ctx.translate(x, y)
    ctx.rotate(Math.PI / 4)
    ctx.strokeStyle = '#ffe678'
    ctx.lineWidth = 2
    ctx.strokeRect(-4, -4, 8, 8)
  }
  ctx.restore()
}
