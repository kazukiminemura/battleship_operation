import { battleViewport, hudLayout } from '../rendering/battle-viewport'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import type { CombatState } from '../simulation/types'
import type { Project } from './enemy-navigation'

const styles = {
  sighted: { text: 'BOSS 発見', color: '#ff9ae4', seconds: 2.5 },
  engaged: { text: 'BOSS 交戦開始', color: '#ff956a', seconds: 2 },
  sunk: { text: 'BOSS 撃破', color: '#ffdf79', seconds: 2.5 },
}
type Phase = keyof typeof styles

/** Observe each combat tick, even when a slow frame includes the final hit. */
export class BossAlert {
  private phase?: Phase
  private start = 0
  private id?: string
  private lastSeen = -Infinity

  reset() {
    this.phase = undefined
    this.id = undefined
    this.lastSeen = -Infinity
  }

  update(state: CombatState, fighting: boolean) {
    if (this.phase === 'sunk') return
    for (const event of state.eventLog) {
      if (event.type !== 'entity.destroyed' || !event.targetId) continue
      const target = state.entities.get(event.targetId)
      if (target?.kind === 'ship' && target.templateId === 'hull.enemy.boss.dreadnought') {
        this.id = target.id
        this.phase = 'sunk'
        this.start = state.tick
        return
      }
    }
    for (const id of state.detectedByPlayer) {
      const ship = state.entities.get(id)
      if (ship?.kind !== 'ship' || ship.destroyed || ship.templateId !== 'hull.enemy.boss.dreadnought') continue
      this.id = id
      this.lastSeen = state.tick
      if (!this.phase || (this.phase === 'sighted' && fighting)) {
        this.phase = fighting ? 'engaged' : 'sighted'
        this.start = state.tick
      }
      break
    }
  }

  current(state: CombatState) {
    if (!this.phase || !this.id) return
    const sunk = this.phase === 'sunk'
    if (!sunk && (!state.detectedByPlayer.has(this.id) || state.missionResult !== 'none')) return
    const style = styles[this.phase]
    const t = (state.tick - this.start) / (style.seconds * TICKS_PER_SECOND)
    if (t < 0 || t >= 1) return
    const ship = state.entities.get(this.id)
    // Never point to a hidden ship killed by a distant salvo.
    const pos = ship?.kind === 'ship' && (!sunk || this.lastSeen >= this.start - 1) ? ship.pos : undefined
    return { ...style, t, sunk, pos }
  }

  draw(canvas: HTMLCanvasElement, state: CombatState, project: Project) {
    const cue = this.current(state)
    if (!cue) return
    const { width, height, scale } = hudLayout(canvas)
    const ctx = canvas.getContext('2d')!
    const { compact, bottom } = battleViewport(width, height)
    const { t, color, sunk, pos } = cue
    ctx.save()
    ctx.globalAlpha = Math.min(1, (1 - t) * 5)
    ctx.strokeStyle = color
    ctx.lineWidth = 2.5
    if (pos) {
      const [x, y] = project(pos.x, pos.y)
      ctx.save()
      ctx.translate(x, y)
      const pulse = (t * 2) % 1
      const radius = sunk ? 25 + 140 * (1 - (1 - t) ** 3) : 38 + 52 * (1 - pulse) ** 3
      ctx.globalAlpha *= sunk ? 1 - t : 1 - pulse ** 4
      ctx.rotate(sunk ? 0 : t * Math.PI)
      for (let i = 0; i < (sunk ? 24 : 4); i++) {
        ctx.rotate(Math.PI / (sunk ? 12 : 2))
        ctx.beginPath()
        if (sunk) {
          ctx.moveTo(radius * .76, 0)
          ctx.lineTo(radius * (i % 2 ? 1.1 : .94), 0)
        } else ctx.arc(0, 0, radius, -.49, .49)
        ctx.stroke()
      }
      if (sunk) {
        ctx.beginPath()
        ctx.arc(0, 0, radius, 0, 2 * Math.PI)
        ctx.stroke()
      }
      ctx.restore()
    }

    ctx.scale(scale, scale)
    // Leave the centre clear for aiming, and the strip below for subtitles.
    const normalY = height - (compact ? bottom + 57 : 154)
    const resultY = height * (compact ? .5 : .70)
    const y = state.missionResult !== 'none' && Math.abs(normalY - resultY) < 76
      ? resultY - 72 : normalY
    const half = Math.min(compact ? 144 : 210, width / 2 - 8)
    const open = 1 - Math.max(0, 1 - t * 7) ** 3
    ctx.translate(width / 2, y)
    ctx.beginPath()
    ctx.rect(-half * open, -24, half * 2 * open, 48)
    ctx.clip()
    const band = ctx.createLinearGradient(-half, 0, half, 0)
    for (const stop of [0, .17, .83, 1]) band.addColorStop(stop, stop === 0 || stop === 1 ? 'transparent' : 'rgba(6,13,25,.94)')
    ctx.fillStyle = band
    ctx.fillRect(-half, -21, half * 2, 42)
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = compact ? 'bold 18px sans-serif' : 'bold 23px sans-serif'
    ctx.fillText(cue.text, 0, 1, half * 1.35)
    for (const side of [-1, 1]) {
      ctx.fillRect(-half * .77, side * 20 - 1, half * 1.54, 2)
      ctx.save()
      ctx.scale(side, 1)
      for (let i = 0; i < 3; i++) {
        const x = half * .72 + i * 9 + (sunk ? 1 : -1) * 9 * Math.sin(t * Math.PI * 4)
        ctx.beginPath()
        ctx.moveTo(x + 6, -8)
        ctx.lineTo(x, 0)
        ctx.lineTo(x + 6, 8)
        ctx.stroke()
      }
      ctx.restore()
    }
    ctx.restore()
  }
}
