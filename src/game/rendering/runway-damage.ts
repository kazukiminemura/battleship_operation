type Impact = { along: number; across: number }

// Fractions of the runway length and width, relative to its centre.
export const destructionScars: readonly Impact[] = [
  { along: -.438, across: -.08 }, { along: -.305, across: .19 },
  { along: -.154, across: -.17 }, { along: .015, across: .07 },
  { along: .113, across: -.14 }, { along: .294, across: -.04 },
  { along: .428, across: .16 },
]

const textures = new Map<number, OffscreenCanvas>()

// A fixed set of pavement scars keeps the rubble stationary through camera
// movement. Bake the jagged edges and loose fragments once per variant.
function crater(variant: number): OffscreenCanvas {
  const cached = textures.get(variant)
  if (cached) return cached
  const image = new OffscreenCanvas(192, 192)
  const ctx = image.getContext('2d')!
  ctx.translate(96, 96)
  let state = variant + 1
  const noise = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const soot = ctx.createRadialGradient(0, 0, 6, 0, 0, 91)
  soot.addColorStop(0, '#0c0a09')
  soot.addColorStop(.45, 'rgba(27,19,13,.84)')
  soot.addColorStop(1, 'rgba(43,30,18,0)')
  ctx.fillStyle = soot
  ctx.fillRect(-96, -96, 192, 192)

  for (let i = 0; i < 13; i++) {
    const angle = noise() * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(0, 0)
    const length = 46 + noise() * 43
    for (let r = 20; r < length; r += 7) {
      ctx.lineTo(r * Math.cos(angle) + noise() * 9, r * Math.sin(angle) + noise() * 8)
    }
    ctx.lineWidth = 1 + noise() * 2
    ctx.strokeStyle = 'rgba(12,10,9,.86)'
    ctx.stroke()
  }

  // Broken shoulder, exposed soil and the shadowed interior have different
  // outlines and offsets, so the lit lip is visible only on one side.
  const pit = (radius: number, y: number, colour: string) => {
    ctx.beginPath()
    for (let i = 0; i < 30; i++) {
      const angle = i * Math.PI / 15
      const r = radius * (.67 + noise() * .52)
      ctx.lineTo(Math.cos(angle) * r, y + Math.sin(angle) * r * .87)
    }
    ctx.closePath()
    ctx.fillStyle = colour
    ctx.fill()
  }
  pit(45, 0, '#493d31')
  pit(35, 4, '#786652')
  pit(34, -4, '#100e0d')
  pit(22, 3, '#211b15')
  for (let i = 0; i < 115; i++) {
    const angle = noise() * Math.PI * 2
    const r = 31 + 51 * noise() ** 2
    const x = Math.cos(angle) * r, y = Math.sin(angle) * r
    const size = (1 + 8 * noise()) * (1 - r / 110)
    ctx.fillStyle = noise() > .7 ? '#ad9d86' : noise() > .5 ? '#665c50' : '#181615'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + size * 1.6, y - size * noise())
    ctx.lineTo(x + size * noise(), y + size)
    ctx.fill()
  }
  textures.set(variant, image)
  return image
}

export function drawRunwayDamage(
  ctx: CanvasRenderingContext2D, project: (along: number, across: number) => [number, number],
  runway: number, width: number, damage: number, _tick: number, impacts: readonly Impact[],
): void {
  if ((damage < 1 && !impacts.length) || typeof OffscreenCanvas === 'undefined') return
  const [x, y] = project(0, 0)
  const [ax, ay] = project(1, 0)
  const [bx, by] = project(0, 1)
  ctx.save()
  ctx.transform(ax - x, ay - y, bx - x, by - y, x, y)
  const stamp = (along: number, across: number, size: number) => {
    const variant = Math.abs(Math.round(along * 7 + across * 3)) % 7
    const diameter = width * size * (.87 + variant * .045)
    ctx.drawImage(crater(variant), along - diameter / 2, across - diameter / 2, diameter, diameter)
  }
  for (const hit of impacts) stamp(hit.along, hit.across, 1.18)
  if (damage >= 1) {
    for (const scar of destructionScars) stamp(scar.along * runway, scar.across * width, 1.86)
  }
  ctx.restore()
}
