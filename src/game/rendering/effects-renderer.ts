import type { CombatEvent, Entity, WeaponType } from '../simulation/types'
import { shipContactDimensions } from '../simulation/ship-contact'
import { drawBlast } from './blast-art'
import type { WorldToScreen } from './ship-projection'

const hitDiameter: Record<WeaponType, number> = { gun: 236, secondary: 145, aa: 62, missile: 290, torpedo: 335 }

function burst(
  ctx: CanvasRenderingContext2D, x: number, y: number, diameter: number,
  t: number, seed: number, water: boolean,
) {
  if (t < 0 || t >= 1 || x < -diameter || x > ctx.canvas.width + diameter ||
    y < -diameter || y > ctx.canvas.height + diameter) return
  // Light on the ground plane fades sooner than the rising incandescent gases.
  ctx.save()
  ctx.translate(x, y)
  if (t < .44) {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.scale(1.45, .58)
    const r = diameter * (.32 + .66 * t)
    const flash = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    flash.addColorStop(0, '#fff9cf')
    flash.addColorStop(.28, '#ff9a32')
    flash.addColorStop(1, 'rgba(220,58,10,0)')
    ctx.globalAlpha = (1 - t / .44) ** 2
    ctx.fillStyle = flash
    ctx.fillRect(-r, -r, 2 * r, 2 * r)
    ctx.restore()
  }
  if (water && t < .72) {
    ctx.beginPath()
    ctx.ellipse(0, 0, diameter * (.16 + t), diameter * (.06 + .37 * t), 0, 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(201,235,246,${.42 * (1 - t / .72)})`
    ctx.stroke()
  }
  if (!drawBlast(ctx, diameter * t * .11, -diameter * (.09 + t * .21), diameter, t, seed)) {
    ctx.beginPath()
    ctx.arc(0, -t * diameter * .4, diameter * (.12 + .21 * t), 0, Math.PI * 2)
    ctx.fillStyle = t < .35 ? '#ffad39' : 'rgba(47,42,38,.5)'
    ctx.fill()
  }
  if (t < .52) {
    ctx.globalAlpha = 1 - t / .52
    ctx.strokeStyle = '#ffd079'
    ctx.lineWidth = Math.max(.75, diameter * .007)
    ctx.beginPath()
    for (let i = 0; i < 12; i++) {
      const angle = seed + i * 2.4
      const vx = Math.cos(angle) * (.52 + .41 * Math.sin(i * 7.1 + seed))
      const vy = Math.sin(angle) * .49 - .72
      const at = (age: number): [number, number] => [diameter * age * vx, diameter * age * (vy + age * 1.56)]
      ctx.moveTo(...at(Math.max(0, t - .035)))
      ctx.lineTo(...at(t))
    }
    ctx.stroke()
  }
  ctx.restore()
}

export function renderShipExplosions(
  ctx: CanvasRenderingContext2D, iso: { scale: number }, w2s: WorldToScreen,
  events: CombatEvent[], tick: number, entities: Map<string, Entity>,
) {
  const destruction = new Map<string, number>()
  for (const ev of events) {
    if (ev.type === 'entity.destroyed' && ev.targetId) destruction.set(ev.targetId, ev.tick)
  }
  for (const ev of events) {
    if (!ev.position || !ev.targetId || (ev.type !== 'weapon.hit' && ev.type !== 'entity.destroyed')) continue
    const target = entities.get(ev.targetId)
    if (target?.kind !== 'ship' && target?.kind !== 'building') continue
    const age = tick - ev.tick
    const pos = ev.position
    const seed = Math.floor(pos.x + pos.y * 11 + ev.tick)
    const [x, y] = w2s(pos.x, pos.y)
    const water = target.kind === 'ship'
    if (ev.type === 'weapon.hit') {
      if (age >= 42 || destruction.get(target.id) === ev.tick) continue
      const id = ev.weaponId ?? ''
      const type = id.includes('torpedo') ? 'torpedo' : id.includes('missile') ? 'missile'
        : id.includes('secondary') ? 'secondary' : id.includes('aa') ? 'aa' : 'gun'
      burst(ctx, x, y, Math.max(9, hitDiameter[type] * iso.scale), age / 42, seed, water)
      continue
    }
    // Chain the secondary detonations along the actual hull, or across the site.
    const length = target.kind === 'ship' ? shipContactDimensions(target).length : target.radius * 3.2
    const heading = target.kind === 'ship' ? target.angle : 0
    const size = Math.max(36, Math.min(560, 215 + length * .4) * iso.scale)
    for (const [i, offset] of [0, -.26, .24].entries()) {
      const t = (age - i * 9) / 83
      const [px, py] = w2s(pos.x + length * offset * Math.cos(heading), pos.y + length * offset * Math.sin(heading))
      burst(ctx, px, py, size * (i === 0 ? 1 : .74), t, seed + i, water)
    }
  }
}
