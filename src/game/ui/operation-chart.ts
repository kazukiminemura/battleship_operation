import { drawOperationBounds } from '../rendering/operation-bounds'
import { operationBrief, operationTarget, prepareOperation } from '../simulation/operations'
import { airfield } from '../data/airfield'
import { campaignStory } from '../data/campaign-story'
import { phaseFor } from '../data/campaign-phases'
import { createInitialState, type StageDefinition, type WeaponTemplate } from '../data/masterdata'
import { isPortSite } from '../data/port'
import { displayWeaponName } from '../data/weapon-names'
import { roundRect } from '../rendering/canvas-utils'
import { getWeaponConfig } from '../simulation/weapon-strategies'

export class OperationChart {
  private chart?: ReturnType<typeof createInitialState>
  private selected = 0

  reset() { this.selected = 0 }
  nextWeapon() { this.selected++ }

  weaponInfo(loadout: WeaponTemplate[]) {
    const weapon = loadout.length ? loadout[this.selected % loadout.length] : undefined
    const range = weapon ? getWeaponConfig(weapon.id, weapon.type).maxRange : 0
    return { name: weapon ? weapon.name || displayWeaponName(weapon.id) : '兵装なし', range }
  }

  renderExpanded(ctx: CanvasRenderingContext2D, stage: StageDefinition, loadout: WeaponTemplate[]) {
    const { width: w, height: h } = ctx.canvas
    const { name, range } = this.weaponInfo(loadout)
    this.draw(ctx, w * .025, h * .06, w * .6, h * .86, stage, range)
    const x = w * .65, width = w * .31
    ctx.save()
    ctx.textAlign = 'left'
    const text = (s: string, y: number, size: number, color = '#c3deef') => {
      ctx.fillStyle = color
      ctx.font = `bold ${Math.max(12, Math.round(h * size))}px sans-serif`
      ctx.fillText(s, x, h * y, width)
    }
    const box = (y: number, height: number) => {
      ctx.fillStyle = '#0c2c47'
      ctx.strokeStyle = '#28749b'
      roundRect(ctx, x, y * h, width, height * h, 6)
      ctx.fill()
      ctx.stroke()
    }
    const phase = phaseFor(stage.stage)
    text(`第${phase.number}フェーズ　${phase.name}  /  第${stage.stage}海域`, .10, .022, '#79b9d1')
    text(campaignStory[stage.stage - 1]!.area + '　作戦海図', .165, .037, '#e0f5ff')
    text(stage.approach, .22, .022)
    const goal = stage.flagshipGoal ? '敵旗艦の撃沈'
      : stage.facilityGoal ? `施設${stage.facilityGoal}%破壊 または 敵艦全滅` : '敵艦全滅'
    text('目標　' + (operationBrief(stage.stage) || goal), .275, .022, '#ffda85')
    text('▲ 駆逐艦  ' + stage.destroyers + ' 隻', .33, .023, '#ff8780')
    text('▲ 巡洋艦  ' + stage.cruisers + ' 隻' + (stage.boss ? '　◎ 敵旗艦  1 隻' : ''), .385, .023, '#c5a6ff')
    box(.43, .19)
    ctx.textAlign = 'center'
    ctx.translate(width / 2, 0)
    text(name, .485, .025, '#fff')
    text('射程  ' + (range / 1000).toFixed(2) + ' km', .54, .028, '#71ffd4')
    text('クリック / R で兵装切替', .59, .02)
    ctx.textAlign = 'left'
    ctx.translate(-width / 2, 0)
    text('実線は作戦範囲、四隅の枠は目標です。', .68, .02, '#72f7e6')
    text('破線は最大射程。島や射角は考慮外です。', .723, .02)
    box(.75, .08)
    box(.85, .08)
    ctx.translate(width / 2, 0)
    ctx.textAlign = 'center'
    text('設計を見直す  [B]', .80, .025, '#ffda85')
    text('作戦説明に戻る  [M]', .90, .025, '#93daff')
    ctx.restore()
  }

  draw(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, stage: StageDefinition, range?: number): void {
    ctx.fillStyle = 'rgba(2,12,24,0.86)'
    roundRect(ctx, x, y, w, h, 8)
    ctx.fill()
    ctx.strokeStyle = 'rgba(56,189,248,0.24)'
    ctx.lineWidth = 1
    roundRect(ctx, x, y, w, h, 8)
    ctx.stroke()

    ctx.save()
    ctx.beginPath()
    roundRect(ctx, x, y, w, h, 8)
    ctx.clip()

    ctx.strokeStyle = 'rgba(30,80,130,0.24)'
    ctx.lineWidth = 1
    for (let gx = x + w * 0.16; gx < x + w; gx += w * 0.16) {
      ctx.beginPath()
      ctx.moveTo(gx, y)
      ctx.lineTo(gx, y + h)
      ctx.stroke()
    }
    for (let gy = y + h * 0.20; gy < y + h; gy += h * 0.20) {
      ctx.beginPath()
      ctx.moveTo(x, gy)
      ctx.lineTo(x + w, gy)
      ctx.stroke()
    }

    // Use the actual deployment, including shore clearance, once per briefing.
    if (this.chart?.stage !== stage.stage || this.chart.stageName !== stage.name) {
      this.chart = prepareOperation({ ...createInitialState('destroyer', stage), tick: 1 }, [])
    }
    const objective = operationTarget(this.chart)
    ctx.fillStyle = '#94c9db'
    ctx.font = 'bold 12px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('N', x + 14, y + 17)
    ctx.fillText('↑', x + 14, y + 31)
    ctx.lineJoin = 'round'
    const positions = this.chart.mapObstacles.flatMap(o => o.points ?? [])
    for (const e of this.chart.entities.values()) {
      if (e.kind === 'ship') positions.push(e.pos)
    }
    if (objective) positions.push(objective)
    const xs = positions.map(p => p.x), ys = positions.map(p => p.y)
    const west = Math.min(...xs), east = Math.max(...xs)
    const north = Math.min(...ys), south = Math.max(...ys)
    const scale = Math.min((w - 38) / (east - west), (h - 30) / (south - north))
    const left = x + w / 2 - (west + east) * scale / 2
    const top = y + h / 2 - (north + south) * scale / 2
    for (const land of this.chart.mapObstacles) {
      ctx.beginPath()
      for (const p of land.points ?? []) ctx.lineTo(left + p.x * scale, top + p.y * scale)
      ctx.closePath()
      ctx.strokeStyle = '#28646b'; ctx.lineWidth = 4; ctx.stroke()
      ctx.fillStyle = land.port ? '#7f898a' : '#446448'; ctx.fill()
      ctx.strokeStyle = '#c1ba8a'; ctx.lineWidth = .8; ctx.stroke()
    }
    if (range !== undefined) {
      const px = left + stage.deployment.x * scale, py = top + stage.deployment.y * scale
      ctx.save()
      ctx.strokeStyle = '#65fad8'
      ctx.fillStyle = 'rgba(47, 225, 186, .09)'
      ctx.setLineDash([5, 4])
      ctx.beginPath()
      ctx.arc(px, py, range * scale, 0, 2 * Math.PI)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
    for (const e of this.chart.entities.values()) {
      if (e.kind !== 'building' && e.kind !== 'ship') continue
      const px = left + e.pos.x * scale, py = top + e.pos.y * scale
      if (e.kind === 'building') {
        if (isPortSite(e)) continue // The port marker represents the whole complex.
        ctx.fillStyle = '#ffb253'
        if (e.templateId.includes('airfield')) {
          const length = airfield.runway * scale
          if (stage.airfield.ns) ctx.fillRect(px - 1, py - length / 2, 2, length)
          else ctx.fillRect(px - length / 2, py - 1, length, 2)
        } else ctx.fillRect(px - 2.5, py - 2.5, 5, 5)
        continue
      }
      const own = e.team === 'player'
      ctx.fillStyle = own ? '#5cfcad' : e.templateId.includes('cruiser') ? '#b491ff' : '#ff6158'
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(e.angle)
      const size = (own ? 6 : 4) * (range === undefined ? 1 : 1.5)
      ctx.beginPath()
      ctx.moveTo(size, 0)
      ctx.lineTo(-size * .65, -size * .8)
      ctx.lineTo(-size * .65, size * .8)
      ctx.closePath(); ctx.fill()
      ctx.restore()
      if (e.templateId.includes('boss')) {
        ctx.strokeStyle = '#ff6158'; ctx.lineWidth = 1.5
        ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.stroke()
      }
    }

    drawOperationBounds(ctx, this.chart, (wx, wy) => [left + wx * scale, top + wy * scale], 'briefing')
    if (range !== undefined) {
      const port = stage.mapObstacles.find(o => o.port)!
      const marks: { x: number; y: number; name: string; color: string }[] = [
        { ...stage.deployment, name: '自艦', color: '#77ffd4' },
        { ...port, name: '軍港', color: '#ffca75' },
        { ...stage.airfield, name: '飛行場', color: '#ffca75' },
      ]
      if (stage.boss) marks.push({ ...stage.boss, name: '敵旗艦', color: '#ff7777' })
      ctx.font = `bold ${Math.max(12, Math.round(h * .024))}px sans-serif`
      ctx.lineWidth = 4
      ctx.strokeStyle = '#031526'
      for (const mark of marks) {
        const px = left + mark.x * scale, py = top + mark.y * scale
        const side = px > x + w / 2 ? -1 : 1
        ctx.textAlign = side < 0 ? 'right' : 'left'
        ctx.fillStyle = mark.color
        ctx.strokeText(mark.name, px + side * 14, py + 4)
        ctx.fillText(mark.name, px + side * 14, py + 4)
      }
    }
    ctx.restore()
  }
}
