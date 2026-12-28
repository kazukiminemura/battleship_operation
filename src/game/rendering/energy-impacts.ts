import { traceFor } from '../data/extended-weapons'
import { impactFamily } from './attack-style'
import { pulseTravelTicks } from './energy-traces'
import type { BattleLayer } from './battle-layer'
import type { CombatEvent, CombatState } from '../simulation/types'
import type { ImpactSparks } from './impact-sparks'
import { drawImpact } from './impact-light'
import { specialVisual } from './special-visuals'

type Kind = NonNullable<ReturnType<typeof impactFamily>>
// Durations are simulation ticks. Only sustained hits can merge.
const profiles = {
  wave:     { lifetime: 61, extent: 295, priority: 4,   glow: 36, sparks: 61, merge: 7 },
  rail:     { lifetime: 26, extent: 118, priority: 3,   glow: 12, sparks: 21, merge: 0 },
  laser:    { lifetime: 52, extent: 76,  priority: 2,   glow: 18, sparks: 15, merge: 18 },
  pulse:    { lifetime: 15, extent: 62,  priority: 1,   glow: 12, sparks: 15, merge: 0 },
  particle: { lifetime: 30, extent: 107, priority: 2.5, glow: 30, sparks: 30, merge: 0 },
}

export class Impact {
  kind: Kind = 'laser'
  visual: ReturnType<typeof specialVisual>
  event!: CombatEvent
  x = 0
  y = 0
  angle = 0
  age = 0
  first = 0
  radius = 0
  score = 0
  seed = 0
  light = 0
  get progress() { return this.age / profiles[this.kind].lifetime }
  get gravityWell() { return this.visual?.family === 'GW' && this.visual.index === 1 }
  get heat() { return Math.min(1, (this.first - this.age + Math.min(this.age, 6)) / 15) }
}

// Reconstruct from visible history, so pausing and seeking never advance a particle.
export class EnergyImpacts {
  // A single thumbnail can devote more space to the burst than the battle HUD.
  constructor(private readonly framing: 'battle' | 'gallery' = 'battle') {}

  private readonly slots = Array.from({ length: 24 }, () => new Impact())
  count = 0
  private readonly burns = new WeakMap<CombatEvent, { x: number; y: number; angle: number }>()

  // Anchor hot metal in hull coordinates even when several ticks pass between renders.
  recordBurn(e: CombatEvent, state: CombatState) {
    if (e.type !== 'weapon.hit' || !e.targetId || !e.position || impactFamily(e.weaponId) !== 'laser') return
    const ship = state.entities.get(e.targetId)
    if (ship?.kind === 'ship') {
      this.burns.set(e, { x: e.position.x - ship.pos.x, y: e.position.y - ship.pos.y, angle: ship.angle })
    }
  }

  // Insert by priority and recycle the weakest slot once the pool is full.
  private reserve(score: number) {
    let j = this.count
    if (j === this.slots.length && score <= this.slots[j - 1]!.score) return
    if (j < this.slots.length) this.count++
    else j--
    const hit = this.slots[j]!
    while (j && this.slots[j - 1]!.score < score) {
      this.slots[j] = this.slots[j - 1]!
      j--
    }
    this.slots[j] = hit
    hit.score = score
    return hit
  }

  prepare(view: BattleLayer, events: readonly CombatEvent[], tick: number, reduced: boolean, sparks?: ImpactSparks, state?: CombatState) {
    const { chase, project, ctx } = view
    const { width, height } = ctx.canvas
    sparks?.reset(width, height)
    this.count = 0
    eventsLoop: for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i]!
      if (!e.position || (e.type !== 'weapon.hit' && e.type !== 'weapon.missed')) continue
      const kind = impactFamily(e.weaponId)
      if (!kind) continue
      const { lifetime, extent, priority, merge } = profiles[kind]
      const age = tick - e.tick - (kind !== 'wave' && e.launchPosition && traceFor(e.weaponId) === 'beam' ? pulseTravelTicks : 0)
      if (age < 0 || age >= lifetime) continue
      let p = e.position
      const burn = kind === 'laser' && this.burns.get(e)
      const target = burn && e.targetId && state?.entities.get(e.targetId)
      if (burn && target && target.kind === 'ship' && !target.destroyed) {
        const a = target.angle - burn.angle
        p = {
          x: target.pos.x + burn.x * Math.cos(a) - burn.y * Math.sin(a),
          y: target.pos.y + burn.x * Math.sin(a) + burn.y * Math.cos(a),
          z: p.z,
        }
      }
      if (chase && chase.forwardDistance(p.x, p.y) <= 0) continue
      const [x, y] = chase ? chase.project(p.x, p.y, p.z) : project(p.x, p.y)
      const scale = chase ? chase.scaleAt(p.x, p.y, p.z) : view.iso.scale
      const visual = specialVisual(e.weaponId)
      const growth = kind === 'wave' ? 1 : .76 + .08 * (visual?.tier ?? 3)
      const limit = this.framing === 'gallery' ? .32 : kind === 'wave' ? .19 : .085
      const radius = Math.max(5, growth * Math.min(height * limit, extent * scale))
      const margin = radius * 2
      if (x < -margin || y < -margin || x > width + margin || y > height + margin) continue
      const seed = e.position.x * .97 + e.position.y * .37 + e.tick
      // Join successive pulses on one target without restarting the flash.
      if (merge) {
        for (let j = 0; j < this.count; j++) {
          const hit = this.slots[j]!
          if (hit.event.weaponId !== e.weaponId || hit.event.sourceId !== e.sourceId || hit.event.targetId !== e.targetId ||
            age - hit.first > merge || Math.hypot(x - hit.x, y - hit.y) > radius * .8) continue
          if (kind === 'wave') hit.seed = seed
          hit.first = age
          continue eventsLoop
        }
      }
      const score = priority * (1 - age / lifetime) + Math.min(1, radius / 55) +
        (e.sourceId === 'ship.player' || e.targetId === 'ship.player' ? 2 : 0)
      const hit = this.reserve(score)
      if (!hit) continue
      hit.kind = kind
      hit.visual = visual
      hit.event = e
      hit.x = x
      hit.y = y
      hit.radius = radius
      hit.age = hit.first = age
      hit.seed = seed
      hit.angle = 0
      const a = e.launchPosition
      if (a && kind !== 'wave') {
        const [sx, sy] = chase ? chase.project(a.x, a.y, a.z) : project(a.x, a.y)
        hit.angle = Math.atan2(y - sy, x - sx)
      }
    }
    let light = reduced ? .48 : 2.4
    for (let i = 0; i < this.count; i++) {
      const hit = this.slots[i]!
      hit.light = Math.min(light, (reduced ? .28 : 1) * Math.min(1, hit.radius / 18) *
        Math.max(0, 1 - hit.age / profiles[hit.kind].glow))
      light -= hit.light
      if (sparks && !sparks.full && !reduced && hit.radius >= 12) scatter(sparks, hit)
    }
  }

  draw(ctx: CanvasRenderingContext2D, background?: HTMLCanvasElement, reduced = false) {
    for (let i = this.count - 1; i >= 0; i--) {
      drawImpact(ctx, this.slots[i]!, !reduced && i < 3 ? background : undefined, reduced)
    }
  }
}

function scatter(batch: ImpactSparks, hit: Impact) {
  const { kind, age, radius, angle, x, y, seed } = hit
  const rail = kind === 'rail', wave = kind === 'wave', laser = kind === 'laser'
  const tier = hit.visual?.tier ?? 2
  const count = radius < 26 ? 6 : wave ? 58 : rail ? 25 + tier * 5 : laser ? 44 + tier * 5 : 17 + tier * 4
  const t = (wave ? hit.first : age) / profiles[kind].sparks
  if (t >= 1) return
  const tint = hit.visual ? parseInt(hit.visual.color.slice(1), 16) : 0xff7efa
  const { gravityWell } = hit
  const inward = gravityWell && t < .68
  const expansion = gravityWell ? Math.abs(t - .68) / (inward ? .68 : .32) : t
  const drift = laser ? .38 * Math.cos(angle) : 0
  const gravity = laser ? t * t * radius : 0
  const travel = laser || rail ? Math.sqrt(t) : expansion
  for (let i = 0; i < count && !batch.full; i++) {
    const n = Math.sin(seed + i * 71)
    const a = rail ? angle + .58 * n + (i % 6 === 0 ? Math.PI : 0) : seed + i * 2.4 + (inward ? t * 3 : 0)
    const speed = radius * (1.6 + .75 * Math.cos(i * 37))
    const dx = (Math.cos(a) + drift) * speed
    const dy = (laser ? .22 - Math.abs(Math.sin(a)) : Math.sin(a)) * speed
    const distance = laser ? .19 + .48 * Math.abs(n) + travel : travel
    const metal = i % 3 === 0
    const streak = inward ? -.09 : rail ? metal ? .085 : .22 : wave ? .033 : laser ? .11 : .065
    const color = laser ? metal ? 0xffb243 : 0xfff7c7 : rail ? metal ? 0xb8cada : 0xffe59a : wave ? 0x84eaff : tint
    batch.add(x + dx * distance, y + dy * distance + gravity, dx * streak, (dy + 2 * gravity) * streak,
      metal ? 2.6 : 1.3, color, (1 - t) * .92)
  }
}
