import { fleetLines } from './enemy-roster'
import { openingOrders } from '../data/enemy-formation'
import { approachLabels } from './approach-labels'
import { drawOperationBounds, operationBounds } from '../rendering/operation-bounds'
import { operationBrief, operationTarget, prepareOperation } from '../simulation/operations'
import { campaignStory } from '../data/campaign-story'
import { phaseFor } from '../data/campaign-phases'
import { createInitialState, type StageDefinition, type WeaponTemplate } from '../data/masterdata'
import { displayWeaponName } from '../data/weapon-names'
import { roundRect } from '../rendering/canvas-utils'
import { getWeaponConfig } from '../simulation/weapon-strategies'
import { WORLD_SIZE } from '../simulation/movement'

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
    const goal = stage.opening ? openingOrders[stage.opening] : stage.flagshipGoal ? '敵旗艦の撃沈'
      : stage.facilityGoal ? `施設${stage.facilityGoal}%破壊 または 敵艦全滅` : '敵艦全滅'
    text(`目標　${operationBrief(stage.stage) || goal} → 海域離脱`, .275, .022, '#ffda85')
    const fleet = fleetLines(stage)
    fleet.forEach((line, i) => {
      text('▲ ' + line, .31 + i * .13 / fleet.length, .022, '#ffaaa2')
    })
    box(.43, .19)
    ctx.textAlign = 'center'
    ctx.translate(width / 2, 0)
    text(name, .485, .025, '#fff')
    text('射程  ' + (range / 1000).toFixed(2) + ' km', .54, .028, '#71ffd4')
    text('クリック / R で兵装切替', .59, .02)
    ctx.textAlign = 'left'
    ctx.translate(-width / 2, 0)
    text('矢印は進入経路　' + approachLabels[stage.approachRoute ?? 'standard'], .652, .02, '#ffda85')
    text(`海域は一辺${WORLD_SIZE / 1000}km。実線は作戦範囲、枠は目標。`, .69, .02, '#72f7e6')
    text('破線は合流点での最大射程。島・射角は考慮外。', .723, .02)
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
    if (this.chart?.stage !== stage.stage || this.chart.stageName !== stage.name || this.chart.approachRoute !== stage.approachRoute) {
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
      if (e.kind === 'ship' && e.team === 'player') positions.push(e.pos)
    }
    if (objective) positions.push(objective)
    if (stage.entryPath) positions.push(...stage.entryPath)
    // The expanded chart keeps a constant scale when switching weapons.
    if (range !== undefined) positions.push({ x: 0, y: 0 }, { x: WORLD_SIZE, y: WORLD_SIZE })
    const xs = positions.map(p => p.x), ys = positions.map(p => p.y)
    const west = Math.min(...xs), east = Math.max(...xs)
    const north = Math.min(...ys), south = Math.max(...ys)
    const scale = Math.min((w - 38) / (east - west), (h - 30) / (south - north))
    const left = x + w / 2 - (west + east) * scale / 2
    const top = y + h / 2 - (north + south) * scale / 2
    if (range !== undefined) {
      ctx.strokeStyle = '#477b92'
      ctx.strokeRect(left, top, WORLD_SIZE * scale, WORLD_SIZE * scale)
    }
    for (const land of this.chart.mapObstacles) {
      ctx.beginPath()
      for (const p of land.points ?? []) ctx.lineTo(left + p.x * scale, top + p.y * scale)
      ctx.closePath()
      ctx.strokeStyle = '#28646b'; ctx.lineWidth = 4; ctx.stroke()
      ctx.fillStyle = land.port ? '#7f898a' : '#446448'; ctx.fill()
      ctx.strokeStyle = '#c1ba8a'; ctx.lineWidth = .8; ctx.stroke()
    }
    if (range !== undefined) {
      const station = stage.entryPath?.at(-1) ?? stage.deployment
      const px = left + station.x * scale, py = top + station.y * scale
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, WORLD_SIZE * scale, WORLD_SIZE * scale)
      ctx.clip()
      ctx.strokeStyle = '#65fad8'
      ctx.fillStyle = 'rgba(47, 225, 186, .09)'
      ctx.setLineDash([5, 4])
      ctx.beginPath()
      ctx.arc(px, py, range * scale, 0, 2 * Math.PI)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
    if (stage.entryPath?.length) {
      const path = [stage.deployment, ...stage.entryPath].map(p => ({ x: left + p.x * scale, y: top + p.y * scale }))
      const end = path[path.length - 1]!
      const before = path[path.length - 2]!
      const angle = Math.atan2(end.y - before.y, end.x - before.x)
      const tip = range === undefined ? 6 : 10
      ctx.save()
      ctx.beginPath()
      for (const p of path) ctx.lineTo(p.x, p.y)
      for (const side of [-1, 1]) {
        ctx.moveTo(end.x, end.y)
        ctx.lineTo(end.x - tip * Math.cos(angle + side * .55), end.y - tip * Math.sin(angle + side * .55))
      }
      ctx.strokeStyle = '#031526'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.strokeStyle = '#ffda85'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.restore()
    }
    for (const e of this.chart.entities.values()) {
      if (e.kind !== 'ship' || e.team !== 'player') continue
      const px = left + e.pos.x * scale, py = top + e.pos.y * scale
      ctx.fillStyle = '#5cfcad'
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(e.angle)
      const size = 6 * (range === undefined ? 1 : 1.5)
      ctx.beginPath()
      ctx.moveTo(size, 0)
      ctx.lineTo(-size * .65, -size * .8)
      ctx.lineTo(-size * .65, size * .8)
      ctx.closePath(); ctx.fill()
      ctx.restore()
    }

    const project = (wx: number, wy: number): [number, number] => [left + wx * scale, top + wy * scale]
    drawOperationBounds(ctx, this.chart, project, 'briefing')
    if (range !== undefined) {
      const marks = [
        { ...stage.deployment, name: '自艦', color: '#77ffd4' },
        ...operationBounds(this.chart, 'briefing').map(m => ({ ...m.pos, name: m.label, color: '#72f7e6' })),
      ]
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
