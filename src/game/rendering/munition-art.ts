import type { ProjectileEntity } from '../simulation/types'
import { GUN_PROFILES } from '../simulation/gun-profiles'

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
  ctx.lineTo(0, -width)
  ctx.lineTo(0, width)
  ctx.fill()
}

export function caliberMm(id: string) {
  return GUN_PROFILES[id]?.caliber ?? Number(id.match(/(\d+)mm/)?.[1])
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

let vapor: OffscreenCanvas | undefined
function vaporTexture() {
  if (!vapor) {
    vapor = new OffscreenCanvas(48, 48)
    const pen = vapor.getContext('2d')!
    const g = pen.createRadialGradient(24, 24, 1, 24, 24, 24)
    g.addColorStop(0, '#f0f2eb')
    g.addColorStop(.52, 'rgba(205,213,210,.56)')
    g.addColorStop(1, 'rgba(171,186,188,0)')
    pen.fillStyle = g
    pen.fillRect(0, 0, 48, 48)
  }
  return vapor
}

// Sample fixed emission times so each puff stays behind as the missile advances.
export function drawExhaust(ctx: Pen, age: number, size: number, point: (tick: number) => { hx: number, hy: number }) {
  if (age < 1) return
  const texture = vaporTexture()
  ctx.save()
  for (let tick = Math.max(0, age - 37); tick < age; tick++) {
    const t = (age - tick) / 38
    const { hx, hy } = point(tick)
    const r = size * (2.5 + t * (6 + 2 * Math.sin(tick * 1.23)))
    const dx = t * size * Math.sin(tick * .53) * 3
    const dy = t * size * (Math.cos(tick * .79) * 2 - 4)
    ctx.globalAlpha = .44 * (1 - t) ** 1.45
    ctx.drawImage(texture, hx + dx - r, hy + dy - r, r * 2, r * 2)
  }
  ctx.restore()
}

function missile(ctx: Pen, age: number, rocket: boolean, length: number, diameter: number) {
  const boost = Math.max(0, 1 - age / 18)
  ctx.save()
  ctx.translate(-length * .47, 0)
  ctx.scale(Math.max(.36, length / 16.98), Math.max(.55, diameter / 2.9))
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = '#ffdf90'
  ctx.fillRect(-2, -1, 3, 2)
  streak(ctx, 9 + 9 * boost + 2 * Math.cos(age * 2), 2.35, '#ff7018')
  streak(ctx, 5 + 4 * boost, 1.25, '#fff9bb')
  ctx.restore()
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
  wake.addColorStop(.58, 'rgba(152,211,210,.22)')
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
      ctx.lineTo(-x, (side * (t * 4 + .35) + ripple) * size)
    }
    ctx.stroke()
  }
  ctx.fillStyle = '#ddfffa'
  for (let i = 1; i <= 56; i += 2) {
    const back = i + (age % 2)
    const x = back * speed
    if (x < shaft || x > length) continue
    const t = x / length
    const y = Math.sin((age - back) * 34.31) * (1 + t * 4.2)
    ctx.globalAlpha = .82 * (1 - t)
    ctx.fillRect(-x, y * size, 1.2 * size, .73 * size)
  }
  ctx.restore()
}

export function drawMunition(ctx: Pen, proj: ProjectileEntity, length: number, diameter: number, speed: number, age: number) {
  const id = proj.weaponId ?? ''
  if (proj.weaponType === 'missile' || id.includes('.sam.')) {
    return missile(ctx, age, id.includes('rocket'), length, diameter)
  }
  if (proj.weaponType === 'aa') {
    ctx.globalCompositeOperation = 'lighter'
    streak(ctx, Math.max(3, speed * 1.7), Math.max(.55, diameter / 2), '#ffba52')
    ctx.scale(length / 2.4, diameter / 1.2)
    ctx.fillStyle = '#ffefbb'
    ctx.fillRect(-1.4, -.6, 2.4, 1.2)
    return
  }
  if (proj.weaponType === 'torpedo') {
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
    ctx.scale(length / 9.7, diameter / 3.4)
    fins(ctx, -4.5, 2.6, 3, '#36443e')
    ctx.fillStyle = metal(ctx, 1.7, '#aba990', '#596044', '#202c29')
    ctx.beginPath()
    ctx.ellipse(.7, 0, 3.9, 1.7, 0, 0, tau)
    ctx.fill()
    ctx.fillStyle = '#dfb34c'
    ctx.fillRect(2.4, -1.4, .65, 2.8)
  } else {
    if (proj.weaponType === 'gun' && caliberMm(id)) {
      const tail = length * .55 + Math.min(24, speed * 1.5) + diameter
      streak(ctx, tail, diameter * .62, '#ff7623')
      streak(ctx, tail * .78, diameter * .36, '#fff3a5')
    } else if (isLightGun(id)) {
      // Keep the tracer visible when the projectile itself is smaller than one pixel.
      const tail = Math.min(18, Math.max(6, speed * 1.45))
      streak(ctx, tail, 1.45, '#ff962e')
      streak(ctx, tail * .72, .85, '#fffbd2')
    } else {
      streak(ctx, Math.max(4, speed * 2.1), Math.max(.8, diameter / 2), 'rgba(255,197,100,.95)')
    }
    ctx.scale(length / 8.9, diameter / 2.7)
    shell(ctx)
  }
}
