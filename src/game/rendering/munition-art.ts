import type { ProjectileEntity } from '../simulation/types'
import { ballisticProfile, GUN_PROFILES } from '../simulation/gun-profiles'
import { drawFlightBody } from './flight-art'
import { specialShot } from './attack-style'
import { galleryGuns } from '../data/yamato-aa'

type Pen = CanvasRenderingContext2D
const tau = Math.PI * 2

function metal(ctx: Pen, r: number, light: string, mid: string, dark: string) {
  const skin = ctx.createLinearGradient(0, -r, 0, r)
  skin.addColorStop(0, mid)
  skin.addColorStop(.23, light)
  skin.addColorStop(.52, mid)
  skin.addColorStop(1, dark)
  return skin
}

function fins(ctx: Pen, x: number, span: number, chord: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  for (const side of [-1, 1]) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x - chord * .2, side * span)
    ctx.lineTo(x + chord * .3, side * span)
    ctx.lineTo(x + chord, 0)
  }
  ctx.fill()
}

function streak(ctx: Pen, length: number, width: number, color: string) {
  const glow = ctx.createLinearGradient(-length, 0, 0, 0)
  glow.addColorStop(0, 'rgba(255,207,116,0)')
  glow.addColorStop(1, color)
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.moveTo(-length, 0)
  ctx.bezierCurveTo(-length * .4, -width * .44, -length * .16, -width, -width, -width * .8)
  ctx.quadraticCurveTo(width, 0, -width, width * .8)
  ctx.bezierCurveTo(-length * .16, width, -length * .4, width * .44, -length, 0)
  ctx.fill()
}

export function caliberMm(id: string) {
  return GUN_PROFILES[id]?.caliber ?? Number(id.match(/(\d+)mm/)?.[1])
}

export function isMachineGun(id: string) {
  return id.startsWith('weapon.aa.machinegun.') || id === galleryGuns.triple.id ||
    id === 'weapon.aa.20mm.dd' || id === 'weapon.aa.ciws.bb'
}

export function isLightGun(id = '') {
  return (id.startsWith('weapon.gun.') || id.startsWith('weapon.secondary.')) &&
    (id.includes('.hayate.') || caliberMm(id) <= 152)
}

// Nominal game dimensions in metres. The artwork below uses local canvas units.
export function munitionDimensions({ weaponType, weaponId: id = '' }: Pick<ProjectileEntity, 'weaponType' | 'weaponId'>) {
  if (id.includes('.sam.')) return { length: 4, diameter: .25 }
  if (weaponType === 'missile') {
    if (id.includes('rocket')) return { length: 2, diameter: Number(id.match(/(\d+)cm/)?.[1] ?? 20) / 100 }
    return { length: 6, diameter: .45 }
  }
  if (id === 'weapon.aircraft.bomb') return { length: 2, diameter: .4 }
  const mm = caliberMm(id)
  if (weaponType === 'torpedo') {
    const diameter = (mm || 610) / 1000
    return { length: diameter * 15, diameter }
  }
  const fallback = id === 'weapon.gun.hayate.forward' ? 76 : weaponType === 'aa' ? 40 : 127
  const diameter = (mm || fallback) / 1000
  return { length: diameter * 4, diameter }
}

function shell(ctx: Pen) {
  ctx.fillStyle = metal(ctx, 1.35, '#e7ede4', '#77837d', '#182429')
  ctx.beginPath()
  ctx.moveTo(-3.7, -1.35)
  ctx.lineTo(.65, -1.35)
  ctx.quadraticCurveTo(3.2, -1.2, 4.5, 0)
  ctx.quadraticCurveTo(3.2, 1.2, .65, 1.35)
  ctx.lineTo(-3.7, 1.35)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#d09855'
  ctx.fillRect(-2.75, -1.38, .74, 2.76)
  ctx.fillStyle = '#ffedaf'
  ctx.fillRect(-4.4, -.86, .93, 1.72)
}

const vapors = new Map<boolean, OffscreenCanvas>()
function vaporTexture(fire = false) {
  const cached = vapors.get(fire)
  if (cached) return cached
  const vapor = new OffscreenCanvas(48, 48)
  const pen = vapor.getContext('2d')!
  const g = pen.createRadialGradient(24, 24, 1, 24, 24, 24)
  g.addColorStop(0, fire ? '#ffdb66' : '#f0f2eb')
  g.addColorStop(.52, fire ? '#ff420591' : 'rgba(205,213,210,.56)')
  g.addColorStop(1, fire ? '#ce261000' : 'rgba(171,186,188,0)')
  pen.fillStyle = g
  pen.fillRect(0, 0, 48, 48)
  vapors.set(fire, vapor)
  return vapor
}

// Sample fixed emission times so each puff stays behind as the missile advances.
export function drawExhaust(ctx: Pen, age: number, size: number, point: (tick: number) => { hx: number, hy: number }) {
  if (age < 1) return
  const texture = vaporTexture()
  ctx.save()
  const head = point(age)
  const tail = point(Math.max(0, age - 37))
  const plume = ctx.createLinearGradient(tail.hx, tail.hy, head.hx, head.hy)
  plume.addColorStop(0, 'rgba(162,198,222,0)')
  plume.addColorStop(.7, 'rgba(203,218,221,.19)')
  plume.addColorStop(1, 'rgba(254,249,230,.45)')
  ctx.beginPath()
  ctx.moveTo(tail.hx, tail.hy)
  for (let tick = Math.max(0, age - 37); tick < age; tick++) {
    const t = (age - tick) / 38
    const { hx, hy } = point(tick)
    const r = size * (2.5 + t * (6 + 2 * Math.sin(tick * 1.23)))
    const dx = t * size * Math.sin(tick * .53) * 3
    const dy = t * size * (Math.cos(tick * .79) * 2 - 4)
    ctx.lineTo(hx + dx, hy + dy)
    ctx.globalAlpha = .44 * (1 - t) ** 1.45
    ctx.drawImage(texture, hx + dx - r, hy + dy - r, r * 2, r * 2)
  }
  ctx.lineTo(head.hx, head.hy)
  ctx.globalAlpha = 1
  ctx.lineJoin = 'round'
  ctx.strokeStyle = plume
  ctx.lineWidth = Math.max(1.2, size * 1.7)
  ctx.stroke()
  ctx.restore()
}

export function drawRocketPlume(ctx: Pen, age: number, length: number, diameter: number) {
  const boost = Math.max(0, 1 - age / 18)
  ctx.save()
  ctx.translate(-length * .47, 0)
  ctx.scale(Math.max(.48, length / 16.98), Math.max(.75, diameter / 2.5))
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = '#ffdf90'
  ctx.fillRect(-2, -1, 3, 2)
  streak(ctx, 16 + 9 * boost + 2 * Math.cos(age * 2), 3.4, '#fb4a12')
  streak(ctx, 10 + 5 * boost, 2.3, '#ffab28')
  streak(ctx, 6 + 3 * boost, 1.5, '#fff9bf')
  ctx.restore()
}

function missile(ctx: Pen, age: number, id: string, length: number, diameter: number) {
  const rocket = id.includes('rocket')
  const sam = id.includes('.sam.')
  drawRocketPlume(ctx, age, length, diameter)
  if (drawFlightBody(ctx, rocket ? 'rocket' : sam ? 'sam' : 'cruise', length)) return
  ctx.scale(length / 16.98, diameter / 2.9)
  fins(ctx, -7.6, 3.7, 4.4, '#849297')
  if (!rocket) fins(ctx, -2, 5, 5, '#a5aeab')
  ctx.fillStyle = metal(ctx, 1.45, '#ffffff', '#c8c8bb', '#384651')
  ctx.fillRect(-8, -1.45, 13, 2.9)
  ctx.fillStyle = '#333f43'
  ctx.fillRect(-8.4, -1.45, 1.1, 2.9)
  ctx.fillStyle = '#b96d36'
  ctx.fillRect(3.4, -1.45, .78, 2.9)
  ctx.fillStyle = metal(ctx, 1.45, '#b5bfb7', '#59605c', '#202b32')
  ctx.beginPath()
  ctx.moveTo(5, -1.45)
  ctx.quadraticCurveTo(12, 0, 5, 1.45)
  ctx.fill()
}

export function drawBubbleWake(ctx: Pen, speed: number, age: number, size: number, shaft: number) {
  const length = Math.min(58, age) * speed
  if (length <= shaft) return
  ctx.save()
  const wake = ctx.createLinearGradient(-length, 0, -shaft, 0)
  wake.addColorStop(0, 'rgba(138,211,213,0)')
  wake.addColorStop(.58, 'rgba(152,211,210,.33)')
  wake.addColorStop(1, 'rgba(229,252,242,.88)')
  ctx.strokeStyle = wake
  ctx.lineCap = 'round'
  for (const side of [-1, 0, 1]) {
    ctx.lineWidth = (side ? .83 : 2) * size
    ctx.beginPath()
    ctx.moveTo(-shaft, 0)
    for (let i = 1; i <= 20; i++) {
      const t = i / 20
      const x = shaft + t * (length - shaft)
      const ripple = Math.sin((age - x / speed) * .63) * t * 1.25
      ctx.lineTo(-x, (side * (Math.sqrt(t) * 6 + .55) + ripple) * size)
    }
    ctx.stroke()
  }
  ctx.fillStyle = wake
  ctx.beginPath()
  const spacing = Math.max(2, size * 2.3, (length - shaft) / 64)
  for (let x = shaft + age * speed % spacing; x < length; x += spacing) {
    const t = x / length
    const seed = (age * speed - x) / spacing
    const y = Math.sin(seed * 13.15) * (1 + Math.sqrt(t) * 6)
    const r = size * (.8 + .38 * Math.sin(seed * 7))
    ctx.moveTo(-x + r, y * size)
    ctx.arc(-x, y * size, r, 0, tau)
  }
  ctx.fill()
  ctx.restore()
}

function drawSpecial(ctx: Pen, kind: NonNullable<ReturnType<typeof specialShot>>, id: string, age: number, speed: number) {
  const upgraded = id.endsWith('.ii') || id.endsWith('.heavy')
  const reach = Math.max(5, Math.min(36, speed * age, speed * 5))
  switch (kind) {
    case 'balloon': {
      const span = upgraded ? 27 : 21
      ctx.strokeStyle = '#c8d6de'
      ctx.lineWidth = .65
      ctx.beginPath()
      ctx.moveTo(-span * .24, 1)
      ctx.lineTo(0, span * .5)
      ctx.lineTo(span * .24, 1)
      ctx.stroke()
      if (!drawFlightBody(ctx, 'balloon', span)) {
        ctx.fillStyle = '#e9e6d8'
        ctx.beginPath()
        ctx.ellipse(0, 0, span * .4, span * .2, 0, 0, tau)
        ctx.fill()
      }
      ctx.translate(0, span * .5)
      drawFlightBody(ctx, 'bomb', span * .45)
      return
    }
    case 'arrow':
      streak(ctx, reach, 1.2, '#fef7aa')
      drawFlightBody(ctx, 'arrow', upgraded ? 26 : 18)
      return
    case 'signal':
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineWidth = 1.2
      ctx.strokeStyle = '#c7a6ff'
      for (let i = 0; i < (upgraded ? 5 : 3); i++) {
        const r = 3 + i * 3 + age % 4
        ctx.beginPath()
        ctx.arc(-r * 1.8 + 6, 0, r, -.78, .78)
        ctx.stroke()
      }
      return
    case 'decoy':
      drawBubbleWake(ctx, speed, age, 1.2, 6)
      streak(ctx, reach, 2.5, '#6be9ee')
      drawFlightBody(ctx, 'torpedo', 14)
      return
    case 'chaff':
      ctx.fillStyle = '#dfedff'
      for (let i = 0; i < (upgraded ? 32 : 18); i++) {
        const t = i / 32
        ctx.globalAlpha = .64 + .34 * Math.cos(age + i * 13)
        ctx.fillRect(-5 - t * reach, Math.sin(i * 7.39) * (2 + t * 10), 1.9, .8)
      }
      ctx.globalAlpha = 1
      missile(ctx, age, 'rocket', 9, 1.5)
      return
    default: {
      const fire = kind === 'flame'
      const foam = kind === 'foam'
      if (fire) ctx.globalCompositeOperation = 'lighter'
      const mist = vaporTexture(fire)
      streak(ctx, reach, fire ? 5 : 3, fire ? '#ff7b0f' : foam ? '#fffdee' : '#77dfff')
      for (let i = 0; i < 26; i++) {
        const t = i / 26
        const y = Math.sin(i * 3.73 + age * .27) * (2 + t * 5)
        const r = (fire ? 5 : foam ? 3.1 : 1.3) * (1 + .34 * Math.cos(i * 4.8))
        ctx.globalAlpha = (1 - t) * .87
        ctx.drawImage(mist, -t * reach - r, y - r, 2 * r, 2 * r)
      }
    }
  }
}

export function drawMunition(ctx: Pen, proj: ProjectileEntity, length: number, diameter: number, speed: number, age: number) {
  const id = proj.weaponId ?? ''
  const special = specialShot(id)
  if (special) return drawSpecial(ctx, special, id, age, speed)
  if (proj.weaponType === 'missile' || id.includes('.sam.')) {
    return missile(ctx, age, id, Math.max(6, length), diameter)
  }
  if (proj.weaponType === 'aa') {
    ctx.globalCompositeOperation = 'lighter'
    if (isMachineGun(id)) {
      // Leave gaps between glints so a burst cannot read as a continuous beam.
      const step = Math.min(12, speed * .65)
      ctx.fillStyle = '#fff6c6'
      ctx.fillRect(-2, -.75, 3, 1.5)
      if (step < 2) return
      for (let i = 0; i < Math.min(age, 3); i++) {
        ctx.fillStyle = i === 0 ? '#fff4af' : i === 1 ? '#ffd47bb0' : '#ffb04660'
        ctx.fillRect(-step * (i + .62), -.5, step * .52, 1)
      }
      return
    }
    const tail = Math.max(4, Math.min(28, speed * 1.7))
    streak(ctx, tail, Math.max(1.25, diameter * .7), '#ff8b25')
    streak(ctx, tail * .7, Math.max(.6, diameter / 2), '#fff7ae')
    if (drawFlightBody(ctx, 'HE', Math.max(3, length))) return
    ctx.scale(length / 2.4, diameter / 1.2)
    ctx.fillStyle = '#ffefbb'
    ctx.fillRect(-1.4, -.6, 2.4, 1.2)
    return
  }
  if (proj.weaponType === 'torpedo') {
    if (drawFlightBody(ctx, 'torpedo', Math.max(6, length))) return
    ctx.scale(length / 13.72, diameter / 2.24)
    ctx.globalAlpha = .82
    fins(ctx, -6, 2.1, 2.8, '#243d40')
    ctx.fillStyle = metal(ctx, 1.12, '#739491', '#374f50', '#0c222c')
    ctx.beginPath()
    ctx.moveTo(-7, 0)
    ctx.lineTo(-4, -1.12)
    ctx.lineTo(5.6, -1.12)
    ctx.arc(5.6, 0, 1.12, -Math.PI / 2, Math.PI / 2)
    ctx.lineTo(-4, 1.12)
    ctx.fill()
    ctx.fillStyle = '#aba47e'
    ctx.fillRect(3.5, -1.12, .65, 2.24)
  } else if (id === 'weapon.aircraft.bomb') {
    if (drawFlightBody(ctx, 'bomb', Math.max(6, length))) return
    ctx.scale(length / 9.7, diameter / 3.4)
    fins(ctx, -4.5, 2.6, 3, '#36443e')
    ctx.fillStyle = metal(ctx, 1.7, '#aba990', '#596044', '#202c29')
    ctx.beginPath()
    ctx.ellipse(.7, 0, 3.9, 1.7, 0, 0, tau)
    ctx.fill()
    ctx.fillStyle = '#dfb34c'
    ctx.fillRect(2.4, -1.4, .65, 2.8)
  } else {
    const kind = ballisticProfile(id)?.shellType ?? 'HE'
    if (proj.weaponType === 'gun' && caliberMm(id)) {
      const tail = length * .55 + Math.min(24, speed * 1.5) + diameter
      const width = Math.max(1.4, diameter * .48)
      streak(ctx, tail, width, kind === 'HE' ? '#ff9132' : '#ffc35e')
      streak(ctx, tail * .86, width * .54, '#fffde0')
    } else if (isLightGun(id)) {
      // Keep the tracer visible when the projectile itself is smaller than one pixel.
      const tail = Math.min(18, Math.max(6, speed * 1.45))
      streak(ctx, tail, 1.45, '#ff962e')
      streak(ctx, tail * .72, .85, '#fffbd2')
    } else {
      streak(ctx, Math.max(4, speed * 2.1), Math.max(.8, diameter / 2), 'rgba(255,197,100,.95)')
    }
    if (drawFlightBody(ctx, kind, Math.max(4, length))) return
    ctx.scale(length / 8.9, diameter / 2.7)
    shell(ctx)
  }
}
