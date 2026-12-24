import { isDebugBattery } from '../data/debug-batteries'
import { phaseFor } from '../data/campaign-phases'
import { drawRush } from './rush-hud'
import { MAX_WEAPON_SLOTS, type BuildingEntity, type CombatState, type ShipEntity, type WeaponType, type SpeedLevel } from '../simulation/types'
import { roundRect } from '../rendering/canvas-utils'
import { SPEED_LEVEL_LABEL, SPEED_LEVEL_ORDER, KNOTS_PER_UNIT } from '../simulation/movement'
import { effectiveDetectionRange } from '../simulation/detection'
import { getWeaponConfig } from '../simulation/weapon-strategies'
import {
  HULL_SECTION_LABELS,
  HULL_SECTION_ORDER,
  durabilityColor,
  estimateHullSections,
} from './hullstatus'
import { drawAccessKeyHint, isAccessKey } from './accesskeys'
import { battleViewport } from '../rendering/battle-viewport'
import { directionLabel, enemyNavigation, plotEnemies, type Navigation, type Project } from './enemy-navigation'
import { drawOrders, plotOrders } from './battle-orders'
import { drawTouchHud } from './touch-hud'
import { commandLayout } from './command-layout'

export type WeaponMode = number

export interface ClickRegion {
  id: string          // 'toggle:<slotIndex>' | 'toggle-all'
  x: number
  y: number
  w: number
  h: number
}

const WEAPON_LABELS: Record<WeaponType, string> = {
  gun: '主砲',
  secondary: '副砲',
  torpedo: '魚雷',
  aa: '対空',
  missile: '誘導',
}

const RADAR_SIZE = 160   // px, radar panel side length
const RADAR_PAD  = 12
const RADAR_WORLD_RANGE = 4500
const RADAR_CONTACT_TICKS = 120

interface RadarContact {
  tick: number
  stage: number
  x: number
  y: number
  templateId: string
}

export class HUD {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private clickRegions: ClickRegion[] = []
  private showWorld = false

  switchMap() { this.showWorld = !this.showWorld }

  touchTurnAt(x: number, y: number) {
    if (!battleViewport(this.canvas.width, this.canvas.height).compact) return
    const id = this.clickRegions.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)?.id
    if (id === 'command:turn.left') return 'left' as const
    if (id === 'command:turn.right') return 'right' as const
  }

  private radarContacts = new Map<string, RadarContact>()

  constructor(canvas: HTMLCanvasElement, private readonly project?: Project) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not get 2D context')
    this.ctx = ctx
  }

  getClickRegions(): readonly ClickRegion[] {
    return this.clickRegions
  }

  containsPanel(x: number, y: number): boolean {
    const v = battleViewport(this.canvas.width, this.canvas.height)
    if (v.compact) return y <= v.top || y >= this.canvas.height - v.bottom ||
      this.clickRegions.some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
    if (this.clickRegions.some(r => (r.id === 'command:rush' || r.id === 'orders') && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) return true
    return x >= 0 && x <= this.canvas.width &&
      (y <= 138 || y >= this.canvas.height - commandLayout(this.canvas.width).height ||
        (y >= this.canvas.height - commandLayout(this.canvas.width).height - RADAR_SIZE - RADAR_PAD - 2 &&
          (x >= this.canvas.width - 2 * RADAR_SIZE - 2 * RADAR_PAD || (this.canvas.width >= 1000 && this.canvas.height >= 500 && x <= 352))))
  }

  checkAccessKey(e: KeyboardEvent): string | null {
    for (const region of this.clickRegions) {
      const key = accessKeyForClickRegion(region.id)
      if (key && isAccessKey(e, key)) return region.id
    }
    return null
  }

  render(state: CombatState, weaponMode: WeaponMode, worldSize: number, bgmEnabled: boolean, subtitle = '', showAccessKeys = false, autoPilot = false): void {
    const player = state.entities.get('ship.player') as ShipEntity | undefined
    if (!player) return

    const v = battleViewport(this.canvas.width, this.canvas.height)
    const nav = enemyNavigation(state, player)
    const guidance = nav.nearest && this.project
      ? (nav.nearest.lost ? '敵艦 最終位置' : '最寄りの敵艦') + '　' + directionLabel(player, nav.nearest, this.project)
      : undefined
    const bossDirection = nav.boss && this.project
      ? directionLabel(player, nav.boss, this.project) + '　耐久 ' + nav.boss.bossHpPercent + '%'
      : undefined
    if (v.compact) {
      const weapon = player.weapons[weaponMode]
      this.clickRegions = drawTouchHud(this.ctx, state, player, weaponMode, subtitle, weapon ? WEAPON_LABELS[weapon.type] : '空')
      drawOrders(this.ctx, state, this.clickRegions, guidance, bossDirection)
      const map = this.clickRegions.find(r => r.id === 'switch-map')!
      if (this.showWorld) this.renderGlobalMap(state, player, nav, worldSize, map)
      else this.renderRadar(state, player, worldSize, map)
      return
    }
    this.clickRegions = []
    this.renderTopBar(state, player, weaponMode, bgmEnabled, showAccessKeys, autoPilot)
    if (state.rush && state.missionResult === 'none') this.clickRegions.push(drawRush(this.ctx, state.rush, state.tick))
    this.renderRadar(state, player, worldSize)
    this.renderGlobalMap(state, player, nav, worldSize)
    this.renderBridgeInstruments(player)
    this.renderBottomBar(player)
    drawOrders(this.ctx, state, this.clickRegions, guidance, bossDirection)
    if (subtitle) this.renderSubtitle(subtitle)
  }

  private renderSubtitle(text: string): void {
    const { ctx, canvas } = this
    const pad = 16
    const barH = commandLayout(canvas.width).height
    ctx.font = 'bold 17px sans-serif'
    const textW = ctx.measureText(text).width
    const boxW = textW + pad * 2
    const boxH = 34
    const bx = (canvas.width - boxW) / 2
    const by = canvas.height - barH - boxH - 8

    ctx.globalAlpha = 0.82
    ctx.fillStyle = '#020c1a'
    roundRect(ctx, bx, by, boxW, boxH, 6)
    ctx.fill()
    ctx.strokeStyle = '#2563a8'
    ctx.lineWidth = 1.5
    roundRect(ctx, bx, by, boxW, boxH, 6)
    ctx.stroke()
    ctx.globalAlpha = 1.0

    ctx.fillStyle = '#e2f0ff'
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillText(text, canvas.width / 2, by + boxH / 2)
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
  }

  private renderTopBar(state: CombatState, player: ShipEntity, weaponMode: WeaponMode, bgmEnabled: boolean, showAccessKeys: boolean, autoPilot = false): void {
    const { ctx, canvas } = this
    const barH = 130
    const coverH = barH + 8
    const pad = 12

    this.renderSteelPanel(0, 0, canvas.width, coverH)

    // HP
    ctx.font = 'bold 12px monospace'
    ctx.fillStyle = '#94a3b8'
    ctx.fillText('艦体耐久 / HULL', pad, 16)
    const hpRatio = player.hp / player.maxHp
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(pad, 20, 140, 10)
    ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#eab308' : '#ef4444'
    ctx.fillRect(pad, 20, 140 * hpRatio, 10)
    ctx.fillStyle = '#94a3b8'
    ctx.font = '11px monospace'
    ctx.fillText(`${Math.ceil(player.hp)} / ${player.maxHp}`, pad, 42)

    ctx.font = 'bold 10px monospace'
    ctx.fillStyle = '#38bdf8'
    const operation = state.stage >= 90 ? '' : '　' + phaseFor(state.stage).name
    ctx.fillText(`STAGE ${state.stage}/${state.maxStage}${operation}`, pad, 65, 140)
    ctx.fillStyle = '#94a3b8'
    ctx.fillText(state.stageName, pad, 76, 140)

    if (state.stage >= 90) {
      ctx.font = 'bold 10px monospace'
      ctx.fillStyle = '#fbbf24'
      ctx.fillText('DEBUG MAP', pad + 84, 65)
    }

    // speed level + knots
    this.renderSpeedIndicator(player, pad, 86)
    this.renderHullSectionStatus(player, pad, 111)
    // weapon slots
    const slotGap = 5
    const allBtnW = 80
    const sideGap = 8
    const slotsStartX = pad + 155
    const slotY = 4
    const availableW = Math.max(0, canvas.width - slotsStartX - allBtnW - sideGap - pad)
    const slotW = Math.max(70, Math.min(118, (availableW - slotGap * (MAX_WEAPON_SLOTS - 1)) / MAX_WEAPON_SLOTS))

    for (let i = 0; i < MAX_WEAPON_SLOTS; i++) {
      const weapon = player.weapons[i]
      const x = slotsStartX + i * (slotW + slotGap)
      const isSelected = weaponMode === i
      const isAuto = weapon?.autoFire ?? false
      const wType = weapon?.type
      const ready = weapon && weapon.ammo > 0 && weapon.cooldownTick <= 0 && player.hp > 0

      // slot bg
      ctx.fillStyle = isSelected ? '#42463b' : '#20282a'
      ctx.strokeStyle = isSelected ? '#d0b46f' : '#626d6b'
      ctx.lineWidth = 1.5
      roundRect(ctx, x, slotY, slotW, barH - 6, 5)
      ctx.fill(); ctx.stroke()

      // label
      ctx.font = 'bold 12px monospace'
      ctx.fillStyle = ready ? '#ffda42' : weapon ? '#94a3b8' : '#475569'
      ctx.fillText(`[${i + 1}] ${wType ? WEAPON_LABELS[wType] : '空'}`, x + 6, slotY + 17)

      ctx.font = isDebugBattery(weapon?.id) ? 'bold 12px sans-serif' : '10px monospace'
      ctx.fillStyle = ready ? '#ffda42' : weapon ? '#cbd5e1' : '#475569'
      ctx.fillText(fitText(ctx, weapon?.name ?? '未装備', slotW - 12), x + 6, slotY + 31)

      // ammo
      ctx.font = '11px monospace'
      ctx.fillStyle = !weapon ? '#475569' : weapon.ammo === 0 ? '#ef4444' : '#e2e8f0'
      ctx.fillText(weapon ? `残弾 ${weapon.ammo}` : '---', x + 6, slotY + 44)

      // cooldown bar
      const cdMax = weapon ? getWeaponConfig(weapon.id, weapon.type).cooldown : 1
      const cdRatio = weapon && weapon.cooldownTick > 0 ? weapon.cooldownTick / cdMax : 0
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(x + 6, slotY + 49, slotW - 12, 4)
      ctx.fillStyle = cdRatio > 0 ? '#f59e0b' : '#22c55e'
      ctx.fillRect(x + 6, slotY + 49, (slotW - 12) * (cdRatio > 0 ? 1 - cdRatio : 1), 4)

      // AUTO/MAN toggle
      const btnX = x + 6
      const btnY = slotY + 57
      const btnW = slotW - 12
      const btnH = 16
      ctx.fillStyle = !weapon ? '#111827' : isAuto ? '#064e2d' : '#172033'
      ctx.strokeStyle = !weapon ? '#334155' : isAuto ? '#22c55e' : '#475569'
      ctx.lineWidth = 1
      roundRect(ctx, btnX, btnY, btnW, btnH, 3)
      ctx.fill(); ctx.stroke()

      ctx.font = 'bold 10px monospace'
      ctx.fillStyle = !weapon ? '#475569' : isAuto ? '#4ade80' : '#64748b'
      ctx.textAlign = 'center'
      ctx.fillText(!weapon ? 'EMPTY' : isAuto ? '● AUTO' : '○ MAN', btnX + btnW / 2, btnY + 11)
      ctx.textAlign = 'left'

      ctx.font = 'bold 10px monospace'
      ctx.fillStyle = !weapon ? '#63706b' : weapon.ammo === 0 ? '#f87171' : cdRatio > 0 ? '#e9bd69' : '#b9d78d'
      ctx.fillText(!weapon ? '—' : weapon.ammo === 0 ? '弾薬なし' : cdRatio > 0 ? '装填中' : '射撃準備完了', x + 6, slotY + 91)
      // A simple original equipment silhouette, rather than a borrowed icon.
      if (weapon) {
        ctx.fillStyle = isSelected ? '#d0b46f' : '#7c8985'
        ctx.fillRect(x + 10, slotY + 108, 20, 7)
        ctx.fillRect(x + 24, slotY + 105, Math.min(30, slotW - 34), 3)
      }

      if (weapon) {
        const region = { id: `toggle:${i}`, x: btnX, y: btnY, w: btnW, h: btnH }
        if (showAccessKeys) {
          const key = accessKeyForClickRegion(region.id)
          if (key) drawAccessKeyHint(ctx, key, btnX + 3, btnY - 2)
        }
        this.clickRegions.push(region)
        this.clickRegions.push({ id: `select:${i}`, x, y: slotY, w: slotW, h: barH - 6 })
      }
    }

    // ALL AUTO button (to the right of weapon slots)
    const allBtnX = slotsStartX + MAX_WEAPON_SLOTS * slotW + (MAX_WEAPON_SLOTS - 1) * slotGap + sideGap
    const allBtnY = slotY + 20
    const allBtnH = 24
    const allAuto = player.weapons.length > 0 && player.weapons.every(w => w.autoFire)

    ctx.fillStyle = allAuto ? '#064e2d' : '#3b1118'
    ctx.strokeStyle = allAuto ? '#22c55e' : '#ef4444'
    ctx.lineWidth = 1.5
    roundRect(ctx, allBtnX, allBtnY, allBtnW, allBtnH, 4)
    ctx.fill(); ctx.stroke()

    ctx.font = 'bold 11px monospace'
    ctx.fillStyle = allAuto ? '#4ade80' : '#f87171'
    ctx.textAlign = 'center'
    ctx.fillText(allAuto ? 'ALL AUTO' : 'ALL MAN', allBtnX + allBtnW / 2, allBtnY + 16)
    ctx.textAlign = 'left'
    const allRegion = { id: 'toggle-all', x: allBtnX, y: allBtnY, w: allBtnW, h: allBtnH }
    if (showAccessKeys) {
      const key = accessKeyForClickRegion(allRegion.id)
      if (key) drawAccessKeyHint(ctx, key, allBtnX + 4, allBtnY + 2)
    }
    this.clickRegions.push(allRegion)

    const bgmBtnY = allBtnY + 32
    ctx.fillStyle = bgmEnabled ? '#12356b' : '#172033'
    ctx.strokeStyle = bgmEnabled ? '#60a5fa' : '#475569'
    ctx.lineWidth = 1.5
    roundRect(ctx, allBtnX, bgmBtnY, allBtnW, allBtnH, 4)
    ctx.fill(); ctx.stroke()

    ctx.font = 'bold 11px monospace'
    ctx.fillStyle = bgmEnabled ? '#93c5fd' : '#94a3b8'
    ctx.textAlign = 'center'
    ctx.fillText(bgmEnabled ? 'BGM ON' : 'BGM OFF', allBtnX + allBtnW / 2, bgmBtnY + 16)
    ctx.textAlign = 'left'
    const bgmRegion = { id: 'toggle-bgm', x: allBtnX, y: bgmBtnY, w: allBtnW, h: allBtnH }
    if (showAccessKeys) {
      const key = accessKeyForClickRegion(bgmRegion.id)
      if (key) drawAccessKeyHint(ctx, key, allBtnX + 4, bgmBtnY + 2)
    }
    this.clickRegions.push(bgmRegion)

    const navBtnY = bgmBtnY + 32
    ctx.fillStyle = autoPilot ? '#12235a' : '#172033'
    ctx.strokeStyle = autoPilot ? '#818cf8' : '#475569'
    ctx.lineWidth = 1.5
    roundRect(ctx, allBtnX, navBtnY, allBtnW, allBtnH, 4)
    ctx.fill(); ctx.stroke()
    ctx.font = 'bold 11px monospace'
    ctx.fillStyle = autoPilot ? '#a5b4fc' : '#94a3b8'
    ctx.textAlign = 'center'
    ctx.fillText(autoPilot ? '● AUTO NAV' : '○ MAN NAV', allBtnX + allBtnW / 2, navBtnY + 16)
    ctx.textAlign = 'left'
    const navRegion = { id: 'toggle-autopilot', x: allBtnX, y: navBtnY, w: allBtnW, h: allBtnH }
    if (showAccessKeys) {
      const key = accessKeyForClickRegion(navRegion.id)
      if (key) drawAccessKeyHint(ctx, key, allBtnX + 4, navBtnY + 2)
    }
    this.clickRegions.push(navRegion)

    ctx.fillStyle = '#69736d'
    ctx.fillRect(0, barH, canvas.width, coverH - barH)
    ctx.strokeStyle = '#0f3d64'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, barH + 0.5)
    ctx.lineTo(canvas.width, barH + 0.5)
    ctx.stroke()
  }

  private renderBearingTape(player: ShipEntity, x: number, y: number): void {
    const { ctx } = this
    const w = 220
    const h = 38
    const heading = ((player.angle * 180 / Math.PI) + 360) % 360
    const center = x + w / 2

    ctx.save()
    ctx.fillStyle = 'rgba(1,5,10,0.86)'
    ctx.strokeStyle = 'rgba(71,85,105,0.90)'
    ctx.lineWidth = 1.2
    roundRect(ctx, x, y, w, h, 4)
    ctx.fill()
    ctx.stroke()

    ctx.beginPath()
    ctx.rect(x + 7, y + 5, w - 14, h - 10)
    ctx.clip()
    ctx.strokeStyle = 'rgba(148,163,184,0.42)'
    ctx.lineWidth = 1
    for (let offset = -90; offset <= 90; offset += 15) {
      const px = center + offset * 1.05
      const major = offset % 45 === 0
      ctx.beginPath()
      ctx.moveTo(px, y + (major ? 8 : 13))
      ctx.lineTo(px, y + h - 8)
      ctx.stroke()
      if (major) {
        const value = (heading + offset + 360) % 360
        ctx.font = 'bold 9px monospace'
        ctx.fillStyle = 'rgba(203,213,225,0.78)'
        ctx.textAlign = 'center'
        ctx.fillText(`${Math.round(value).toString().padStart(3, '0')}`, px, y + 15)
      }
    }
    ctx.restore()

    ctx.save()
    ctx.fillStyle = '#fbbf24'
    ctx.beginPath()
    ctx.moveTo(center, y + 4)
    ctx.lineTo(center - 5, y + 13)
    ctx.lineTo(center + 5, y + 13)
    ctx.closePath()
    ctx.fill()
    ctx.font = 'bold 12px monospace'
    ctx.fillStyle = '#e2e8f0'
    ctx.textAlign = 'center'
    ctx.fillText(`HDG ${Math.round(heading).toString().padStart(3, '0')}`, center, y + h - 8)
    ctx.restore()
    ctx.textAlign = 'left'
  }

  private renderHullSectionStatus(player: ShipEntity, x: number, y: number): void {
    const { ctx } = this
    const sections = estimateHullSections(player)
    const cellW = 68
    const rowH = 11

    ctx.font = '9px monospace'
    for (let i = 0; i < HULL_SECTION_ORDER.length; i++) {
      const section = HULL_SECTION_ORDER[i]!
      const col = i % 2
      const row = Math.floor(i / 2)
      const sx = x + col * (cellW + 5)
      const sy = y + row * rowH
      const ratio = sections[section]

      ctx.fillStyle = '#94a3b8'
      ctx.fillText(HULL_SECTION_LABELS[section], sx, sy + 7)

      const barX = sx + 27
      const barY = sy + 2
      const barW = 36
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(barX, barY, barW, 5)
      ctx.fillStyle = durabilityColor(ratio)
      ctx.fillRect(barX, barY, barW * ratio, 5)
      ctx.strokeStyle = 'rgba(148,163,184,0.25)'
      ctx.lineWidth = 0.5
      ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, 4)
    }
  }

  private renderSpeedIndicator(player: ShipEntity, x: number, y: number): void {
    const { ctx } = this
    const level = player.speedLevel
    const knots = Math.abs(player.speed * KNOTS_PER_UNIT)
    const targetKnots = Math.abs(player.targetSpeed * KNOTS_PER_UNIT)
    const label = SPEED_LEVEL_LABEL[level]

    // level label color
    const levelColor: Record<SpeedLevel, string> = {
      full:    '#f87171',
      cruise:  '#fbbf24',
      slow:    '#86efac',
      stop:    '#94a3b8',
      reverse: '#a78bfa',
    }
    ctx.font = 'bold 12px monospace'
    ctx.fillStyle = levelColor[level]
    ctx.fillText(label, x, y)

    // knots
    ctx.font = '11px monospace'
    ctx.fillStyle = '#94a3b8'
    ctx.fillText(`${knots.toFixed(0)} kt → ${targetKnots.toFixed(0)} kt`, x, y + 13)

    // mini speed bar (10 segments for 5 levels × 2 directions)
    const barW = 140
    const barH = 4
    const totalLevels = SPEED_LEVEL_ORDER.length
    const levelIdx = SPEED_LEVEL_ORDER.indexOf(level)
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(x, y + 17, barW, barH)
    // fill from stop (index 1) toward current level
    const stopIdx = SPEED_LEVEL_ORDER.indexOf('stop')
    const segW = barW / (totalLevels - 1)
    if (levelIdx !== stopIdx) {
      const from = Math.min(levelIdx, stopIdx) * segW
      const to   = Math.max(levelIdx, stopIdx) * segW
      ctx.fillStyle = levelColor[level]
      ctx.fillRect(x + from, y + 17, to - from, barH)
    }
    // stop marker
    ctx.fillStyle = '#64748b'
    ctx.fillRect(x + stopIdx * segW - 1, y + 16, 2, barH + 2)
  }

  private renderRadar(state: CombatState, player: ShipEntity, _worldSize: number, map?: ClickRegion): void {
    const { ctx, canvas } = this
    const rSize = map?.w ?? RADAR_SIZE
    const rX = map?.x ?? canvas.width - RADAR_PAD - RADAR_SIZE
    const rY = map?.y ?? canvas.height - rSize - commandLayout(canvas.width).height - 2 - RADAR_PAD

    // background
    ctx.fillStyle = '#020812'
    ctx.strokeStyle = '#1e4a6a'
    ctx.lineWidth = 1.5
    roundRect(ctx, rX, rY, rSize, rSize, 6)
    ctx.fill(); ctx.stroke()
    ctx.save()
    roundRect(ctx, rX, rY, rSize, rSize, 6)
    ctx.clip()

    const cX = rX + rSize / 2
    const cY = rY + rSize / 2
    const radarR = rSize / 2
    const sweepAngle = (state.tick * 0.055) % (Math.PI * 2)

    const toRadar = (wx: number, wy: number): [number, number] => [
      cX + ((wx - player.pos.x) / RADAR_WORLD_RANGE) * radarR,
      cY + ((wy - player.pos.y) / RADAR_WORLD_RANGE) * radarR,
    ]
    const isInRadarRange = (wx: number, wy: number, margin = 0): boolean => {
      const dx = wx - player.pos.x
      const dy = wy - player.pos.y
      return dx * dx + dy * dy <= (RADAR_WORLD_RANGE + margin) * (RADAR_WORLD_RANGE + margin)
    }
    const sweepStrength = (sx: number, sy: number): number => {
      const angle = Math.atan2(sy - cY, sx - cX)
      const diff = angularDistance(angle, sweepAngle)
      return Math.max(0, 1 - diff / 0.42)
    }

    // land masses
    for (const land of state.mapObstacles) {
      if (!isInRadarRange(land.x, land.y, Math.max(land.rx, land.ry))) continue

      if (land.points && land.points.length >= 3) {
        // Outer glow ring (scaled 8% out from center)
        ctx.beginPath()
        land.points.forEach((p, i) => {
          const [sx, sy] = toRadar(land.x + (p.x - land.x) * 1.08, land.y + (p.y - land.y) * 1.08)
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy)
        })
        ctx.closePath()
        ctx.strokeStyle = 'rgba(125,211,252,0.22)'
        ctx.lineWidth = 1.5
        ctx.stroke()

        // Filled polygon
        ctx.beginPath()
        land.points.forEach((p, i) => {
          const [sx, sy] = toRadar(p.x, p.y)
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy)
        })
        ctx.closePath()
        ctx.fillStyle = 'rgba(132,204,22,0.20)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(190,242,100,0.48)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      } else {
        const [lx, ly] = toRadar(land.x, land.y)
        const rx = (land.rx / RADAR_WORLD_RANGE) * radarR
        const ry = (land.ry / RADAR_WORLD_RANGE) * radarR

        ctx.beginPath()
        ctx.ellipse(lx, ly, rx * 1.18, ry * 1.18, 0, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(125,211,252,0.22)'
        ctx.lineWidth = 2
        ctx.stroke()

        ctx.beginPath()
        ctx.ellipse(lx, ly, rx * 1.08, ry * 1.08, 0, 0, Math.PI * 2)
        ctx.strokeStyle = 'rgba(186,230,253,0.18)'
        ctx.lineWidth = 1
        ctx.stroke()

        ctx.beginPath()
        ctx.ellipse(lx, ly, rx, ry, 0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(132,204,22,0.20)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(190,242,100,0.48)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      }
    }

    // sweep rings
    ctx.strokeStyle = 'rgba(0,200,80,0.15)'
    ctx.lineWidth = 1
    for (const r of [0.25, 0.5, 0.75, 1]) {
      ctx.beginPath()
      ctx.arc(rX + rSize / 2, rY + rSize / 2, (rSize / 2) * r, 0, Math.PI * 2)
      ctx.stroke()
    }

    // crosshair
    ctx.strokeStyle = 'rgba(0,200,80,0.12)'
    ctx.beginPath()
    ctx.moveTo(rX + rSize / 2, rY)
    ctx.lineTo(rX + rSize / 2, rY + rSize)
    ctx.moveTo(rX, rY + rSize / 2)
    ctx.lineTo(rX + rSize, rY + rSize / 2)
    ctx.stroke()

    // detection range ring
    const detR = (effectiveDetectionRange(player.detectionRange, state.weather) / RADAR_WORLD_RANGE) * radarR
    ctx.beginPath()
    ctx.arc(cX, cY, detR, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(20,200,160,0.45)'
    ctx.lineWidth = 1
    ctx.setLineDash([4, 3])
    ctx.stroke()
    ctx.setLineDash([])

    const liveEnemyIds = new Set<string>()
    const knownEnemyIds = new Set<string>(state.enemyContacts.keys())
    for (const entity of state.entities.values()) {
      if (entity.kind !== 'ship' && entity.kind !== 'aircraft') continue
      const ship = entity as ShipEntity
      if (ship.destroyed || ship.team === 'player') continue

      liveEnemyIds.add(ship.id)
      if (!state.detectedByPlayer.has(ship.id)) continue
      knownEnemyIds.add(ship.id)
      if (!isInRadarRange(ship.pos.x, ship.pos.y)) continue
      const [bx, by] = toRadar(ship.pos.x, ship.pos.y)
      if (sweepStrength(bx, by) > 0.72) {
        this.radarContacts.set(ship.id, {
          tick: state.tick,
          stage: state.stage,
          x: ship.pos.x,
          y: ship.pos.y,
          templateId: ship.templateId,
        })
      }
    }
    for (const [id, contact] of this.radarContacts) {
      if (contact.stage !== state.stage || !liveEnemyIds.has(id) || !knownEnemyIds.has(id) || state.tick - contact.tick > RADAR_CONTACT_TICKS || contact.tick > state.tick) {
        this.radarContacts.delete(id)
      }
    }

    // rotating radar sweep
    ctx.save()
    ctx.beginPath()
    ctx.rect(rX, rY, rSize, rSize)
    ctx.clip()
    ctx.globalCompositeOperation = 'screen'
    const sweepSteps = 7
    for (let i = 0; i < sweepSteps; i++) {
      const width = 0.12 + i * 0.055
      const alpha = 0.18 * (1 - i / sweepSteps)
      ctx.beginPath()
      ctx.moveTo(cX, cY)
      ctx.arc(cX, cY, radarR, sweepAngle - width, sweepAngle - width * 0.18)
      ctx.closePath()
      ctx.fillStyle = `rgba(74,222,128,${alpha})`
      ctx.fill()
    }
    const sx = cX + Math.cos(sweepAngle) * radarR
    const sy = cY + Math.sin(sweepAngle) * radarR
    const sweepGrad = ctx.createLinearGradient(cX, cY, sx, sy)
    sweepGrad.addColorStop(0, 'rgba(134,239,172,0.08)')
    sweepGrad.addColorStop(0.75, 'rgba(74,222,128,0.48)')
    sweepGrad.addColorStop(1, 'rgba(187,247,208,0.85)')
    ctx.beginPath()
    ctx.moveTo(cX, cY)
    ctx.lineTo(sx, sy)
    ctx.strokeStyle = sweepGrad
    ctx.lineWidth = 1.7
    ctx.stroke()
    ctx.restore()

    // scanned enemy afterimages
    for (const contact of this.radarContacts.values()) {
      const age = state.tick - contact.tick
      if (age < 0 || age > RADAR_CONTACT_TICKS) continue
      if (!isInRadarRange(contact.x, contact.y)) continue
      const fade = 1 - age / RADAR_CONTACT_TICKS
      const [bx, by] = toRadar(contact.x, contact.y)
      const isCruiser = contact.templateId === 'hull.cruiser.basic'
      const isBoss = contact.templateId === 'hull.enemy.boss.dreadnought'
      const outer = isBoss ? 8 : isCruiser ? 5.5 : 3.5
      const inner = isBoss ? 4 : isCruiser ? 3 : 2

      ctx.beginPath()
      ctx.arc(bx, by, outer, 0, Math.PI * 2)
      ctx.fillStyle = isBoss
        ? `rgba(216,70,239,${fade * 0.26})`
        : isCruiser
          ? `rgba(251,146,60,${fade * 0.24})`
          : `rgba(239,68,68,${fade * 0.22})`
      ctx.fill()

      ctx.beginPath()
      ctx.arc(bx, by, inner, 0, Math.PI * 2)
      ctx.fillStyle = isBoss
        ? `rgba(232,121,249,${fade * 0.78})`
        : isCruiser
          ? `rgba(251,146,60,${fade * 0.72})`
          : `rgba(248,113,113,${fade * 0.68})`
      ctx.fill()
    }

    // buildings / bases
    for (const entity of state.entities.values()) {
      if (entity.kind !== 'building') continue
      const building = entity as BuildingEntity
      if (building.destroyed) continue
      if (!state.detectedByPlayer.has(building.id)) continue
      if (!isInRadarRange(building.pos.x, building.pos.y, building.radius)) continue

      const [bx, by] = toRadar(building.pos.x, building.pos.y)
      const pulse = sweepStrength(bx, by)
      const size = building.templateId.includes('command') ? 5 : 4
      ctx.fillStyle = building.team === 'enemy'
        ? `rgba(250,204,21,${0.68 + pulse * 0.32})`
        : `rgba(148,163,184,${0.55 + pulse * 0.30})`
      ctx.strokeStyle = building.templateId.includes('radar') ? '#67e8f9' : 'rgba(15,23,42,0.85)'
      ctx.lineWidth = 1
      ctx.fillRect(bx - size / 2, by - size / 2, size, size)
      ctx.strokeRect(bx - size / 2 + 0.5, by - size / 2 + 0.5, size - 1, size - 1)
    }

    // enemy blips
    for (const entity of state.entities.values()) {
      if (entity.kind !== 'ship' && entity.kind !== 'aircraft') continue
      const ship = entity as ShipEntity
      if (ship.destroyed) continue
      if (ship.team === 'player' || !state.detectedByPlayer.has(ship.id)) continue
      if (!isInRadarRange(ship.pos.x, ship.pos.y)) continue

      const [bx, by] = toRadar(ship.pos.x, ship.pos.y)
      const isCruiser = ship.templateId === 'hull.cruiser.basic'
      const isBoss = ship.templateId === 'hull.enemy.boss.dreadnought'
      const pulse = sweepStrength(bx, by)
      const contact = this.radarContacts.get(ship.id)
      const contactFade = contact && contact.stage === state.stage
        ? Math.max(0, 1 - (state.tick - contact.tick) / RADAR_CONTACT_TICKS)
        : 0
      const signal = Math.max(pulse, contactFade * 0.55)

      // スイープ前（未探知）は描画しない
      if (signal <= 0) continue

      // pulsing outer ring
      ctx.beginPath()
      ctx.arc(bx, by, isBoss ? 7 + signal * 2 : isCruiser ? 5 + signal * 1.5 : 3 + signal, 0, Math.PI * 2)
      ctx.fillStyle = isBoss
        ? `rgba(216,70,239,${signal * 0.56})`
        : isCruiser
          ? `rgba(251,146,60,${signal * 0.52})`
          : `rgba(239,68,68,${signal * 0.48})`
      ctx.fill()

      ctx.beginPath()
      ctx.arc(bx, by, isBoss ? 4 : isCruiser ? 3 : 2, 0, Math.PI * 2)
      ctx.fillStyle = isBoss
        ? `rgba(232,121,249,${signal * 0.78})`
        : isCruiser
          ? `rgba(251,146,60,${signal * 0.72})`
          : `rgba(248,113,113,${signal * 0.70})`
      ctx.fill()
    }

    // player blip
    plotOrders(ctx, state, toRadar)
    const [px, py] = toRadar(player.pos.x, player.pos.y)
    ctx.beginPath()
    ctx.arc(px, py, 3, 0, Math.PI * 2)
    ctx.fillStyle = '#60a5fa'
    ctx.fill()
    ctx.restore()

    // label
    ctx.fillStyle = 'rgba(0,200,80,0.6)'
    ctx.font = map ? 'bold 11px sans-serif' : '9px monospace'
    ctx.textAlign = 'right'
    ctx.fillText(map ? '全図へ ›' : 'RADAR', rX + rSize - 4, rY + 12)
    ctx.fillStyle = 'rgba(148,225,180,0.55)'
    ctx.textAlign = 'left'
    ctx.fillText(`${(RADAR_WORLD_RANGE / 1000).toFixed(1)}km`, rX + 5, rY + rSize - 6)
    ctx.textAlign = 'left'
  }

  private renderGlobalMap(state: CombatState, player: ShipEntity, nav: Navigation, worldSize: number, map?: ClickRegion): void {
    const { ctx, canvas } = this
    const mSize = map?.w ?? RADAR_SIZE
    const mX = map?.x ?? Math.max(RADAR_PAD, canvas.width - RADAR_PAD * 2 - RADAR_SIZE * 2)
    const mY = map?.y ?? canvas.height - mSize - commandLayout(canvas.width).height - 2 - RADAR_PAD

    ctx.fillStyle = '#020812'
    ctx.strokeStyle = '#1e4a6a'
    ctx.lineWidth = 1.5
    roundRect(ctx, mX, mY, mSize, mSize, 6)
    ctx.fill(); ctx.stroke()

    ctx.save()
    roundRect(ctx, mX, mY, mSize, mSize, 6)
    ctx.clip()

    const scale = mSize / worldSize
    const toMap = (wx: number, wy: number): [number, number] => [
      mX + wx * scale,
      mY + wy * scale,
    ]

    // grid lines
    ctx.strokeStyle = 'rgba(0,200,80,0.07)'
    ctx.lineWidth = 0.5
    const gridStep = worldSize / 4
    for (let i = 1; i < 4; i++) {
      const gx = mX + i * gridStep * scale
      const gy = mY + i * gridStep * scale
      ctx.beginPath(); ctx.moveTo(gx, mY); ctx.lineTo(gx, mY + mSize); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(mX, gy); ctx.lineTo(mX + mSize, gy); ctx.stroke()
    }

    // islands
    for (const land of state.mapObstacles) {
      if (land.points && land.points.length >= 3) {
        ctx.beginPath()
        land.points.forEach((p, i) => {
          const [lx, ly] = toMap(p.x, p.y)
          if (i === 0) ctx.moveTo(lx, ly); else ctx.lineTo(lx, ly)
        })
        ctx.closePath()
        ctx.fillStyle = 'rgba(132,204,22,0.35)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(190,242,100,0.55)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      } else {
        const [lx, ly] = toMap(land.x, land.y)
        const rx = land.rx * scale
        const ry = land.ry * scale
        ctx.beginPath()
        ctx.ellipse(lx, ly, Math.max(rx, 1.5), Math.max(ry, 1.5), 0, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(132,204,22,0.35)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(190,242,100,0.55)'
        ctx.lineWidth = 0.8
        ctx.stroke()
      }
    }

    // player blip
    plotEnemies(ctx, nav, toMap, mSize)
    plotOrders(ctx, state, toMap)
    const [px, py] = toMap(player.pos.x, player.pos.y)
    ctx.beginPath()
    ctx.arc(px, py, 3.5, 0, Math.PI * 2)
    ctx.fillStyle = '#60a5fa'
    ctx.fill()

    // heading tick
    const tickLen = 7
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px + Math.cos(player.angle) * tickLen, py + Math.sin(player.angle) * tickLen)
    ctx.strokeStyle = '#93c5fd'
    ctx.lineWidth = 1.5
    ctx.stroke()

    ctx.restore()

    ctx.fillStyle = 'rgba(0,200,80,0.6)'
    ctx.font = map ? 'bold 11px sans-serif' : '9px monospace'
    ctx.textAlign = 'right'
    ctx.fillText(map ? '索敵へ ›' : 'MAP', mX + mSize - 4, mY + 12)
    ctx.textAlign = 'left'
  }

  private renderSteelPanel(x: number, y: number, w: number, h: number): void {
    const { ctx } = this
    const steel = ctx.createLinearGradient(0, y, 0, y + h)
    steel.addColorStop(0, '#59615c')
    steel.addColorStop(0.06, '#313a37')
    steel.addColorStop(0.94, '#1b2322')
    steel.addColorStop(1, '#0b100f')
    ctx.fillStyle = steel
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = '#778078'
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
    for (const bx of [x + 5, x + w - 6]) {
      for (const by of [y + 5, y + h - 6]) {
        ctx.fillStyle = '#98a095'
        ctx.fillRect(bx, by, 3, 3)
        ctx.fillStyle = '#111714'
        ctx.fillRect(bx, by + 1, 3, 1)
      }
    }
  }

  private renderBridgeInstruments(player: ShipEntity): void {
    const { ctx, canvas } = this
    if (canvas.width < 1000 || canvas.height < 500) return
    const y = canvas.height - commandLayout(canvas.width).height - RADAR_SIZE - RADAR_PAD - 2
    this.renderSteelPanel(12, y, 340, RADAR_SIZE)
    ctx.save()
    ctx.textAlign = 'left'
    ctx.font = 'bold 10px monospace'
    ctx.fillStyle = '#d0b46f'
    ctx.fillText('操艦計器 / BRIDGE', 26, y + 19)
    const cx = 88
    const cy = y + 90
    const radius = 51
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = '#0b1513'
    ctx.fill()
    ctx.strokeStyle = '#889181'
    ctx.lineWidth = 2
    ctx.stroke()
    const speedRatio = Math.min(1, Math.abs(player.speed) / Math.max(0.001, player.maxSpeed))
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (0.75 + i * 0.15)
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * 41, cy + Math.sin(a) * 41)
      ctx.lineTo(cx + Math.cos(a) * 47, cy + Math.sin(a) * 47)
      ctx.strokeStyle = i > 8 ? '#df9b75' : '#a0b49e'
      ctx.lineWidth = 1
      ctx.stroke()
    }
    const a = Math.PI * (0.75 + speedRatio * 1.5)
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(a) * 37, cy + Math.sin(a) * 37)
    ctx.strokeStyle = '#e4c275'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.fillStyle = '#e3e9cf'
    ctx.font = 'bold 18px monospace'
    ctx.fillText(`${Math.abs(player.speed * KNOTS_PER_UNIT).toFixed(1)}`, cx, cy + 20)
    ctx.font = '9px monospace'
    ctx.fillText('KNOTS', cx, cy + 33)
    ctx.textAlign = 'left'
    const heading = ((player.angle * 180 / Math.PI) % 360 + 360) % 360
    ctx.fillStyle = '#e4c275'
    ctx.font = 'bold 22px monospace'
    ctx.fillText(`${Math.round(heading) % 360}°`, 164, y + 52)
    ctx.font = '10px monospace'
    ctx.fillStyle = '#a6b5a5'
    ctx.fillText('針路 / HEADING', 164, y + 69)
    ctx.fillStyle = '#dce5d0'
    ctx.font = 'bold 12px sans-serif'
    ctx.fillText(SPEED_LEVEL_LABEL[player.speedLevel], 164, y + 92)
    this.renderHullSectionStatus(player, 164, y + 108)
    ctx.restore()
  }

  private renderBottomBar(player: ShipEntity): void {
    const { ctx, canvas } = this
    const layout = commandLayout(canvas.width)
    const barH = layout.height
    const y = canvas.height - barH

    this.renderSteelPanel(0, y, canvas.width, barH)
    ctx.strokeStyle = '#172033'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(0, y + 0.5)
    ctx.lineTo(canvas.width, y + 0.5)
    ctx.stroke()

    ctx.textBaseline = 'middle'
    for (const button of layout.buttons) {
      const region = { ...button, y: y + button.y }
      ctx.fillStyle = '#29312f'
      roundRect(ctx, region.x, region.y, region.w, region.h, 4)
      ctx.fill()
      ctx.strokeStyle = '#334155'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.font = 'bold 12px sans-serif'
      ctx.fillStyle = '#f8fafc'
      ctx.textAlign = 'center'
      ctx.fillText(button.label, region.x + region.w / 2, region.y + region.h / 2, region.w - 6)
      this.clickRegions.push(region)
    }
    ctx.font = '10px sans-serif'
    ctx.fillStyle = '#94a3b8'
    ctx.fillText('海面を左長押しで継続射撃 / 数字キーで兵装切替 / ← → 旋回', canvas.width / 2, canvas.height - 9)
    if (canvas.width >= 1000) this.renderBearingTape(player, canvas.width - 236, canvas.height - 40)
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
  }

}


function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const ellipsis = '...'
  let fitted = text
  while (fitted.length > 0 && ctx.measureText(`${fitted}${ellipsis}`).width > maxWidth) {
    fitted = fitted.slice(0, -1)
  }
  return fitted.length > 0 ? `${fitted}${ellipsis}` : ellipsis
}

function angularDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % (Math.PI * 2)
  return Math.min(diff, Math.PI * 2 - diff)
}

function accessKeyForClickRegion(id: string): string | null {
  if (id === 'toggle-all') return 'O'
  if (id === 'toggle-bgm') return 'B'
  if (id === 'toggle-autopilot') return 'N'
  if (id.startsWith('toggle:')) {
    const slot = Number(id.slice(7))
    return slot >= 0 && slot < MAX_WEAPON_SLOTS ? String(slot + 1) : null
  }
  return null
}
