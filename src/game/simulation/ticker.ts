export const TICKS_PER_SECOND = 30
const TICK_DT = 1 / TICKS_PER_SECOND

interface TickerOptions {
  getSpeed?: () => number
  onTick: (tick: number) => void
  onRender: (alpha: number) => void
}

export class FixedTicker {
  private accumulator = 0
  private lastTime = 0
  private tickCount = 0
  private running = false
  private rafId = 0

  constructor(private readonly options: TickerOptions) {}

  start(): void {
    this.running = true
    this.lastTime = performance.now()
    this.loop(this.lastTime)
  }

  stop(): void {
    this.running = false
    cancelAnimationFrame(this.rafId)
  }

  private speed() {
    const rate = this.options.getSpeed?.()
    return rate === 2 || rate === 4 ? rate : 1
  }

  private loop = (now: number): void => {
    if (!this.running) return
    const speed = this.speed()
    // Cap wall time before scaling, so even at 10 fps we can advance 12 ticks at 4×.
    const delta = Math.max(0, Math.min(now - this.lastTime, 100)) / 1000 * speed
    this.lastTime = now
    this.accumulator += delta

    // Allow for rounding at exact frame boundaries, e.g. 60 equal frames per second.
    while (this.accumulator >= TICK_DT - 1e-12) {
      this.accumulator = Math.max(0, this.accumulator - TICK_DT)
      this.options.onTick(this.tickCount++)
      if (this.speed() !== speed) {
        // A transition started during a tick. Don't fast-forward the new scene.
        this.accumulator = 0
        break
      }
    }

    const alpha = this.accumulator / TICK_DT
    this.options.onRender(alpha)

    this.rafId = requestAnimationFrame(this.loop)
  }
}
