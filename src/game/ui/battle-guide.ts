import { battleViewport, hudLayout } from '../rendering/battle-viewport'
import { missionProgress } from '../simulation/mission'
import type { CombatState, ShipEntity } from '../simulation/types'
import { battleGuideKey } from '../storage/save-keys'
import type { enemyNavigation, Project } from './enemy-navigation'
import type { ClickRegion } from './hud'

type Contact = ReturnType<typeof enemyNavigation>['nearest']

function battleHint(state: CombatState, player: ShipEntity, compact: boolean, visible: boolean, slot: number) {
  if (state.extraction) {
    return {
      title: '離脱｜帰投案内',
      detail: '水色の円に入ると作戦成功',
      action: player.autoPilot ? '離脱地点へ自動航行中' : compact ? '「操艦」で自動に戻す' : '「MAN NAV」で自動に戻す',
      focus: player.autoPilot ? undefined : 'toggle-autopilot',
    }
  }
  const entering = !!state.entryPath?.length
  const { ships, sunk } = missionProgress(state)
  const title = entering ? '進入｜敵艦' + ships + '隻を撃沈' : '交戦｜残り' + (ships - sunk) + '隻'
  const helm = compact ? '海面の左右を長押しで旋回' : '← → で旋回　W / S で増減速'
  if (!player.autoPilot) {
    return { title, detail: helm, action: compact ? '「操艦」で自動に戻す' : '「MAN NAV」で自動に戻す', focus: 'toggle-autopilot' }
  }
  const rush = state.rush
  const select = compact ? '「兵装選択」で手動射撃' : '数字 1〜8 で手動射撃に切替'
  const detail = entering ? '破線に沿って自動航行中' : !visible ? '自動操艦で敵艦を捜索中'
    : slot < 0 ? select : '敵艦を長押しして連続射撃'
  if (rush?.armed) return { title, detail, action: '予約済み｜射撃可能になると発動' }
  if (rush?.charge === 100) {
    return { title, detail, action: compact ? '「一斉射撃」をタップして予約' : 'F キーで一斉射撃を予約', focus: 'command:rush' }
  }
  if (rush && rush.until > state.tick) return { title, detail, action: '一斉射撃中｜装填速度 ×3' }
  if (slot >= 0) return { title, detail, action: compact ? '「選択解除」で元の設定へ' : '同じ番号か 0 で選択解除' }
  if (player.weapons.every(w => w.autoFire)) return { title, detail, action: '自動射撃 ON｜' + helm }
  return { title, detail, action: compact ? '「全砲自動」で自動に戻す' : '右上の射撃設定で全砲自動へ', focus: 'toggle-all' }
}

export class BattleGuide {
  private open = false
  private autoOpen = false

  start(stage: number) {
    if (stage !== 1) return
    this.open = false
    try { this.autoOpen = !localStorage.getItem(battleGuideKey) }
    catch { this.autoOpen = true }
  }

  finish() {
    this.autoOpen = false
    this.open = false
    try { localStorage.setItem(battleGuideKey, 'done') }
    catch { /* Gameplay continues without persistent preferences. */ }
  }

  toggle() {
    this.autoOpen = false
    if (this.open) this.finish()
    else this.open = true
  }

  draw(ctx: CanvasRenderingContext2D, state: CombatState, player: ShipEntity,
    regions: ClickRegion[], project: Project | undefined, nearest: Contact, slot: number) {
    if (state.stage !== 1 || state.missionResult !== 'none' || player.destroyed) return
    const { width, height } = hudLayout(ctx.canvas)
    const { compact, bottom } = battleViewport(width, height)
    const orders = regions.filter(r => r.id === 'orders').at(-1)
    if (!orders) return
    const shortScreen = compact && height < 500 && width >= 520
    if (this.autoOpen) this.open = !shortScreen
    if (shortScreen && !this.open) {
      const x = width - 150
      ctx.save()
      ctx.fillStyle = '#112b3c'
      ctx.beginPath()
      ctx.roundRect(x, 4, 86, 44, 7)
      ctx.fill()
      ctx.fillStyle = '#ffe19a'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = 'bold 13px sans-serif'
      ctx.fillText('戦闘ガイド', x + 43, 26)
      ctx.restore()
      regions.push({ id: 'battle-guide', x, y: 4, w: 86, h: 44 })
      return
    }
    const { w } = orders
    const h = this.open ? 78 : 30
    const below = orders.y + orders.h + 5
    const beside = below + h > height - bottom - (compact ? 0 : 42)
    const x = beside ? orders.x + w + 8 : orders.x
    const y = beside ? (compact ? 107 : 148) : below
    if (x + w > width) return
    const accent = '#ffe19a'
    ctx.save()
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.font = 'bold 13px sans-serif'
    const panelWidth = this.open ? w : 100
    ctx.fillStyle = 'rgba(3,20,33,.95)'
    ctx.fillRect(x, y, panelWidth, h)
    ctx.strokeStyle = accent
    ctx.lineWidth = 1
    ctx.strokeRect(x + .5, y + .5, panelWidth - 1, h - 1)
    ctx.fillStyle = accent
    if (!this.open) {
      ctx.fillText(compact ? '戦闘ガイド' : 'H  ガイド', x + 12, y + 15)
      regions.push({ id: 'battle-guide', x, y, w: panelWidth, h })
      ctx.restore()
      return
    }
    const enemy = !state.extraction && !state.entryPath?.length && nearest && !nearest.lost ? nearest.pos : undefined
    const hint = battleHint(state, player, compact, !!enemy, slot)
    ctx.fillText(hint.title, x + 10, y + 15, w - 76)
    ctx.fillText(compact ? '閉じる' : 'H 閉じる', x + w - 60, y + 15, 54)
    regions.push({ id: 'battle-guide', x: x + w - 68, y, w: 68, h: compact ? 44 : 32 })
    regions.push({ id: 'orders', x, y, w, h })
    ctx.fillStyle = '#e1f5ff'
    ctx.fillText(hint.detail, x + 10, y + 39, w - 20)
    ctx.fillStyle = accent
    ctx.font = 'bold 15px sans-serif'
    ctx.fillText(hint.action, x + 10, y + 62, w - 20)
    const focus = regions.find(r => r.id === hint.focus)
    ctx.lineWidth = 3
    if (focus) ctx.strokeRect(focus.x + 2, focus.y + 2, focus.w - 4, focus.h - 4)
    if (project && enemy) {
      const [px, py] = project(enemy.x, enemy.y)
      const color = '#ffb89e'
      const clear = (cx: number, cy: number) =>
        cx > 26 && cx < width - 26 && cy > (compact ? 80 : 166) && cy < height - bottom - 30 &&
        !regions.some(r => cx > r.x - 26 && cx < r.x + r.w + 26 && cy > r.y - 26 && cy < r.y + r.h + 26)
      if (clear(px, py)) {
        ctx.strokeStyle = color
        ctx.beginPath()
        ctx.arc(px, py, 24, 0, Math.PI * 2)
        ctx.stroke()
        const [sx, sy] = project(player.pos.x, player.pos.y)
        const side = px < sx ? -1 : 1
        const label = [[px + side * 65, py - 28], [px - side * 65, py - 28], [px, py + 58], [px, py - 58]] as const
        const anchor = label.find(([tx, ty]) => clear(tx, ty) && Math.hypot(tx - sx, ty - sy) > 52)
        if (anchor) {
          const [tx, ty] = anchor
          const angle = Math.atan2(ty - py, tx - px)
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(px + 24 * Math.cos(angle), py + 24 * Math.sin(angle))
          ctx.lineTo(tx, ty)
          ctx.stroke()
          ctx.fillStyle = '#061725'
          ctx.fillRect(tx - 24, ty - 11, 48, 21)
          ctx.fillStyle = color
          ctx.textAlign = 'center'
          ctx.fillText('敵艦', tx, ty)
        }
      }
    }
    ctx.restore()
  }
}
