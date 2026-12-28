import machinery from '../../assets/harbor/machinery.png'
import { cranes, yardVehicles } from './facility-layout'

// Cell number and orthographic span of each Blender render in chart units.
const parts = {
  east: [0, 320], west: [1, 320], tanker: [2, 70], forklift: [3, 78], plane: [4, 66],
  gable: [5, 220], arch: [6, 220], monitor: [7, 220], collapse: [8, 220], buckled: [9, 155],
} as const

let atlas: HTMLImageElement | undefined

export function machineryAtlas() {
  if (!atlas && typeof Image !== 'undefined') {
    atlas = new Image()
    atlas.src = machinery
  }
  return atlas
}

export function drawEquipment(ctx: CanvasRenderingContext2D, kind: keyof typeof parts, x: number, y: number, scale: number) {
  const image = machineryAtlas()
  if (!image?.naturalWidth) return false
  const [index, span] = parts[kind]
  const size = span * Math.SQRT2 * scale
  ctx.drawImage(image, (index % 5) * 256, Math.floor(index / 5) * 256, 256, 256, x - size * .5, y - size * .72, size, size)
  return true
}

export function drawDockEquipment(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const matrix = ctx.getTransform()
  const scale = Math.abs(matrix.a)
  if (scale < .045) return
  ctx.save()
  ctx.resetTransform()
  // Only the wheels must stay on land. The jibs extend over the basins.
  const place = (kind: keyof typeof parts, dx: number, dy: number) => {
    const p = matrix.transformPoint({ x: x + dx, y: y + dy })
    drawEquipment(ctx, kind, p.x, p.y, scale)
  }
  if (scale > .075) for (const vehicle of yardVehicles) place(vehicle.kind, vehicle.x, vehicle.y)
  for (const crane of cranes) place(crane.turn ? 'west' : 'east', crane.x, crane.y)
  ctx.restore()
}

// Local coordinates follow the same south-facing quay as the collision polygon.
export function drawNavalStation(ctx: CanvasRenderingContext2D, scale: number) {
  ctx.fillStyle = '#626963'
  ctx.fillRect(-820, -190, 1640, 890)
  ctx.fillRect(-685, -286, 1370, 130)
  ctx.fillStyle = '#3b4443'
  ctx.fillRect(-805, -1, 1610, 36)
  ctx.fillRect(67, -240, 36, 239)
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#624432'
    ctx.fillRect(s * 137, -159, s * 510, 7)
    ctx.fillStyle = '#868881'
    ctx.fillRect(s * 137, -167, s * 510, 6)
    ctx.fillStyle = '#272f2f'
    for (let x = 78; x < 846; x += 52) ctx.fillRect(s * x, 167, 8, 12)
  }
  ctx.fillStyle = '#c4b896'
  for (let x = -790; x < 800; x += 58) ctx.fillRect(x, 16, 27, 3)
  for (const x of [-625, 0, 625]) {
    const end = x === 0 ? 500 : 610
    ctx.fillStyle = '#909187'
    ctx.fillRect(x - 55, 180, 110, end - 180)
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#454744'
      ctx.fillRect(x + side * 26, 188, 4, end - 199)
      for (let y = 195; y < end; y += 54) ctx.fillRect(x + side * 48 - 5, y, 10, 18)
    }
    ctx.fillStyle = '#d5bc73'
    ctx.fillRect(x - 50, end - 15, 100, 8)
    if (scale < .09) continue
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ['#784837', '#40575d', '#9d764d', '#454d43'][i]!
      ctx.fillRect(x - 21, 195 + i * 42, 40, 34)
      ctx.fillStyle = '#242b29'
      ctx.fillRect(x - 21, 223 + i * 42, 40, 7)
    }
  }
}
