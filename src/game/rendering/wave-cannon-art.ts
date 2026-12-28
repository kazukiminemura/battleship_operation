import { WAVE_BEAM_TICKS } from '../data/extended-weapons'
import { waveBeamRays, waveChargeMuzzles } from '../simulation/weapons'
import type { ShipEntity, Vec3, WeaponState } from '../simulation/types'
import { visualMuzzles } from '../simulation/turret-traverse'
import { elevatedPoint, type BattleLayer } from './battle-layer'
import { visibleRay } from './chase-energy'

type Pen = CanvasRenderingContext2D
const full = Math.PI * 2

export function beamPower(age: number) {
  if (age < 0 || age >= WAVE_BEAM_TICKS) return 0
  return Math.min(1, .8 + age * .2, .45 + (WAVE_BEAM_TICKS - age) / 10)
}

export interface WaveRay {
  start: Vec3
  aimOrigin?: Vec3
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
      for (const { start, end, emitter } of waveBeamRays(ship, slot)) {
        const turret = ship.traverse?.mounts.find(t => t.slot === slot && t.index === emitter.index)
        const tip = turret && visualMuzzles(ship, turret)?.[emitter.barrel]
        rays.push({ start: tip ?? start, aimOrigin: start, end, age: tick - active.startedAt, weapon })
      }
    }
  }
  return rays
}

export function waveSight(weapon: WeaponState | undefined, rays: readonly WaveRay[]) {
  if (!weapon?.waveBeam) return weapon?.waveCharge?.target
  const ray = rays.find(r => r.weapon === weapon)
  if (!ray) return
  const origin = ray.aimOrigin ?? ray.start
  const dx = ray.end.x - origin.x, dy = ray.end.y - origin.y
  const t = Math.min(1, weapon.waveBeam.aimDistance / Math.max(1, Math.hypot(dx, dy)))
  return { x: origin.x + dx * t, y: origin.y + dy * t, z: 0 }
}

function flare(ctx: Pen, radius: number) {
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
  halo.addColorStop(0, '#ffffff')
  halo.addColorStop(.34, '#ffffff')
  halo.addColorStop(.39, '#ffdbff')
  halo.addColorStop(.46, '#ef5cffcc')
  halo.addColorStop(.6, '#be3dff54')
  halo.addColorStop(1, '#9e22ff00')
  ctx.fillStyle = halo
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius)
}

export function drawWaveCharge(view: BattleLayer, pos: Vec3, t: number, reduced: boolean) {
  const { ctx, chase } = view
  if (chase && chase.forwardDistance(pos.x, pos.y) <= 0) return
  const [x, y] = chase ? chase.project(pos.x, pos.y, pos.z) : elevatedPoint(view.project, pos, view.iso.scale)
  const radius = Math.min(72, 26 + (chase?.scaleAt(pos.x, pos.y) ?? view.iso.scale) * 70)
  const outer = radius * (1.45 - .95 * t)
  ctx.save()
  ctx.translate(x, y)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = (.42 + .58 * t) * (reduced ? .5 : 1)
  flare(ctx, radius * (.24 + .76 * t ** 2))
  if (!reduced) {
    ctx.lineWidth = 1 + 1.3 * t
    ctx.strokeStyle = '#ffceff'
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
    ctx.globalAlpha *= .72
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(0, 0, radius * (.14 + .31 * t), radius * (.26 + .57 * t), -.2, 0, full)
    ctx.stroke()
  }
  ctx.restore()
}

function beam(ctx: Pen, length: number, radius: number, taper: number, age: number, reduced: boolean, muzzleVisible: boolean) {
  const power = beamPower(age)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha *= power * (reduced ? .66 : 1)
  // The straight core narrows in perspective. Keep the broad corona translucent
  // so the player can see a second target behind the first.
  const near = radius * (.76 + .24 * power), far = near * taper
  const layers = [[3.4, '#903aff0a'], [2.8, '#ae26ff0f'], [2.2, '#cb26ff1b'], [1.66, '#ef46ff3a'],
    [1.29, '#fa55ff9c'], [.95, '#ffceff'], [.78, '#fff']] as const
  for (const [width, color] of layers) {
    const a = near * width, b = far * width
    const glow = ctx.createLinearGradient(0, 0, length, 0)
    glow.addColorStop(0, color)
    glow.addColorStop(.83, color)
    glow.addColorStop(1, taper < .4 ? '#ffccff00' : color)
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
    if (muzzleVisible && age < 14) {
      ctx.save()
      ctx.globalAlpha *= (1 - age / 14) ** 2
      ctx.strokeStyle = '#ffe0ff'
      ctx.lineWidth = 1.1
      ctx.beginPath()
      ctx.ellipse(age * near * .65, 0, near * (2 + age * .15), near * (3.8 + age * .4), 0, 0, full)
      ctx.stroke()
      ctx.restore()
    }
    // Counter-winding filaments follow the same perspective as the core.
    const span = Math.min(length, Math.hypot(ctx.canvas.width, ctx.canvas.height) * 1.6)
    const count = Math.min(220, Math.ceil(span / 7))
    ctx.lineWidth = Math.max(.75, radius * .075)
    ctx.strokeStyle = '#ffd8ffcb'
    ctx.beginPath()
    for (let strand = 0; strand < 6; strand++) {
      ctx.moveTo(0, 0)
      const side = strand % 2 ? 1 : -1
      for (let i = 1; i <= count; i++) {
        const x = span * i / count
        const u = x / length
        const phase = x * (.026 + strand * .002) - age * .27 + strand * 2.4
        const edge = 1.35 + .35 * Math.sin(phase) + .09 * Math.sin(3.7 * phase)
        ctx.lineTo(x, (near + (far - near) * u) * side * edge * Math.min(1, x / 25, (1 - u) * 8))
      }
    }
    ctx.stroke()
  }
  if (muzzleVisible) flare(ctx, near * (reduced ? 4 : 6.5))
}

export function renderWaveCannons(view: BattleLayer, ships: readonly ShipEntity[],
  tick: number, reduced: boolean, rays: readonly WaveRay[]) {
  const { ctx, chase, project } = view
  for (const ship of ships) {
    for (let slot = 0; slot < ship.weapons.length; slot++) {
      const charging = ship.weapons[slot]!.waveCharge
      if (!charging) continue
      const t = (tick - charging.startedAt) / (charging.fireAt - charging.startedAt)
      if (t >= 0 && t < 1) {
        for (const muzzle of waveChargeMuzzles(ship, slot, true)) drawWaveCharge(view, muzzle, t, reduced)
      }
    }
  }
  const radius = Math.min(22, Math.max(7, ctx.canvas.height * .017))
  const width = chase ? radius : radius * Math.min(1, .4 + 2.3 * view.iso.scale)
  for (const { start: a, end: b, age } of rays) {
    const ray = chase ? visibleRay(chase, a, b) : { start: elevatedPoint(project, a, view.iso.scale), end: project(b.x, b.y) }
    if (!ray) continue
    const { start: [x, y], end: [tx, ty] } = ray
    ctx.save()
    ctx.globalAlpha = 1 / Math.sqrt(rays.length)
    ctx.translate(x, y)
    ctx.rotate(Math.atan2(ty - y, tx - x))
    const taper = chase ? Math.max(.13, Math.min(1, chase.scaleAt(b.x, b.y) / chase.scaleAt(a.x, a.y))) : 1
    beam(ctx, Math.hypot(tx - x, ty - y), width, taper, age, reduced, !chase || chase.forwardDistance(a.x, a.y) > 0)
    ctx.restore()
  }
}
