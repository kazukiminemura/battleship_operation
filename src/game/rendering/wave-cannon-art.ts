import { WAVE_BEAM_TICKS, WAVE_CANNON_ID, WAVE_PULSE_TICKS } from '../data/extended-weapons'
import { waveBeamRays, waveChargeMuzzles } from '../simulation/weapons'
import type { CombatEvent, ShipEntity, Vec3, WeaponState } from '../simulation/types'
import type { BattleLayer } from './battle-layer'
import { visibleRay } from './chase-energy'

type Pen = CanvasRenderingContext2D
const full = Math.PI * 2

export function beamPower(age: number) {
  if (age < 0 || age >= WAVE_BEAM_TICKS) return 0
  return Math.min(1, .8 + age * .2, .45 + (WAVE_BEAM_TICKS - age) / 10)
}

export interface WaveRay {
  start: Vec3
  end: Vec3
  age: number
  weapon?: WeaponState
}

// Project the same full-range path for the overlay and the water.
// One piercing ray may give rise to many independent contact events.
export function collectWaveBeams(ships: readonly ShipEntity[], tick: number) {
  const rays: WaveRay[] = []
  for (const ship of ships) {
    for (let slot = 0; slot < ship.weapons.length; slot++) {
      const weapon = ship.weapons[slot]!
      const active = weapon.waveBeam
      if (!active || tick < active.startedAt || tick >= active.endsAt) continue
      for (const { start, end } of waveBeamRays(ship, slot)) {
        rays.push({ start, end, age: tick - active.startedAt, weapon })
      }
    }
  }
  return rays
}

export function waveSight(weapon: WeaponState | undefined, rays: readonly WaveRay[]) {
  if (!weapon?.waveBeam) return weapon?.waveCharge?.target
  const ray = rays.find(r => r.weapon === weapon)
  if (!ray) return
  const dx = ray.end.x - ray.start.x, dy = ray.end.y - ray.start.y
  const t = Math.min(1, weapon.waveBeam.aimDistance / Math.max(1, Math.hypot(dx, dy)))
  return { x: ray.start.x + dx * t, y: ray.start.y + dy * t, z: 0 }
}

function flare(ctx: Pen, radius: number, violet = false) {
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  halo.addColorStop(0, '#ffffff')
  halo.addColorStop(.16, violet ? '#ede5ff' : '#fffddd')
  halo.addColorStop(.29, violet ? '#b893ffeb' : '#e5ff9bf7')
  halo.addColorStop(.52, violet ? '#8351ff70' : '#6affbd57')
  halo.addColorStop(1, violet ? '#4034ff00' : '#27f0d000')
  ctx.fillStyle = halo
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius)
}

export function drawWaveCharge(view: BattleLayer, pos: Vec3, t: number, reduced: boolean) {
  const { ctx, chase } = view
  if (chase && chase.forwardDistance(pos.x, pos.y) <= 0) return
  const [x, y] = chase ? chase.project(pos.x, pos.y, pos.z) : view.project(pos.x, pos.y)
  const radius = Math.min(72, 26 + (chase?.scaleAt(pos.x, pos.y) ?? view.iso.scale) * 70)
  const outer = radius * (1.45 - .95 * t)
  ctx.save()
  ctx.translate(x, y)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = (.42 + .58 * t) * (reduced ? .5 : 1)
  flare(ctx, radius * (.24 + .76 * t ** 2))
  if (!reduced) {
    ctx.lineWidth = 1 + 1.3 * t
    ctx.strokeStyle = '#cdffcf'
    ctx.beginPath()
    for (let i = 0; i < 42; i++) {
      const u = (t * 2.5 + i * .618) % 1
      const angle = i * 2.4 + t * 2
      const distance = outer * (1 - u ** 2) * (.72 + .3 * Math.sin(i * 5))
      const tail = distance + radius * (.03 + .16 * u * u)
      ctx.moveTo(tail * Math.cos(angle + .06), tail * Math.sin(angle + .06))
      ctx.lineTo(distance * Math.cos(angle), distance * Math.sin(angle))
    }
    ctx.stroke()
    ctx.globalAlpha *= .52
    ctx.beginPath()
    ctx.arc(0, 0, outer * .64, 0, full)
    ctx.stroke()
  }
  ctx.restore()
}

function impact(ctx: Pen, radius: number, age: number, reduced: boolean) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  flare(ctx, radius, true)
  if (!reduced) {
    // Broken electric filaments spread from the hot core into the spray.
    ctx.beginPath()
    for (let i = 0; i < 15; i++) {
      const angle = i * 2.4 + age * .028
      const length = radius * (.68 + .37 * Math.sin(i * 4.13))
      ctx.moveTo(0, 0)
      for (let j = 1; j <= 12; j++) {
        const d = length * j / 12
        const bend = .13 * Math.sin(j * 2.18 + i + age * .92) + .08 * Math.cos(i * j + age)
        ctx.lineTo(Math.cos(angle + bend) * d, Math.sin(angle + bend) * d * .83)
      }
    }
    ctx.lineWidth = radius * .065
    ctx.strokeStyle = '#772aff77'
    ctx.stroke()
    ctx.lineWidth = Math.max(1, radius * .017)
    ctx.strokeStyle = '#ece5ff'
    ctx.stroke()
  }
  ctx.restore()
}

function beam(ctx: Pen, length: number, radius: number, taper: number, age: number, reduced: boolean) {
  const power = beamPower(age)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = power * (reduced ? .66 : 1)
  // The straight core narrows in perspective. Keep the broad corona translucent
  // so the player can see a second target behind the first.
  const near = radius * (.76 + .24 * power), far = near * taper
  const layers = [[3.4, '#34e5fc0a'], [2.8, '#52ffba0f'], [2.2, '#99ff521b'], [1.66, '#aeff533a'],
    [1.29, '#bdff66b8'], [.95, '#faffbc'], [.59, '#fff']] as const
  for (const [width, color] of layers) {
    const a = near * width, b = far * width
    const glow = ctx.createLinearGradient(0, 0, length, 0)
    glow.addColorStop(0, color)
    glow.addColorStop(.83, color)
    glow.addColorStop(1, taper < .4 ? '#caffae00' : color)
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.moveTo(0, -a)
    ctx.lineTo(length, -b)
    ctx.lineTo(length, b)
    ctx.lineTo(0, a)
    ctx.arc(0, 0, a, Math.PI / 2, 1.5 * Math.PI)
    ctx.closePath()
    ctx.fill()
  }
  if (!reduced) {
    if (age < 10) {
      ctx.save()
      ctx.globalAlpha *= (1 - age / 10) ** 2
      ctx.strokeStyle = '#caffed'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(age * near * .65, 0, near * (1 + age * .15), near * (2 + age * .4), 0, 0, full)
      ctx.stroke()
      ctx.restore()
    }
    ctx.lineWidth = 1.15
    ctx.strokeStyle = '#deffbcb0'
    ctx.beginPath()
    for (const side of [-1, 1]) {
      ctx.moveTo(0, 0)
      const span = Math.min(length, Math.hypot(ctx.canvas.width, ctx.canvas.height) * 1.6)
      const count = Math.ceil(span / 5)
      for (let i = 1; i <= count; i++) {
        const x = span * i / count
        const u = x / length
        const edge = 1.39 + .37 * Math.sin(x * .1 - age * .78) + .19 * Math.sin(i * 2.34 + age)
        ctx.lineTo(x, (near + (far - near) * u) * side * edge * Math.min(1, x / 25, (1 - u) * 8))
      }
    }
    ctx.stroke()
  }
  flare(ctx, radius * 4)
}

export function renderWaveCannons(view: BattleLayer, ships: readonly ShipEntity[], effects: readonly CombatEvent[],
  tick: number, reduced: boolean, rays: readonly WaveRay[]) {
  const { ctx, chase, project } = view
  for (const ship of ships) {
    for (let slot = 0; slot < ship.weapons.length; slot++) {
      const charging = ship.weapons[slot]!.waveCharge
      if (!charging) continue
      const t = (tick - charging.startedAt) / (charging.fireAt - charging.startedAt)
      if (t >= 0 && t < 1) {
        for (const muzzle of waveChargeMuzzles(ship, slot)) drawWaveCharge(view, muzzle, t, reduced)
      }
    }
  }
  const radius = Math.min(22, Math.max(7, ctx.canvas.height * .017))
  for (const { start: a, end: b, age } of rays) {
    const ray = chase ? visibleRay(chase, a, b) : { start: project(a.x, a.y), end: project(b.x, b.y) }
    if (!ray) continue
    const { start: [x, y], end: [tx, ty] } = ray
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.atan2(ty - y, tx - x))
    const taper = chase ? Math.max(.13, Math.min(1, chase.scaleAt(b.x, b.y) / chase.scaleAt(a.x, a.y))) : 1
    const width = chase ? radius : radius * Math.min(1, .4 + 2.3 * view.iso.scale)
    beam(ctx, Math.hypot(tx - x, ty - y), width, taper, age, reduced)
    ctx.restore()
  }
  for (let i = effects.length - 1; i >= 0; i--) {
    const event = effects[i]!
    const age = tick - event.tick
    if (age >= WAVE_PULSE_TICKS) break
    if (age < 0 || event.weaponId !== WAVE_CANNON_ID || !event.position ||
      (event.type !== 'weapon.hit' && event.type !== 'weapon.missed')) continue
    const { x, y, z } = event.position
    if (chase && chase.forwardDistance(x, y) <= 0) continue
    const [tx, ty] = chase ? chase.project(x, y, z) : project(x, y)
    const size = radius * (3.6 + .9 * Math.sqrt(age / WAVE_PULSE_TICKS))
    if (tx < -size || ty < -size || tx > ctx.canvas.width + size || ty > ctx.canvas.height + size) continue
    ctx.save()
    ctx.translate(tx, ty)
    ctx.globalAlpha = (1 - .48 * age / WAVE_PULSE_TICKS) * (reduced ? .55 : 1)
    impact(ctx, size, age, reduced)
    ctx.restore()
  }
}
