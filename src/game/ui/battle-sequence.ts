import { battleViewport } from '../rendering/battle-viewport'
import type { CombatState } from '../simulation/types'
import { flagshipSunk, missionProgress } from '../simulation/mission'
import { TICKS_PER_SECOND } from '../simulation/ticker'

const departure = 1.5 * TICKS_PER_SECOND
const aftermath = 3 * TICKS_PER_SECOND

/** Presentation ticks never advance simulation time or change the result. */
export class BattleSequence {
  private remaining = 0
  private ending = false

  start(debug: boolean) {
    this.ending = false
    this.remaining = debug ? 0 : departure
  }

  finish() {
    this.ending = true
    this.remaining = aftermath
  }

  get active() { return this.remaining > 0 }
  get resultsReady() { return this.ending && !this.active }
  get cameraScale() {
    const t = this.ending ? 0 : this.remaining / departure
    return 1 + 2.2 * t * t * (3 - 2 * t)
  }

  step(skip = false) {
    this.remaining = skip ? 0 : Math.max(0, this.remaining - 1)
  }

  frame(state: CombatState): CombatState {
    if (!this.ending) return state
    return { ...state, tick: state.tick + aftermath - this.remaining, eventLog: [] }
  }

  draw(canvas: HTMLCanvasElement, state: CombatState) {
    const { compact } = battleViewport(canvas.width, canvas.height)
    if ((state.stage === 99 || compact) && !this.active) return
    const ctx = canvas.getContext('2d')!
    const { width, height } = canvas
    const p = missionProgress(state)
    const objective = state.flagshipGoal
      ? `敵旗艦撃沈   ${flagshipSunk(state) ? 1 : 0} / 1`
      : state.facilityGoal
        ? `施設破壊 ${p.percent}% / ${state.facilityGoal}%   または   撃沈 ${p.sunk} / ${p.ships}`
        : `敵艦撃沈   ${p.sunk} / ${p.ships}`
    ctx.save()
    ctx.textAlign = 'center'
    if (!this.active) {
      ctx.font = 'bold 13px sans-serif'
      const w = ctx.measureText(objective).width + 32
      ctx.fillStyle = 'rgba(3,19,28,.82)'
      ctx.fillRect((width - w) / 2, 139, w, 26)
      ctx.fillStyle = '#f8de91'
      ctx.fillText(objective, width / 2, 157)
    } else {
      const won = state.missionResult === 'completed'
      const fade = this.ending ? 1 - Math.min(1, this.remaining / 22) : Math.max(0, (this.remaining - 31) / 14)
      ctx.fillStyle = `rgba(2,10,17,${fade})`
      ctx.fillRect(0, 0, width, height)
      const y = Math.round(height * (compact ? .5 : .70))
      const accent = this.ending && !won ? '#ffab88' : '#ffdc8c'
      const band = ctx.createLinearGradient(0, 0, width, 0)
      for (const stop of [0, .32, .68, 1]) band.addColorStop(stop, stop === 0 || stop === 1 ? 'transparent' : 'rgba(3,18,29,.9)')
      ctx.fillStyle = band
      ctx.fillRect(0, y - 41, width, 90)
      ctx.globalAlpha = 1 - fade
      ctx.fillStyle = accent
      ctx.font = 'bold 24px sans-serif'
      ctx.fillText(this.ending ? (won ? '作戦成功' : '作戦失敗') : `出撃   /   ${state.stageName}`, width / 2, y - 10, width - 20)
      ctx.fillStyle = '#eaf4f8'
      ctx.font = 'bold 14px sans-serif'
      ctx.fillText(objective, width / 2, y + 14, width - 20)
      ctx.font = '11px monospace'
      ctx.fillStyle = '#a5bbc2'
      ctx.fillText(compact ? 'タップでスキップ' : 'SPACE  /  スキップ', width / 2, y + 36)
    }
    ctx.restore()
  }
}
