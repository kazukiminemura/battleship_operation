import { rankPatch } from './rank-patch'
import { MissionScreen, drawMissionBackground, drawMissionPanel } from './mission-screen'
import { damageStatus } from '../simulation/damage-control'
import { fireAdvice } from '../simulation/fire-survey'
import { masteryGoal } from '../campaign/mastery'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import type { CampaignReward } from '../campaign/progress'
import type { CombatState } from '../simulation/types'
import { displayWeaponName } from '../data/weapon-names'
import { campaignStory } from '../data/campaign-story'
import { phaseFor } from '../data/campaign-phases'
import { drawAccessKeyHint, isAccessKey } from './accesskeys'
import { roundRect } from '../rendering/canvas-utils'

function lossReport(state: CombatState) {
  if (state.operation?.outcome === 'failed') return '輸送船沈没。僚艦を護衛に切り替え、敵巡洋艦を優先して攻撃しよう。'
  const player = state.entities.get('ship.player')
  const damage = player?.kind === 'ship' && damageStatus(player)
  return damage ? '自艦沈没　最終損傷　' + damage : '自艦沈没。煙幕で敵の索敵を切り、距離を取ろう。'
}

export type ResultAction = 'next' | 'retry' | 'title'

export class ResultsScreen extends MissionScreen<ResultAction> {
  private selected: ResultAction | null = null

  override detach(): void {
    super.detach()
    this.selected = null
  }

  checkClick(e: MouseEvent): ResultAction | null {
    return this.buttonAt(e)
  }

  checkKeyDown(e: KeyboardEvent, state: CombatState): ResultAction | null {
    const actions = this.availableActions(state)
    this.ensureSelected(actions)

    if (e.altKey) {
      for (const action of actions) {
        if (isAccessKey(e, accessKeyForAction(action))) {
          this.selected = action
          return action
        }
      }
      return null
    }

    if (e.code === 'KeyN' && actions.includes('next')) {
      this.selected = 'next'
      return 'next'
    }
    if (e.code === 'KeyT' && actions.includes('title')) {
      this.selected = 'title'
      return 'title'
    }
    if (e.code === 'ArrowLeft' || (e.code === 'Tab' && e.shiftKey)) {
      this.moveSelection(actions, -1)
      return null
    }
    if (e.code === 'ArrowRight' || e.code === 'Tab') {
      this.moveSelection(actions, 1)
      return null
    }
    if (e.code === 'Enter' || e.code === 'Space') {
      return this.selected
    }

    return null
  }

  render(state: CombatState, showAccessKeys = false, reward?: CampaignReward): void {
    const { ctx, canvas } = this
    const W = canvas.width
    const H = canvas.height
    const cx = W / 2
    const result = state.missionResult
    const completed = result === 'completed'
    const allClear = completed && state.stage === state.maxStage && state.stage !== 99
    const actions = this.availableActions(state)
    this.ensureSelected(actions)
    ctx.save()
    ctx.textBaseline = 'alphabetic'

    // Background
    drawMissionBackground(ctx, W, H, 0.12)

    // Result header
    const story = campaignStory[state.stage - 1]
    const phase = story && phaseFor(state.stage)
    const phaseClear = completed && phase && state.stage === phase.last
    const nextPhase = phaseClear && !allClear ? phaseFor(state.stage + 1) : undefined
    const headline = allClear ? 'ALL STAGES CLEAR' : phaseClear ? `第${phase.number}フェーズ突破`
      : completed ? 'MISSION COMPLETE' : 'MISSION FAILED'
    const headColor = phaseClear ? '#fbbf24' : completed ? '#22c55e' : '#ef4444'
    if (W < 800 || H < 550 || W < H) {
      const primary = actions[0]
      const label = primary === 'retry' ? '再挑戦' : allClear ? '次の周回へ'
        : nextPhase ? `第${nextPhase.number}フェーズ「${nextPhase.name}」へ` : '次の海域へ'
      this.drawCompact(state, headline, headColor, primary, label, reward)
      ctx.restore()
      return
    }
    ctx.textAlign = 'center'
    ctx.fillStyle = headColor
    ctx.font = `bold ${Math.round(H * 0.063)}px monospace`
    ctx.fillText(headline, cx, H * 0.082, W * 0.76)

    ctx.fillStyle = '#a4bbcd'
    ctx.font = `${Math.round(H * 0.028)}px sans-serif`
    const area = story && phase ? `${phase.name}  ·  ${story.area}  ·  ` : ''
    ctx.fillText(`STAGE ${state.stage}  ·  ${area}${state.stageName}`, cx, H * 0.13, W * 0.8)

    // Stats
    const statsY = H * (reward ? 0.16 : 0.205)
    const statsH = H * (reward?.rank ? 0.415 : 0.46)
    const leftX  = W * 0.07
    const rightX = W * 0.455
    const rightEdge = W - leftX

    this.drawStatsPanel(ctx, leftX, statsY, W * 0.365, statsH, state, H, reward?.scoreBonus)
    this.drawWeaponPanel(ctx, rightX, statsY, rightEdge - rightX, statsH, state, H, reward)
    if (reward?.rank) this.drawRank(reward.rank, H * .621, rightEdge - leftX, Math.round(H * .029))
    if (reward) this.drawRewards(ctx, leftX, H * 0.645, rightEdge - leftX, H * 0.14, reward)
    if (story) {
      ctx.textAlign = 'center'
      ctx.fillStyle = allClear ? '#fde68a' : '#bae6fd'
      ctx.font = `${Math.round(H * 0.025)}px sans-serif`
      const storyY = !reward ? 0.716 : reward.saved ? 0.834 : 0.875
      ctx.fillText(completed ? story.victory : lossReport(state), cx, H * storyY, rightEdge - leftX)
    }

    // Action buttons
    this.regions = []
    const btnY = H * (!reward ? 0.74 : !reward.saved && story ? 0.9 : 0.86)
    const btnH = H * 0.082
    const primary = actions[0]
    const label = primary === 'retry' ? (state.stage === 99 ? 'もう一度演習する' : '母港で再挑戦の準備')
      : allClear ? '母港で次の周回の準備'
      : nextPhase ? `母港へ　次は第${nextPhase.number}フェーズ「${nextPhase.name}」`
      : '母港で次の海域の準備'
    this.drawBtn(ctx, primary, W * 0.18, btnY, W * 0.40, btnH, H, label, headColor, showAccessKeys)
    this.drawBtn(ctx, 'title', W * 0.60, btnY, W * 0.22, btnH, H, 'タイトルへ', '#9eb6cc', showAccessKeys)
    ctx.restore()
  }

  private drawCompact(
    state: CombatState, headline: string, color: string, primary: ResultAction, label: string,
    reward?: CampaignReward,
  ) {
    const { ctx, canvas: { width: w, height: h } } = this
    const story = campaignStory[state.stage - 1]
    const portrait = h > w
    const margin = Math.round(w * .035)
    const width = w - margin * 2
    const bottom = h - 60
    const victory = state.missionResult === 'completed' ? story?.victory : lossReport(state)
    const rewardHeight = portrait ? 80 : 52
    const statsY = portrait ? 88 : 50
    const rewardY = bottom - 10 - (victory ? portrait ? 65 : 23 : 0)
      - (reward && !reward.saved ? 26 : 0) - (reward ? rewardHeight : 0)
    const statsHeight = rewardY - statsY - 8
    const stacked = portrait && statsHeight >= 320
    const size = stacked ? (statsHeight - 8) / 2 : statsHeight
    const fontScale = Math.min(660, Math.max(400, size * 3))
    ctx.fillStyle = color
    ctx.textAlign = 'left'
    // Reuse the compact header so a promotion never crowds the weapon rows.
    const rank = reward?.rank
    const titleY = portrait ? (rank ? 26 : 40) : (rank ? 20 : 33)
    ctx.font = rank && !portrait ? 'bold 18px sans-serif' : 'bold 22px sans-serif'
    ctx.fillText(headline, margin, titleY, width * (portrait ? 1 : .55))
    ctx.font = 'bold 15px sans-serif'
    ctx.fillStyle = '#bae6fd'
    ctx.fillText(`第${state.stage}海域　${story?.area ?? state.stageName}`, portrait ? margin : margin + width * .58,
      portrait ? titleY + 25 : titleY, width * (portrait ? 1 : .42))
    if (rank) this.drawRank(rank, portrait ? 76 : 42, width, w < 480 ? 13 : 15)

    const left = stacked ? width : width * .43
    this.drawStatsPanel(ctx, margin, statsY, left, size, state, fontScale, reward?.scoreBonus)
    this.drawWeaponPanel(ctx, stacked ? margin : margin + left + 8,
      stacked ? statsY + size + 8 : statsY, stacked ? width : width - left - 8, size, state, fontScale, reward)
    if (reward) this.drawRewards(ctx, margin, rewardY, width, rewardHeight, reward)
    if (victory) {
      ctx.fillStyle = '#bae6fd'
      ctx.font = '15px sans-serif'
      ctx.textAlign = 'center'
      const chars = portrait ? Math.ceil(victory.length / Math.min(3, Math.ceil(ctx.measureText(victory).width / width))) : victory.length
      for (let i = 0; i < victory.length; i += chars) {
        ctx.fillText(victory.slice(i, i + chars), w / 2, bottom - (portrait ? 54 : 12) + i / chars * 20, width)
      }
    }
    this.regions = []
    const btnW = (width - 10) * .64
    this.drawBtn(ctx, primary, margin, bottom, btnW, 48, 560, label, color, false)
    this.drawBtn(ctx, 'title', margin + btnW + 10, bottom, width - btnW - 10, 48, 560, 'タイトルへ', '#bae6fd', false)
  }

  private drawRank(rank: NonNullable<CampaignReward['rank']>, y: number, width: number, size: number) {
    const title = rank.promoted ? `昇進！ ${rank.name}` : `階級 ${rank.name}`
    const goal = rank.next ? `${rank.next}まであと${rank.remaining.toLocaleString('ja-JP')}点` : '最高位'
    this.ctx.textAlign = 'center'
    this.ctx.fillStyle = rank.promoted ? '#ffda75' : '#b5e5ff'
    this.ctx.font = `bold ${size}px sans-serif`
    const text = `${title}　累計 ${rank.total.toLocaleString('ja-JP')}点　${goal}`
    const badge = Math.round(size * 1.65)
    const span = Math.min(width - badge - 6, this.ctx.measureText(text).width)
    this.ctx.drawImage(rankPatch(rank.index), (this.canvas.width - span - badge - 6) / 2, y - size * 1.2, badge, badge)
    this.ctx.fillText(text, (this.canvas.width + badge + 6) / 2, y, span)
  }

  private drawRewards(
    ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, reward: CampaignReward,
  ): void {
    ctx.fillStyle = '#102a40'
    ctx.strokeStyle = '#37637c'
    roundRect(ctx, x, y, w, h, 12)
    ctx.fill()
    ctx.stroke()
    ctx.textAlign = 'center'
    const cells = [
      [0.19, reward.bonus === undefined ? '獲得資金' : reward.bonus ? '追加 +' + reward.bonus + ' 込' : '追加報酬なし', `+${reward.credits.toLocaleString('ja-JP')}`, '#ffda75'],
      [0.19, '保有資金', reward.balance.toLocaleString('ja-JP'), '#f1f5f9'],
      [0.34, 'レア装備', reward.drop ?? 'なし', reward.drop ? '#65edc4' : '#a4bbcd'],
      [0.28, w < 550 ? (reward.newRecord ? '新記録' : '最高点') : reward.newRecord ? '海域最高スコア更新！' : '海域最高スコア（更新なし）',
        reward.best.toLocaleString('ja-JP'), reward.newRecord ? '#ffda75' : '#7dd3fc'],
    ] as const
    const panelHeight = h
    const { grant = 0, allowance = 0 } = reward.rank ?? {}
    const report = [reward.report, allowance > 0 && `勝利手当 +${allowance.toLocaleString('ja-JP')}`,
      grant > 0 && `祝金 +${grant.toLocaleString('ja-JP')}`].filter(Boolean).join('　')
    if (report) {
      const line = Math.max(15, Math.round(h * .24))
      h -= line
      ctx.fillStyle = '#89efd9'
      ctx.font = 'bold ' + Math.min(16, line - 3) + 'px sans-serif'
      ctx.fillText(report, x + w / 2, y + panelHeight - 4, w * .95)
    }
    let left = x
    for (const [fraction, label, value, color] of cells) {
      const width = w * fraction
      const center = left + width / 2
      if (left > x) {
        ctx.fillStyle = '#37637c'
        ctx.fillRect(left, y + h * 0.18, 1, h * 0.64)
      }
      ctx.fillStyle = '#bed1e0'
      ctx.font = `${Math.max(12, Math.round(h * 0.16))}px sans-serif`
      ctx.fillText(label, center, y + h * 0.36, width * 0.92)
      ctx.fillStyle = color
      ctx.font = `bold ${Math.max(14, Math.round(h * 0.21))}px sans-serif`
      ctx.fillText(value, center, y + h * 0.77, width * 0.91)
      left += width
    }
    if (!reward.saved) {
      ctx.fillStyle = '#ffaf83'
      ctx.font = `bold ${Math.max(12, Math.round(h * 0.17))}px sans-serif`
      ctx.fillText('保存できませんでした。再読み込みすると今回の戦果が失われます。', x + w / 2, y + panelHeight + Math.min(19, panelHeight * .34), w)
    }
  }

  private drawStatsPanel(
    ctx: CanvasRenderingContext2D,
    x: number, y: number, w: number, h: number,
    state: CombatState, H: number, bonus?: CampaignReward['scoreBonus'],
  ): void {
    drawMissionPanel(ctx, x, y, w, h)

    ctx.textAlign = 'left'
    ctx.fillStyle = '#c2d6e8'
    ctx.font = `${Math.round(H * 0.028)}px sans-serif`
    const score = state.rush?.score ?? 0
    const summary = bonus ? `昇進スコア +${(score + bonus.mission + bonus.firstClear).toLocaleString('ja-JP')}点` : '戦果サマリー'
    ctx.fillText(summary, x + w * 0.08, y + h * 0.115, w * .84)
    divider(ctx, x + w * 0.06, y + h * 0.165, w * 0.88)

    const { metrics: m, rush } = state
    const player = state.entities.get('ship.player')
    const hits = player?.kind === 'ship' ? player.directHits : undefined
    const worst = Object.entries(hits ?? {}).sort((a, b) => b[1] - a[1])[0]
    const ticks = m.durationTicks
    const totalSec = Math.floor(ticks / TICKS_PER_SECOND)
    const mins = Math.floor(totalSec / 60)
    const secs = totalSec % 60
    const duration = `${mins}分 ${String(secs).padStart(2, '0')}秒`

    const totalShots = Object.values(m.shotCountByWeapon).reduce((a, b) => a + b, 0)
    const totalHits  = Object.values(m.hitCountByWeapon).reduce((a, b) => a + b, 0)
    const hitRate = totalShots > 0 ? Math.round(totalHits / totalShots * 100) : 0

    const rows: [string, string, string][] = [
      ['戦闘スコア', score.toLocaleString('ja-JP'), '#ffda75'],
      ['最大連続撃破', String(rush?.best ?? 0), '#ffda75'],
      ['撃破数',   `${m.enemiesDestroyed} 隻`,  '#22c55e'],
      ['作戦時間', duration,                      '#7dd3fc'],
      [worst ? '被害計・最多' + worst[0] : '被弾ダメージ', `${Math.round(m.playerDamageTaken)}`, '#f97316'],
      ['弾薬消費', `${m.playerAmmoSpent} 発`,    '#a78bfa'],
      ['総命中率', `${hitRate}%`,                '#38bdf8'],
    ]

    if (bonus) {
      rows.splice(1, 0, ['任務達成', '+' + bonus.mission.toLocaleString('ja-JP'), '#65edc4'])
      if (bonus.firstClear) rows.splice(2, 0, ['初突破', '+' + bonus.firstClear.toLocaleString('ja-JP'), '#65edc4'])
    }
    const rowH = h * .77 / rows.length
    for (let i = 0; i < rows.length; i++) {
      const [label, value, color] = rows[i]!
      const ry = y + h * 0.235 + i * rowH
      ctx.textAlign = 'left'
      ctx.fillStyle = '#a4bbcd'
      ctx.font = `${Math.round(Math.min(H * .026, rowH * .84))}px sans-serif`
      ctx.fillText(label, x + w * 0.08, ry, w * 0.43)
      ctx.textAlign = 'right'
      ctx.fillStyle = color
      ctx.font = `bold ${Math.round(Math.min(H * .030, rowH * .9))}px monospace`
      ctx.fillText(value, x + w * 0.92, ry, w * 0.39)
    }
  }

  private drawWeaponPanel(
    ctx: CanvasRenderingContext2D,
    x: number, y: number, w: number, h: number,
    state: CombatState, H: number, reward?: CampaignReward,
  ): void {
    const m = state.metrics
    drawMissionPanel(ctx, x, y, w, h)

    ctx.textAlign = 'left'
    ctx.fillStyle = '#c2d6e8'
    ctx.font = `${Math.round(H * 0.028)}px sans-serif`
    ctx.fillText('兵装別戦果', x + w * 0.06, y + h * 0.115, w * .26)
    if (reward?.mastery !== undefined) {
      ctx.textAlign = 'right'
      ctx.font = `bold ${Math.round(H * .021)}px sans-serif`
      ctx.fillStyle = reward.mastery ? '#ffda75' : '#bbccdc'
      const grade = reward.mastery ? '特別功績 +' + reward.mastery : '未達'
      ctx.fillText(grade + '　' + masteryGoal(state.stage), x + w * .94, y + h * .115, w * .60)
    }
    divider(ctx, x + w * 0.06, y + h * 0.165, w * 0.88)
    const advice = fireAdvice(state)
    if (advice) {
      ctx.textAlign = 'center'
      ctx.font = `${Math.round(H * .023)}px sans-serif`
      ctx.fillStyle = '#7dd3fc'
      ctx.fillText(advice, x + w / 2, y + h * .94, w * .90)
    }

    const weaponIds = Object.keys(m.shotCountByWeapon).sort((a, b) => (m.damageByWeapon[b] ?? 0) - (m.damageByWeapon[a] ?? 0))
    if (weaponIds.length === 0) {
      ctx.textAlign = 'center'
      ctx.fillStyle = '#a4bbcd'
      ctx.font = `${Math.round(H * 0.026)}px sans-serif`
      ctx.fillText('データなし', x + w / 2, y + h * 0.5)
      return
    }

    const maxRows = Math.min(weaponIds.length, 5)
    const rowH = h * ((advice ? 0.57 : 0.70) / maxRows)
    const colShots = x + w * 0.52
    const colHits  = x + w * 0.68
    const colDmg   = x + w * 0.86

    ctx.textAlign = 'center'
    ctx.fillStyle = '#a4bbcd'
    ctx.font = `${Math.round(H * 0.022)}px sans-serif`
    ctx.fillText('発数', colShots, y + h * 0.25, w * 0.14)
    ctx.fillText('命中', colHits,  y + h * 0.25, w * 0.14)
    ctx.fillText('ダメージ', colDmg, y + h * 0.25, w * 0.18)

    for (let i = 0; i < maxRows; i++) {
      const wid = weaponIds[i]!
      const shots  = m.shotCountByWeapon[wid] ?? 0
      const hits   = m.hitCountByWeapon[wid]  ?? 0
      const damage = Math.round(m.damageByWeapon[wid] ?? 0)
      const label  = wid === 'aa' ? '高角砲・機銃' : displayWeaponName(wid)

      const ry = y + h * 0.355 + i * rowH

      ctx.textAlign = 'left'
      ctx.fillStyle = '#a4bbcd'
      ctx.font = `${Math.round(H * 0.026)}px sans-serif`
      ctx.fillText(fitText(ctx, label, w * 0.36), x + w * 0.06, ry)

      ctx.textAlign = 'center'
      ctx.fillStyle = '#94a3b8'
      ctx.font = `${Math.round(H * 0.026)}px monospace`
      ctx.fillText(String(shots),  colShots, ry, w * 0.14)
      ctx.fillStyle = hits > 0 ? '#38bdf8' : '#8196ab'
      ctx.fillText(String(hits),   colHits,  ry, w * 0.14)
      ctx.fillStyle = damage > 0 ? '#f97316' : '#8196ab'
      ctx.fillText(String(damage), colDmg,   ry, w * 0.18)
    }
  }

  private drawBtn(
    ctx: CanvasRenderingContext2D,
    id: ResultAction,
    x: number, y: number, w: number, h: number,
    H: number,
    label: string,
    accentColor: string,
    showAccessKeys: boolean,
  ): void {
    const active = this.hovered === id || this.selected === id
    ctx.fillStyle = active ? `${accentColor}30` : 'rgba(10,24,46,0.88)'
    roundRect(ctx, x, y, w, h, 10)
    ctx.fill()
    ctx.strokeStyle = active ? accentColor : '#1e3a5f'
    ctx.lineWidth = active ? 2 : 1
    roundRect(ctx, x, y, w, h, 10)
    ctx.stroke()
    ctx.fillStyle = active ? '#ffffff' : accentColor
    ctx.textAlign = 'center'
    ctx.font = `bold ${Math.round(H * 0.030)}px sans-serif`
    ctx.fillText(label, x + w / 2, y + h * 0.64, w * 0.9)
    if (showAccessKeys) {
      const right = id === 'title'
      drawAccessKeyHint(ctx, accessKeyForAction(id), right ? x + w + 6 : x - 6, y + h / 2 - 10, right ? 'left' : 'right')
    }
    this.regions.push({ id, x, y, w, h })
  }

  private availableActions(state: CombatState): ['next' | 'retry', 'title'] {
    return [state.missionResult === 'completed' && state.stage !== 99 ? 'next' : 'retry', 'title']
  }

  private ensureSelected(actions: ResultAction[]): void {
    if (actions.length === 0) {
      this.selected = null
    } else if (!this.selected || !actions.includes(this.selected)) {
      this.selected = actions[0]!
    }
  }

  private moveSelection(actions: ResultAction[], direction: -1 | 1): void {
    this.ensureSelected(actions)
    const current = Math.max(0, actions.indexOf(this.selected!))
    const next = (current + direction + actions.length) % actions.length
    this.selected = actions[next]!
  }
}

function accessKeyForAction(action: ResultAction): string {
  if (action === 'next' || action === 'retry') return 'SPACE'
  return 'T'
}

function divider(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  ctx.strokeStyle = 'rgba(56,189,248,0.12)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + w, y)
  ctx.stroke()
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let t = text
  while (t.length > 0 && ctx.measureText(`${t}...`).width > maxWidth) t = t.slice(0, -1)
  return t.length > 0 ? `${t}...` : '...'
}
