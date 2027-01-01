import { drawRush } from './rush-hud'
import { selectedWeapon } from '../simulation/player-commands'
import type { CombatState, ShipEntity } from '../simulation/types'
import { isAccessKey } from './accesskeys'
import { getWeaponConfig } from '../simulation/weapon-strategies'
import { battleViewport, hudLayout, screenRegion } from '../rendering/battle-viewport'
import { sensorRanges } from '../rendering/sensor-ranges'
import { operationTarget } from '../simulation/operations'
import { directionLabel, enemyNavigation, type Project } from './enemy-navigation'
import { drawOrders } from './battle-orders'
import { drawTouchHud } from './touch-hud'
import { BattleGuide } from './battle-guide'
import { chartLayout, type ClickRegion, type WeaponMode } from './hud-layout'
import { drawGlobalMap } from './hud-chart'
import { drawRadar, sensorDisplay, type SensorDisplay, type RadarContact } from './hud-radar'
import { accessKeyForClickRegion, drawBottomBar, drawSubtitle, drawTopBar, weaponLabel } from './hud-panels'

export type { ClickRegion, WeaponMode } from './hud-layout'

export class HUD {
  readonly guide = new BattleGuide()
  private readonly ctx: CanvasRenderingContext2D
  private readonly radarContacts = new Map<string, RadarContact>()
  private clickRegions: ClickRegion[] = []
  private showWorld = false
  private display?: SensorDisplay

  switchMap() { if (this.display) this.showWorld = !this.showWorld }

  touchTurnAt(x: number, y: number) {
    if (!battleViewport(this.canvas.width, this.canvas.height).compact) return
    const id = this.clickRegions.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)?.id
    if (id === 'command:turn.left') return 'left' as const
    if (id === 'command:turn.right') return 'right' as const
    if (this.containsPanel(x, y)) return
    if (x <= this.canvas.width * .25) return 'left' as const
    if (x >= this.canvas.width * .75) return 'right' as const
  }

  constructor(private readonly canvas: HTMLCanvasElement, private readonly project?: Project, private readonly unproject?: Project) {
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
    if (this.clickRegions.some(r => (r.id === 'command:rush' || r.id === 'orders' || r.id === 'battle-guide') && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) return true
    const layout = hudLayout(this.canvas)
    const { scale } = layout
    const { bar, chart } = chartLayout(layout, !!this.display)
    return x >= 0 && x <= this.canvas.width &&
      (y <= 138 * scale || y >= bar * scale ||
        (y >= chart.y * scale && x >= chart.x * scale) ||
        (y >= (chart.y - 40) * scale && x >= chart.x * scale && x <= (chart.x + chart.w) * scale))
  }

  checkAccessKey(e: KeyboardEvent): string | null {
    for (const region of this.clickRegions) {
      const key = accessKeyForClickRegion(region.id)
      if (key && isAccessKey(e, key)) return region.id
    }
    return null
  }

  render(state: CombatState, weaponMode: WeaponMode, worldSize: number, bgmEnabled: boolean, subtitle = '', showAccessKeys = false, autoPilot = false, showOrders = true, turn?: 'left' | 'right'): void {
    const player = state.entities.get('ship.player') as ShipEntity | undefined
    if (!player) return

    const display = sensorDisplay(player)
    if (this.display !== display) {
      this.radarContacts.clear()
      this.showWorld = false
      this.display = display
    }

    const v = battleViewport(this.canvas.width, this.canvas.height)
    const canvas = hudLayout(this.canvas)
    const frame = { ctx: this.ctx, canvas, state, player, worldSize, weaponMode }
    const { scale } = canvas
    const worldToScreen = this.project
    const project: Project | undefined = worldToScreen && ((x, y) => {
      const [sx, sy] = worldToScreen(x, y)
      return [sx / scale, sy / scale]
    })
    const nav = enemyNavigation(state, player)
    const selected = selectedWeapon(state, weaponMode)
    const gun = weaponMode < 0 ? player.weapons.find(weapon => weapon?.type === 'gun') : selected
    const gunRange = gun?.type === 'gun' ? getWeaponConfig(gun.id, gun.type).maxRange : 0
    const torpedo = state.sonarContact && this.project
      ? directionLabel(player, state.sonarContact, this.project) : undefined
    const missile = state.missileContact && this.project
      ? directionLabel(player, state.missileContact, this.project) : undefined
    const next = state.entryPath?.[0]
    const objective = next ? { ...next, z: 0 } : operationTarget(state)
    const guidance = objective && this.project
      ? (next ? (state.entryPath?.length === 1 ? '◎ 進入終点　' : '◎ 次の通過点　') : state.extraction ? '◎ 離脱地点　' : '◎ 作戦地点　') + directionLabel(player, {
          pos: objective,
          distance: Math.hypot(objective.x - player.pos.x, objective.y - player.pos.y),
        }, this.project)
      : nav.nearest && nav.nearest !== nav.boss && this.project
      ? (nav.nearest.lost ? '敵艦 最終位置' : `最寄りの敵艦　${nav.nearest.label}`) + '　' + directionLabel(player, nav.nearest, this.project)
      : undefined
    const bossDirection = nav.boss && this.project
      ? directionLabel(player, nav.boss, this.project) + '　耐久 ' + nav.boss.bossHpPercent + '%'
      : undefined
    const renderOrders = () => {
      if (!showOrders) return
      drawOrders(this.ctx, state, this.clickRegions, guidance, bossDirection, torpedo, missile)
      this.guide.draw(this.ctx, state, player, this.clickRegions, project, nav.nearest, weaponMode)
    }
    if (v.compact) {
      this.clickRegions = drawTouchHud(this.ctx, state, player, weaponMode, subtitle, weaponLabel(selected), turn)
      renderOrders()
      const map = this.clickRegions.find(r => r.id === 'switch-map')!
      if (!display) map.id = 'chart'
      if (!display || this.showWorld) drawGlobalMap(frame, !!display, gunRange, this.unproject, map)
      else drawRadar(frame, display, this.radarContacts, map)
      const { visual, radar } = sensorRanges(player, state.weather)
      const y = map.y + map.h
      const ctx = this.ctx
      ctx.save()
      ctx.fillStyle = 'rgba(2,14,27,.92)'
      ctx.fillRect(map.x, y, map.w, 30)
      ctx.font = 'bold 11px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = visual.color
      ctx.fillText('目視(駆逐) ' + (visual.metres / 1000).toFixed(1) + 'km', map.x + map.w / 2, y + 8, map.w - 4)
      ctx.fillStyle = radar.color
      ctx.fillText('電探最大 ' + (radar.metres ? (radar.metres / 1000).toFixed(1) + 'km' : player.systems?.radar ? '妨害中' : '未装備'),
        map.x + map.w / 2, y + 22, map.w - 4)
      ctx.restore()
      this.clickRegions.push({ id: 'sensor-key', x: map.x, y, w: map.w, h: 30 })
      return
    }
    this.clickRegions = []
    this.ctx.save()
    this.ctx.scale(scale, scale)
    this.ctx.textAlign = 'left'
    this.ctx.textBaseline = 'alphabetic'
    drawTopBar(frame, this.clickRegions, bgmEnabled, showAccessKeys, autoPilot)
    if (state.rush && state.missionResult === 'none') this.clickRegions.push(drawRush(this.ctx, state.rush, state.tick))
    if (display) drawRadar(frame, display, this.radarContacts)
    drawGlobalMap(frame, !!display, gunRange, this.unproject)
    drawBottomBar(frame, this.clickRegions)
    renderOrders()
    if (subtitle) drawSubtitle(frame, subtitle)
    this.ctx.restore()
    if (scale !== 1) this.clickRegions = this.clickRegions.map(r => screenRegion(r, scale))
  }
}
