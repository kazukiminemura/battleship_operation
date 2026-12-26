import { approachLabels } from './approach-labels'
import { masteryGoal } from '../campaign/mastery'
import { fortifiedCruisers } from '../campaign/balance'
import { operationBrief } from '../simulation/operations'
import { FIRST_AIR_STAGE } from '../data/coastal-battery'
import { enemyRoster, fleetLines } from './enemy-roster'
import { openingBrief } from '../data/enemy-formation'
import { portSites } from '../data/port'
import { HAYATE_ID, HAYATE_HULL } from '../data/hayate'
import { OperationChart } from './operation-chart'
import { campaignStory } from '../data/campaign-story'
import { phaseFor } from '../data/campaign-phases'
import type { StageDefinition, WeaponTemplate } from '../data/masterdata'
import type { PlayerShipType } from '../data/masterdata'
import { drawAccessKeyHint, isAccessKey } from './accesskeys'
import { roundRect } from '../rendering/canvas-utils'

const SORTIE_KEY = 'SPACE'

type BtnId = 'sortie' | 'chart' | 'weapon' | 'design' | 'port'

interface Region { id: BtnId; x: number; y: number; w: number; h: number }

const SHIP_NAME: Record<PlayerShipType, string> = {
  destroyer: '駆逐艦',
  cruiser: '巡洋艦',
  battleship: '戦艦',
}

interface BriefingCopy {
  title: string
  commander: string
  objective: string
  intel: string[]
  tactics: string[]
}

export class StageIntroScreen {
  private chart = new OperationChart()
  private expanded = false

  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private regions: Region[] = []
  private hovered: BtnId | null = null
  private onMoveRef: (e: MouseEvent) => void

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.onMoveRef = (e) => this.onMouseMove(e)
  }

  attach(): void {
    this.canvas.addEventListener('mousemove', this.onMoveRef)
  }

  detach(): void {
    this.canvas.removeEventListener('mousemove', this.onMoveRef)
    this.hovered = null
    this.expanded = false
    this.chart.reset()
  }

  private select(id: BtnId): BtnId {
    if (id === 'chart') this.expanded = !this.expanded
    if (id === 'weapon') this.chart.nextWeapon()
    return id
  }

  checkClick(e: MouseEvent): BtnId | null {
    const rect = this.canvas.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    for (const r of this.regions) {
      if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return this.select(r.id)
    }
    return null
  }

  checkKeyDown(e: KeyboardEvent): BtnId | null {
    if (!e.altKey && !e.repeat) {
      if (e.code === 'KeyM' || (this.expanded && e.code === 'Escape')) return this.select('chart')
      if (e.code === 'Escape') return 'port'
      if (this.expanded && e.code === 'KeyB') return 'design'
      if (this.expanded && e.code === 'KeyR') return this.select('weapon')
    }
    const matched = e.altKey ? isAccessKey(e, SORTIE_KEY) : (e.code === 'Enter' || e.code === 'Space')
    return matched && !this.expanded ? 'sortie' : null
  }

  private onMouseMove(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    this.hovered = null
    for (const r of this.regions) {
      if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
        this.hovered = r.id; break
      }
    }
  }

  render(stage: StageDefinition, shipType: PlayerShipType, showAccessKeys = false, loadout: WeaponTemplate[] = [], templateId?: string): void {
    const shipName = templateId === HAYATE_ID ? HAYATE_HULL.name : SHIP_NAME[shipType]
    const { ctx, canvas } = this
    const W = canvas.width
    const H = canvas.height
    const briefing = makeBriefing(stage, shipType)

    const bg = ctx.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#020d1a')
    bg.addColorStop(1, '#051e38')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)

    ctx.strokeStyle = 'rgba(30,80,130,0.15)'
    ctx.lineWidth = 1
    for (let y = 60; y < H; y += 40) {
      ctx.beginPath()
      for (let x = 0; x <= W; x += 8) {
        const wy = y + Math.sin(x * 0.018) * 4
        if (x === 0) ctx.moveTo(x, wy)
        else ctx.lineTo(x, wy)
      }
      ctx.stroke()
    }

    const phase = phaseFor(stage.stage)
    const isBoss = stage.stage === phase.last
    const cx = W / 2

    if (W < 800 || H < 550 || W < H) {
      this.drawCompact(stage, shipName, briefing, loadout)
      return
    }

    if (this.expanded) {
      this.chart.renderExpanded(ctx, stage, loadout)
      this.regions = [
        { id: 'chart', x: W * .65, y: H * .85, w: W * .31, h: H * .08 },
        { id: 'design', x: W * .65, y: H * .75, w: W * .31, h: H * .08 },
        { id: 'weapon', x: W * .65, y: H * .43, w: W * .31, h: H * .19 },
      ]
      return
    }

    // Header
    ctx.textAlign = 'center'
    ctx.fillStyle = isBoss ? '#fbbf24' : '#99b6cd'
    ctx.font = `${Math.round(H * 0.025)}px monospace`
    ctx.fillText(`第${phase.number}フェーズ　${phase.name}  /  STAGE ${stage.stage}  /  ${campaignStory[stage.stage - 1]!.area}`, cx, H * 0.072, W * .72)

    ctx.fillStyle = isBoss ? '#fde68a' : '#7dd3fc'
    ctx.font = `bold ${Math.round(H * 0.062)}px sans-serif`
    ctx.fillText(stage.name, cx, H * 0.145, W * .90)

    if (isBoss) {
      ctx.fillStyle = '#ef4444'
      ctx.font = `bold ${Math.round(H * 0.027)}px sans-serif`
      ctx.fillText('BOSS STAGE', cx, H * 0.195)
    }

    const divY = H * (isBoss ? 0.225 : 0.205)
    ctx.strokeStyle = 'rgba(56,189,248,0.25)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(W * 0.15, divY)
    ctx.lineTo(W * 0.85, divY)
    ctx.stroke()

    // Briefing panels
    const panelY = divY + H * 0.035
    const panelH = H * 0.50
    const gap = W * 0.024
    const leftX = W * 0.045
    const leftW = W * 0.38
    const midX = leftX + leftW + gap
    const midW = W * 0.18
    const rightX = midX + midW + gap
    const rightW = W - rightX - W * 0.045

    this.drawPanel(ctx, leftX, panelY, leftW, panelH, '司令部通達')
    ctx.textAlign = 'left'
    ctx.fillStyle = isBoss ? '#fde68a' : '#bae6fd'
    ctx.font = `bold ${Math.round(H * 0.030)}px sans-serif`
    ctx.fillText(briefing.title, leftX + leftW * 0.08, panelY + panelH * 0.28, leftW * .85)
    ctx.fillStyle = '#cbd5e1'
    ctx.font = `${Math.round(H * 0.023)}px sans-serif`
    wrapText(ctx, briefing.commander, leftX + leftW * 0.08, panelY + panelH * 0.39, leftW * 0.84, H * 0.036, 5)

    ctx.fillStyle = '#38bdf8'
    ctx.font = `bold ${Math.round(H * 0.024)}px sans-serif`
    ctx.fillText('任務目的', leftX + leftW * 0.08, panelY + panelH * 0.73)
    ctx.fillStyle = '#e2e8f0'
    ctx.font = `${Math.round(H * 0.023)}px sans-serif`
    wrapText(ctx, briefing.objective, leftX + leftW * 0.08, panelY + panelH * 0.82, leftW * 0.84, H * 0.034, 2)

    ctx.fillStyle = '#83ead2'
    ctx.font = 'bold ' + Math.round(H * .020) + 'px sans-serif'
    ctx.fillText('特別功績　' + masteryGoal(stage.stage), leftX + leftW * .08, panelY + panelH * .96, leftW * .84)

    this.drawPanel(ctx, midX, panelY, midW, panelH, '敵情')
    const rows: [string, number, string][] = [
      ...enemyRoster(stage).map(({ label, count, boss }, i): [string, number, string] =>
        [label, count, boss ? '#ef4444' : i === 0 ? '#60a5fa' : '#a78bfa']),
      ['陸上施設', stage.buildings + 1 + portSites.length, '#f97316'],
    ]
    if (stage.stage < FIRST_AIR_STAGE) rows.push(['沿岸砲台', 1, '#ffad99'])
    const rowH = panelH * Math.min(.11, .49 / rows.length)

    for (let i = 0; i < rows.length; i++) {
      const [label, count, color] = rows[i]!
      const rowY = panelY + panelH * .18 + (i + .78) * rowH
      ctx.textAlign = 'left'
      ctx.fillStyle = '#a1bcd0'
      ctx.font = `${Math.round(Math.min(H * .022, rowH * .8))}px sans-serif`
      ctx.fillText(label, midX + midW * 0.10, rowY, midW * .60)
      ctx.textAlign = 'right'
      ctx.fillStyle = count > 0 ? color : '#334155'
      ctx.font = `bold ${Math.round(Math.min(H * .028, rowH * .85))}px monospace`
      ctx.fillText(count > 0 ? `x${count}` : '-', midX + midW * 0.90, rowY)
    }

    const shipY = panelY + panelH * 0.73
    ctx.textAlign = 'center'
    ctx.fillStyle = '#99b6cd'
    ctx.font = `${Math.round(H * 0.020)}px sans-serif`
    ctx.fillText('出撃艦', midX + midW / 2, shipY)
    ctx.fillStyle = '#38bdf8'
    ctx.font = `bold ${Math.round(H * 0.038)}px sans-serif`
    ctx.fillText(shipName, midX + midW / 2, shipY + H * 0.048, midW * .94)
    ctx.fillStyle = '#99b6cd'
    ctx.font = `${Math.round(H * 0.019)}px sans-serif`
    ctx.fillText(templateId === HAYATE_ID ? 'MISSILE BOAT' : shipType.toUpperCase(), midX + midW / 2, shipY + H * 0.080)

    this.drawPanel(ctx, rightX, panelY, rightW, panelH, '作戦海域')
    ctx.textAlign = 'right'
    ctx.fillStyle = this.hovered === 'chart' ? '#fff' : '#56d8ff'
    ctx.font = `bold ${Math.round(H * .021)}px sans-serif`
    ctx.fillText('拡大 [M]', rightX + rightW * .92, panelY + panelH * .11, rightW * .32)
    this.chart.draw(ctx, rightX + rightW * 0.08, panelY + panelH * 0.17, rightW * 0.84, panelH * 0.48, stage)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#38bdf8'
    ctx.font = `bold ${Math.round(H * 0.022)}px sans-serif`
    ctx.fillText('戦術メモ　進入経路　' + approachLabels[stage.approachRoute ?? 'standard'],
      rightX + rightW * 0.08, panelY + panelH * 0.72, rightW * .84)
    ctx.fillStyle = '#cbd5e1'
    ctx.font = `${Math.round(H * 0.020)}px sans-serif`
    const memoLines = [...briefing.intel, ...briefing.tactics].slice(0, 4)
    for (let i = 0; i < memoLines.length; i++) {
      ctx.fillStyle = i < briefing.intel.length ? '#cbd5e1' : '#fef3c7'
      ctx.fillText(`- ${memoLines[i]}`, rightX + rightW * 0.08, panelY + panelH * (0.80 + i * 0.060), rightW * .86)
    }

    // Sortie button
    const btnW = W * 0.22
    const btnH = H * 0.082
    const btnX = cx - btnW / 2
    const btnY = Math.min(H - btnH - H * 0.052, panelY + panelH + H * 0.045)
    const portW = W * .18
    const hovSortie = this.hovered === 'sortie'
    this.regions = [
      { id: 'port', x: leftX, y: btnY, w: portW, h: btnH },
      { id: 'sortie', x: btnX, y: btnY, w: btnW, h: btnH },
      { id: 'chart', x: rightX, y: panelY, w: rightW, h: panelH * .66 },
    ]

    const hovPort = this.hovered === 'port'
    ctx.fillStyle = hovPort ? '#0d4568' : '#0a1c30'
    ctx.strokeStyle = hovPort ? '#7dd3fc' : '#346080'
    ctx.lineWidth = 2
    roundRect(ctx, leftX, btnY, portW, btnH, 10)
    ctx.fill()
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.fillStyle = hovPort ? '#ffffff' : '#afe4ff'
    ctx.font = `bold ${Math.round(btnH * .34)}px sans-serif`
    ctx.fillText('母港に戻る [Esc]', leftX + portW / 2, btnY + btnH * .62, portW * .9)

    ctx.fillStyle = hovSortie ? (isBoss ? '#b91c1c' : '#0284c7') : (isBoss ? '#450a0a' : '#0f2944')
    roundRect(ctx, btnX, btnY, btnW, btnH, 10)
    ctx.fill()
    ctx.strokeStyle = hovSortie ? (isBoss ? '#ef4444' : '#38bdf8') : (isBoss ? '#7f1d1d' : '#1e3a5f')
    ctx.lineWidth = 2
    roundRect(ctx, btnX, btnY, btnW, btnH, 10)
    ctx.stroke()
    ctx.fillStyle = hovSortie ? '#ffffff' : (isBoss ? '#fca5a5' : '#7dd3fc')
    ctx.textAlign = 'center'
    ctx.font = `bold ${Math.round(btnH * 0.50)}px sans-serif`
    ctx.fillText('出撃', cx, btnY + btnH * 0.67)
    ctx.fillStyle = '#9cb3c6'
    ctx.font = `${Math.max(10, Math.round(H * .016))}px sans-serif`
    ctx.fillText('地形　国土交通省「国土数値情報（行政区域）2024年版」を加工　CC BY 4.0', cx, H * .978, W * .94)
    if (showAccessKeys) drawAccessKeyHint(ctx, SORTIE_KEY, btnX + 8, btnY + 8)
  }

  private drawCompact(stage: StageDefinition, shipName: string, copy: BriefingCopy, loadout: WeaponTemplate[]) {
    const { ctx, canvas: { width: w, height: h } } = this
    const phase = phaseFor(stage.stage)
    const area = campaignStory[stage.stage - 1]!.area
    const portrait = h > w
    const pad = Math.round(Math.min(w * .045, 28))
    const width = w - pad * 2
    const col = portrait ? width : Math.floor(width * .55)
    const bottom = h - 72
    const compact = h < 360 || w < 355 || col < 320
    const font = compact ? 13 : 15
    const line = font + 5
    this.regions = []
    ctx.save()
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    ctx.font = 'bold 14px sans-serif'
    ctx.fillStyle = stage.stage === phase.last ? '#ffcf67' : '#79c9ef'
    ctx.fillText(`第${phase.number}フェーズ  ${phase.name}  /  ${area}${stage.stage === phase.last ? '  決戦' : ''}`, pad, 27, Math.min(w - pad - 105, col))
    ctx.font = 'bold 21px sans-serif'
    ctx.fillStyle = '#e6f7ff'
    ctx.fillText(copy.title + '　進入 ' + approachLabels[stage.approachRoute ?? 'standard'], pad, 57, col - 4)
    const text = (s: string, y: number, color = '#c7dce9') => {
      ctx.font = `${font}px sans-serif`
      ctx.fillStyle = color
      ctx.fillText(s, pad, y, col)
    }
    const button = (id: BtnId, label: string, x: number, y: number, width: number) => {
      const primary = id === 'sortie'
      ctx.fillStyle = primary ? '#026fa6' : '#0d304d'
      ctx.strokeStyle = primary ? '#69d8ff' : '#346080'
      roundRect(ctx, x, y, width, 48, 8)
      ctx.fill()
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.fillStyle = primary ? '#fff' : '#afe4ff'
      ctx.font = 'bold 17px sans-serif'
      ctx.fillText(label, x + width / 2, y + 30, width - 12)
      ctx.textAlign = 'left'
      this.regions.push({ id, x, y, w: width, h: 48 })
    }

    const info = this.chart.weaponInfo(loadout)
    const mapX = portrait ? pad : pad + col + 18
    const mapY = portrait ? (this.expanded ? 70 : 86 + line * 10) : 60
    const mapW = w - pad - mapX
    const mapH = (this.expanded && portrait ? bottom - 154 : bottom - 10) - mapY
    if (this.expanded) {
      const y = portrait ? Math.max(84, mapY + mapH + 24) : 84
      text(stage.stage === 1 ? '舵を押しながら、別の指で海面を長押しして射撃。' : copy.intel[stage.boss && !stage.flagshipGoal ? 0 : 1]!, y)
      text(copy.objective, y + line, '#ffdc83')
      text('矢印は進入経路、破線は合流点での最大射程。', y + line * 2, '#9db9ce')
      button('weapon', `${info.name}  ${(info.range / 1000).toFixed(2)} km　切替`, pad, y + line * 2 + 14, col)
    } else {
      ctx.font = `${font}px sans-serif`
      ctx.fillStyle = '#daebf5'
      const fleet = fleetLines(stage)
      const commanderRows = Math.max(1, 5 - fleet.length)
      wrapText(ctx, copy.commander, pad, 84, col - 8, line, commanderRows)
      const y = 87 + line * commanderRows
      text(copy.objective, y, '#ffdc83')
      fleet.forEach((label, i) => { text(label, y + line * (i + 1), '#ffad99') })
      const facilitiesY = 87 + line * 6
      text(`${stage.stage < FIRST_AIR_STAGE ? '砲台 1　' : ''}施設 ${stage.buildings + 1 + portSites.length}`, facilitiesY, '#ffad99')
      text(stage.stage === 1 ? '舵を押しながら、別の指で海面を長押しして射撃。' : copy.intel[stage.boss && !stage.flagshipGoal ? 0 : 1]!, facilitiesY + line)
      if (portrait || bottom > facilitiesY + line * 2 + 8) text(`${shipName}　${copy.tactics[0]}`, facilitiesY + line * 2, '#88e6d9')
      if (portrait || bottom > facilitiesY + line * 3 + 8) text('特別功績　' + masteryGoal(stage.stage), facilitiesY + line * 3, '#83ead2')
    }
    if (mapH >= 70) {
      this.chart.draw(ctx, mapX, mapY, mapW, mapH, stage, this.expanded ? info.range : undefined)
      this.regions.push({ id: 'chart', x: mapX, y: mapY, w: mapW, h: mapH })
    }
    const unit = (width - 24) / 5
    button('port', '母港', pad, bottom, unit)
    button('design', '設計', pad + unit + 8, bottom, unit)
    button('chart', this.expanded ? '説明' : '海図', pad + unit * 2 + 16, bottom, unit)
    button('sortie', '出撃', pad + unit * 3 + 24, bottom, unit * 2)
    ctx.textAlign = 'center'
    ctx.font = '10px sans-serif'
    ctx.fillStyle = '#9cb3c6'
    ctx.fillText('地形　国土交通省「国土数値情報（行政区域）2024年版」を加工　CC BY 4.0', w / 2, h - 7, width)
    ctx.restore()
  }

  private drawPanel(
    ctx: CanvasRenderingContext2D,
    x: number, y: number, w: number, h: number,
    title: string,
  ): void {
    ctx.fillStyle = 'rgba(10,24,46,0.85)'
    roundRect(ctx, x, y, w, h, 12)
    ctx.fill()
    ctx.strokeStyle = '#1e3a5f'
    ctx.lineWidth = 1
    roundRect(ctx, x, y, w, h, 12)
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = '#99b6cd'
    ctx.font = `${Math.round(h * 0.074)}px sans-serif`
    ctx.fillText(title, x + w * 0.10, y + h * 0.113)

    ctx.strokeStyle = 'rgba(56,189,248,0.15)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + w * 0.08, y + h * 0.15)
    ctx.lineTo(x + w * 0.92, y + h * 0.15)
    ctx.stroke()
  }
}

function makeBriefing(stage: StageDefinition, shipType: PlayerShipType): BriefingCopy {
  const story = campaignStory[stage.stage - 1]!
  const tactics = new Map([
    [10, '疾風の艦尾機関を破壊して突撃を阻止。'],
    [20, '天蓋の砲撃に注意。護衛艦も撃沈せよ。'],
    [31, 'ここから敵機が飛来。対空砲で迎撃せよ。'],
    [30, '大和城の艦首発射機を狙え。残り35%で雷撃。'],
    [40, '疾風の艦尾機関を狙え。残り45%で近接雷撃。'],
    [50, '天蓋の中央飛行甲板を狙え。耐久半減で誘導弾。'],
    [60, '大和城は発艦後に誘導弾。艦首発射機を狙え。'],
  ])
  const terrain = (stage.weather === 'night' ? '夜戦。' : '') + stage.approach
  const threat = fortifiedCruisers(stage.stage)
    ? '巡洋艦の20.3cm砲・巡航弾は変針で回避。'
    : stage.boss
    ? '中核海域に大型艦を確認。通常艦隊とは火力が違います。'
    : stage.cruisers >= 2
      ? '巡洋艦戦力が厚く、接近戦は危険です。'
      : stage.destroyers >= 10
        ? '駆逐艦の数が多く、包囲機動に注意が必要です。'
        : '敵は哨戒部隊中心。初動で主導権を取れます。'

  return {
    title: stage.stage === 1 && stage.weather === 'night' ? '周回夜戦　双礁水道' : `第${stage.stage}話　${story.title}`,
    commander: story.briefing,
    objective: stage.opening ? openingBrief(stage.opening) : operationBrief(stage.stage) || (stage.flagshipGoal
      ? '敵旗艦を撃沈すれば勝利。護衛艦は残っていてもよい。'
      : stage.facilityGoal
        ? `敵施設の${stage.facilityGoal}%を破壊、または敵艦隊を全滅させる。`
        : '敵艦艇を全て撃沈する。陸上施設の破壊は任意。'),
    intel: [tactics.get(stage.stage) ?? (stage.opening ? '軍港の沿岸砲台は艦砲で破壊できます。' : threat), terrain],
    tactics: [
      shipType === 'destroyer' ? '速度を活かして外周から削る。' : shipType === 'cruiser' ? '中距離を維持して火力を集中。' : '正面火力で敵隊列を崩す。',
      stage.flagshipGoal ? '海図の丸で囲まれた艦が敵旗艦です。' : '軍港の燃料タンクを狙うと隣のタンクに誘爆。',
    ],
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): void {
  let line = ''
  let lineCount = 0
  for (const char of text) {
    const test = line + char
    if (ctx.measureText(test).width > maxWidth && line !== '' && isClosingPunctuation(char)) {
      ctx.fillText(test, x, y + lineCount * lineHeight)
      line = ''
      lineCount++
      if (lineCount >= maxLines) return
      continue
    }
    if (ctx.measureText(test).width > maxWidth && line !== '') {
      ctx.fillText(line, x, y + lineCount * lineHeight)
      line = char
      lineCount++
      if (lineCount >= maxLines) return
    } else {
      line = test
    }
  }
  if (line && lineCount < maxLines) ctx.fillText(line, x, y + lineCount * lineHeight)
}

function isClosingPunctuation(char: string): boolean {
  return char === '。' || char === '、' || char === '」' || char === '』' || char === '）'
}
