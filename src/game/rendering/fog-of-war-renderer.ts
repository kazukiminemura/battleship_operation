import type { CombatState, ShipEntity } from '../simulation/types'
import { observerRange, CONTACT_PERSIST_TICKS } from '../simulation/detection'

import { battleViewport } from './battle-viewport'
import { drawSensorRings, sensorRanges } from './sensor-ranges'

/** Minimal projection context required by the fog renderer. */
interface FogRenderContext {
  chase?: boolean
  ctx: CanvasRenderingContext2D
  canvasWidth: number
  canvasHeight: number
  isoScale: number
  tiltFactor: number
  w2s: (wx: number, wy: number) => [number, number]
}

/**
 * Renders the fog-of-war overlay and enemy ghost blips.
 * Extracted from CanvasRenderer to keep each class focused on one concern.
 */
export class FogOfWarRenderer {
  render(state: CombatState, cx: FogRenderContext): void {
    // The tactical sensor ellipses are map symbols. Both modes share the
    // same visibility filter in visibleScene and the same contact history.
    if (!cx.chase) this.renderDetectionFog(state, cx)
    this.renderEnemyGhosts(state, cx)
  }

  private renderDetectionFog(state: CombatState, cx: FogRenderContext): void {
    const player = state.entities.get('ship.player') as ShipEntity | undefined
    if (!player || player.destroyed) return

    const { ctx, canvasWidth, canvasHeight, isoScale } = cx
    const [px, py] = cx.w2s(player.pos.x, player.pos.y)
    const R = observerRange(player, state.weather) * isoScale * Math.SQRT2

    ctx.save()

    // Clip each escort separately: overlapping detection circles must stay visible.
    for (const ship of state.entities.values()) {
      if (ship.kind !== 'ship' || ship.team !== 'player' || ship.destroyed || ship.id === player.id) continue
      const [x, y] = cx.w2s(ship.pos.x, ship.pos.y)
      const r = observerRange(ship, state.weather) * isoScale * Math.SQRT2
      ctx.beginPath()
      ctx.rect(0, 0, canvasWidth, canvasHeight)
      ctx.moveTo(x + r, y)
      ctx.ellipse(x, y, r, r * cx.tiltFactor, 0, 0, Math.PI * 2)
      ctx.clip('evenodd')
    }

    ctx.beginPath()
    const { top, bottom } = battleViewport(canvasWidth, canvasHeight)
    ctx.rect(0, top, canvasWidth, canvasHeight - top - bottom)
    ctx.save()
    ctx.translate(px, py)
    ctx.scale(1, cx.tiltFactor)     // isometric: y-axis is compressed
    ctx.moveTo(R, 0)
    ctx.arc(0, 0, R, 0, Math.PI * 2)
    ctx.restore()
    ctx.fillStyle = state.weather === 'night' ? 'rgba(2,8,24,0.6)' : 'rgba(2,8,14,0.98)'
    ctx.fill('evenodd')

    // Soft gradient fade at the detection boundary edge.
    ctx.translate(px, py)
    ctx.scale(1, cx.tiltFactor)
    const fade = ctx.createRadialGradient(0, 0, R * 0.72, 0, 0, R * 1.05)
    fade.addColorStop(0, 'rgba(4,14,26,0)')
    fade.addColorStop(1, state.weather === 'night' ? 'rgba(3,14,36,0.42)' : 'rgba(4,14,26,0.88)')
    ctx.beginPath()
    ctx.arc(0, 0, R * 1.08, 0, Math.PI * 2)
    ctx.fillStyle = fade
    ctx.fill()

    ctx.restore()

    ctx.save()
    ctx.globalAlpha = .7
    drawSensorRings(ctx, sensorRanges(player, state.weather), px, py, isoScale * Math.SQRT2, cx.tiltFactor)
    ctx.restore()
  }

  private renderEnemyGhosts(state: CombatState, cx: FogRenderContext): void {
    const { ctx } = cx

    for (const [id, contact] of state.enemyContacts) {
      if (state.detectedByPlayer.has(id)) continue

      const age = state.tick - contact.tick
      if (age < 0 || age >= CONTACT_PERSIST_TICKS) continue

      const fade = 1 - age / CONTACT_PERSIST_TICKS
      const [sx, sy] = cx.w2s(contact.pos.x, contact.pos.y)

      ctx.save()
      ctx.globalAlpha = fade * 0.75
      ctx.translate(sx, sy)
      ctx.scale(1.55, 0.62)
      ctx.beginPath()
      ctx.arc(0, 0, 14, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,80,80,0.18)'
      ctx.fill()
      ctx.strokeStyle = `rgba(255,120,100,${0.7 * fade})`
      ctx.lineWidth = 1.4
      ctx.stroke()
      ctx.restore()

      ctx.save()
      ctx.globalAlpha = fade * 0.85
      ctx.font = 'bold 11px monospace'
      ctx.fillStyle = `rgba(255,160,140,${fade})`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('?', sx, sy - 2)
      ctx.restore()
    }
  }
}
