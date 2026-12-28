import { Box3, Matrix4, Mesh, type Object3D, Vector3 } from 'three'
import { funnelShape } from '../data/funnel-shape'
import { isSubmarine } from '../simulation/anti-submarine'
import type { ShipEntity } from '../simulation/types'
import { type BattleLayer, surfaceScale } from './battle-layer'
import { smokeArt } from './chase-art'
import type { ThreeBattlefieldRenderer } from './three-battlefield-renderer'

// Plain model-local coordinates survive the tactical template's Object3D.clone().
interface Outlet { x: number; y: number; z: number; radius: number }

export function funnelOutlets(model: Object3D): Outlet[] {
  const outlets: Outlet[] = []
  const inverse = model.matrixWorld.clone().invert()
  const transform = new Matrix4()
  const point = new Vector3()
  model.traverseVisible(node => {
    if (node.name !== 'national-funnel' && node.name !== 'blender-surface-funnel-paint') return
    const rim = new Box3()
    if (node.name === 'national-funnel') {
      const lip = funnelShape(node.parent!.userData.partId)?.rings.at(-1)
      if (lip) for (const [x, z] of lip.outline) rim.expandByPoint(point.set(x, lip.y, z))
    } else if (node instanceof Mesh) {
      // The historical stack is raked. The upper ring of its casing gives
      // the opening, whereas the bounds of the whole assembly include pipes.
      const vertices = node.geometry.getAttribute('position')
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i)
        if (point.y > rim.max.y) rim.makeEmpty()
        if (point.y >= rim.max.y) rim.expandByPoint(point)
      }
    }
    if (rim.isEmpty()) return
    transform.multiplyMatrices(inverse, node.matrixWorld)
    const { x, y, z } = rim.getCenter(point).applyMatrix4(transform)
    const span = rim.applyMatrix4(transform).getSize(point)
    outlets.push({ x, y, z, radius: .5 * Math.sqrt(span.x * span.z) })
  })
  return outlets
}

export class FunnelSmokeRenderer {
  private readonly outlets = new WeakMap<Object3D, Outlet[]>()
  private readonly origin = new Vector3()
  private soot?: OffscreenCanvas

  private texture() {
    if (this.soot) return this.soot
    const sheet = smokeArt().image
    if (!sheet?.complete || !sheet.naturalWidth || typeof OffscreenCanvas === 'undefined') return
    const canvas = new OffscreenCanvas(sheet.naturalWidth, sheet.naturalHeight)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(sheet, 0, 0)
    // Preserve the Blender self-shadowing but distinguish soot from gun smoke.
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = '#1f272dc4'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    this.soot = canvas
    return canvas
  }

  render(view: BattleLayer, ships: readonly ShipEntity[], tick: number,
    renderer: Pick<ThreeBattlefieldRenderer, 'shipModel'>, reducedMotion: boolean) {
    const { ctx, chase, iso } = view
    const sheet = this.texture()
    if (!sheet) return
    const tile = sheet.height
    ctx.save()
    for (const ship of ships) {
      if (ship.destroyed || ship.brokenSection === '機関' || isSubmarine(ship)) continue
      const model = renderer.shipModel(ship.id)
      if (!model?.visible || (chase && chase.forwardDistance(ship.pos.x, ship.pos.y) <= 0)) continue
      const scale = surfaceScale(view, ship.pos)
      const units = Math.abs(model.scale.x) / (chase ? 1 : scale)
      const pixels = model.userData.waterlineLength * units * scale
      if (pixels < 26) continue
      const cached = this.outlets.get(model)
      const mouths: Outlet[] = cached ?? model.userData.funnelOutlets ?? funnelOutlets(model)
      if (!cached) this.outlets.set(model, mouths)
      if (!mouths.length) continue
      const load = Math.min(1, Math.abs(ship.speed) / Math.max(.01, ship.maxSpeed))
      const reach = 1 + .55 * Math.max(0, Math.min(1, (load - .25) / .35))
      const time = reducedMotion ? 0 : tick
      const alpha = (.16 + load * .31) * (view.night ? .65 : 1) * (reducedMotion ? .72 : 1)
      const c = Math.cos(ship.angle), s = Math.sin(ship.angle)
      for (const mouth of mouths) {
        const p = this.origin.copy(mouth).applyMatrix4(model.matrixWorld)
        const [x, y] = chase ? chase.project(p.x, -p.y, p.z)
          : [p.x + ctx.canvas.width / 2, ctx.canvas.height / 2 - p.y]
        if (x < -80 || x > ctx.canvas.width + 80 || y < 0 || y > ctx.canvas.height + 120) continue
        const r = Math.max(3, mouth.radius * units)
        const count = pixels >= 200 ? Math.round(14 * Math.sqrt(reach)) : pixels >= 80 ? 8 : 4
        const seed = mouth.x * 19 + mouth.z * 7
        const frame = Math.floor(time / 5)
        const extra = (time % 5) / 5
        for (let i = count - 1; i >= 0; i--) {
          // Keep the first puffs together at the lip as the plume stretches.
          const t = ((i + extra) / count) ** (1 + (reach - 1) * .3)
          const swirl = Math.sin((frame - i) * 1.87 + seed)
          const drift = t * (1 + 3 * t) * (r + 5) * reach
          const trail = drift * load * Math.sign(ship.speed) * 1.9
          const dx = drift * (.28 + .14 * swirl) - trail * c
          const dy = drift * (-.77 + .12 * swirl) - trail * s
          const rise = (r + 7) * (4.8 - 1.5 * load) * t * (1.4 - .4 * t) * reach
          const [cx, cy] = chase ? chase.project(p.x + dx, -p.y + dy, p.z + rise)
            : [x + (dx - dy) * scale, y + ((dx + dy) * iso.tiltFactor - rise) * scale]
          const radius = Math.max(1.6, (r * 1.26 + (r + 6) * t * (1.95 + .26 * swirl)) * scale)
          ctx.globalAlpha = alpha * Math.min(1, (i + extra) * 2) * (1 - t) ** 1.32
          ctx.drawImage(sheet, ((frame - i) & 3) * tile, 0, tile, tile, cx - radius, cy - radius, 2 * radius, 2 * radius)
        }
      }
    }
    ctx.restore()
  }
}
