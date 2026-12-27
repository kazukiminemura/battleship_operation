/** Original naval patches. Each tier has a distinct border, braid and star pattern. */
const patches = new Map<number, HTMLCanvasElement>()

export function rankPatch(index: number) {
  const cached = patches.get(index)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 200
  const ctx = canvas.getContext('2d')!
  ctx.scale(2, 2)
  const officer = index >= 8
  const marshal = index >= 17
  const trim = index < 4 ? '#c3e7ef' : '#ffda79'
  const shield = new Path2D('M9 10 Q50 1 91 10 V48 Q91 78 50 96 Q9 78 9 48Z')
  const field = ctx.createLinearGradient(0, 5, 0, 95)
  field.addColorStop(0, marshal ? '#a83238' : officer ? '#254c74' : '#1b5662')
  field.addColorStop(1, marshal ? '#390f27' : '#061323')
  ctx.fillStyle = field
  ctx.fill(shield)
  ctx.strokeStyle = trim
  ctx.lineWidth = index >= 14 ? 5 : 3
  ctx.stroke(shield)
  ctx.save()
  ctx.translate(5, 5)
  ctx.scale(.9, .89)
  ctx.setLineDash([2, 2])
  ctx.lineWidth = 1.6
  ctx.stroke(shield)
  ctx.restore()
  ctx.fillStyle = trim
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const star = new Path2D('M0 -10 L3 -3 10 -3 5 2 6 9 0 5 -6 9 -5 2 -10 -3 -3 -3Z')
  const stars = marshal ? index - 13 : officer ? (index - 8) % 3 + 1 : index >= 4 ? index - 3 : 0
  const spacing = stars > 3 ? 13 : 21
  for (let i = 0; i < stars; i++) {
    ctx.save()
    ctx.translate(50 + (i - (stars - 1) / 2) * spacing, 24)
    if (stars > 3) ctx.scale(.65, .65)
    ctx.fill(star)
    ctx.restore()
  }
  ctx.save()
  ctx.translate(50, stars ? 46 : 29)
  ctx.lineWidth = 4
  ctx.stroke(new Path2D('M0 -6a5 5 0 1 1 0 -10a5 5 0 1 1 0 10 M0 -6V13 M-9 -3H9 M-17 3Q0 24 17 3 M-17 9V3H-11 M11 3H17V9'))
  ctx.restore()
  if (marshal) {
    ctx.stroke(new Path2D('M28 60Q50 87 72 60'))
    ctx.save()
    ctx.translate(50, 73)
    ctx.fill(star)
    ctx.restore()
  } else {
    const stripes = officer ? Math.floor((index - 8) / 3) + 1 : index >= 4 ? 2 : index + 1
    ctx.lineWidth = officer ? 4 : 5
    for (let i = 0; i < stripes; i++) {
      const y = (officer ? 80 : 71) - i * (officer ? 7 : 8)
      const w = 88 - y
      ctx.stroke(new Path2D(officer ? 'M' + (50 - w) + ' ' + y + 'h' + 2 * w
        : 'M31 ' + y + 'l19 10 19 -10'))
    }
  }
  patches.set(index, canvas)
  return canvas
}

const images = new Map<number, string>()
export function rankPatchUrl(index: number) {
  if (!images.has(index)) images.set(index, rankPatch(index).toDataURL())
  return images.get(index)!
}
