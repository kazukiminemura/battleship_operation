import type { ShipEntity } from '../simulation/types'
import { WAVE_CHARGE_TICKS } from '../data/extended-weapons'

// The recording includes a short silent gap immediately before ignition.
// The simulation alone decides whether a charge reaches the release point.
const ignition = 1.2

export class WaveCannonAudio {
  buffer?: AudioBuffer
  private charging?: { node: AudioBufferSourceNode; start: number; speed: number }

  stop() {
    this.charging?.node.stop()
    this.charging = undefined
  }

  sync(ctx: BaseAudioContext, destination: AudioNode, ship: ShipEntity, tick: number, speed: number) {
    const charge = !ship.destroyed && ship.weapons.find(w => w.waveCharge)?.waveCharge
    if (!charge || charge.fireAt <= tick) return this.stop()
    if (!this.buffer || (this.charging?.start === charge.startedAt && this.charging.speed === speed)) return
    this.stop()
    const node = ctx.createBufferSource()
    node.buffer = this.buffer
    node.playbackRate.value = speed
    node.connect(destination)
    const offset = ignition * Math.max(0, tick - charge.startedAt) / WAVE_CHARGE_TICKS
    const now = ctx.currentTime
    node.start(now, offset)
    node.stop(now + (ignition - offset) / speed)
    this.charging = { node, start: charge.startedAt, speed }
  }

  fire(ctx: BaseAudioContext, destination: AudioNode) {
    this.stop()
    if (!this.buffer) return
    const node = ctx.createBufferSource()
    node.buffer = this.buffer
    node.connect(destination)
    node.start(ctx.currentTime, ignition)
    return ctx.currentTime + this.buffer.duration - ignition
  }
}
