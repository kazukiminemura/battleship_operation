import type { CampaignProgress } from '../campaign/progress'
import { campaignPhases, phaseFor } from '../data/campaign-phases'
import { drawAccessKeyHint, isAccessKey } from './accesskeys'
import { roundRect } from '../rendering/canvas-utils'

const BATTLE_KEY = 'SPACE'

interface Region { x: number; y: number; w: number; h: number }

export class StartScreen {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private btnRegion: Region | null = null
  private hovered = false
  private keyboardFocused = false
  private onMoveRef: (e: MouseEvent) => void

  constructor(canvas: HTMLCanvasElement, private readonly resetControl: { show(): void; hide(): void }) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.onMoveRef = (e) => this.onMouseMove(e)
  }

  attach(): void {
    this.resetControl.show()
    this.canvas.addEventListener('mousemove', this.onMoveRef)
    this.keyboardFocused = true
  }

  detach(): void {
    this.resetControl.hide()
    this.canvas.removeEventListener('mousemove', this.onMoveRef)
    this.hovered = false
    this.keyboardFocused = false
  }

  checkKeyDown(e: KeyboardEvent): boolean {
    const matched = e.altKey ? isAccessKey(e, BATTLE_KEY) : (e.code === 'Enter' || e.code === 'Space')
    if (matched) this.keyboardFocused = true
    return matched
  }

  checkClick(e: MouseEvent): boolean {
    if (!this.btnRegion) return false
    const rect = this.canvas.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const r = this.btnRegion
    return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.btnRegion) return
    const rect = this.canvas.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const r = this.btnRegion
    this.hovered = mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h
  }

  render(showAccessKeys = false, campaign?: CampaignProgress): void {
    const { ctx, canvas } = this
    const W = canvas.width
    const H = canvas.height
    const cx = W / 2

    const bg = ctx.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#020d1a')
    bg.addColorStop(1, '#051e38')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)

    ctx.strokeStyle = 'rgba(30,80,130,0.20)'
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

    ctx.textAlign = 'center'
    ctx.fillStyle = '#7dd3fc'
    ctx.font = `bold ${Math.round(Math.min(W * .126, H * .088))}px sans-serif`
    ctx.fillText('BATTLESHIP', cx, H * 0.33)

    ctx.fillStyle = '#38bdf8'
    ctx.font = `bold ${Math.round(Math.min(W * .09, H * .056))}px sans-serif`
    ctx.fillText('OPERATION', cx, H * 0.45)

    ctx.font = `${Math.round(Math.min(W * .042, Math.max(14, H * .026)))}px sans-serif`
    ctx.fillStyle = '#96b5cb'
    const phase = phaseFor(campaign?.stage ?? 1)
    const total = campaignPhases[campaignPhases.length - 1]!.last
    ctx.fillText(`第${phase.number}フェーズ　${phase.name}　／　第${campaign?.stage ?? 1}海域（全${total}海域）`, cx, H * .52, W * .9)
    const caption = campaign && (campaign.unlocked > 1 || campaign.credits > 0)
      ? `第${campaign.laps + 1}周　／　資金 ${campaign.credits.toLocaleString('ja-JP')}`
      : '敵艦を撃沈し、資金と装備を持ち帰れ'
    ctx.fillText(caption, cx, H * .57, W * .9)

    const btnW = Math.min(W * .88, Math.max(240, W * .26))
    const btnH = Math.max(48, Math.min(60, H * .074))
    const btnX = cx - btnW / 2
    const btnY = H * 0.64
    this.btnRegion = { x: btnX, y: btnY, w: btnW, h: btnH }

    const active = this.hovered || this.keyboardFocused
    ctx.fillStyle = active ? '#0284c7' : '#0f2944'
    roundRect(ctx, btnX, btnY, btnW, btnH, 10)
    ctx.fill()
    ctx.strokeStyle = active ? '#38bdf8' : '#1e3a5f'
    ctx.lineWidth = 2
    roundRect(ctx, btnX, btnY, btnW, btnH, 10)
    ctx.stroke()
    ctx.fillStyle = active ? '#ffffff' : '#7dd3fc'
    ctx.font = `bold ${Math.round(btnH * 0.50)}px sans-serif`
    ctx.fillText('BATTLE START', cx, btnY + btnH * 0.67, btnW * .88)
    if (showAccessKeys) drawAccessKeyHint(ctx, BATTLE_KEY, btnX + 8, btnY + 8)

    ctx.fillStyle = '#93acc2'
    ctx.font = `${Math.round(Math.min(.04 * W, Math.max(12, H * .022)))}px sans-serif`
    ctx.fillText(W < 800 || H < 550 ? '戦闘中は一時停止からタイトルへ戻れます' : 'R キーで戦闘中にタイトルへ戻る', cx, H * 0.97)

    // Music credits - 魔王魂
    ctx.fillStyle = '#6f94ab'
    ctx.font = `${Math.round(Math.max(12, H * 0.018))}px sans-serif`
    ctx.fillText('Music: 魔王魂 (maoudamashii.com)', cx, H * 0.93)
  }
}
