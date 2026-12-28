import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { airfield, airfieldSites, pavementRects } from '../data/airfield'
import { batterySpec } from '../data/coastal-battery'
import { buildingSite, facilities } from '../data/facilities'
import { fuelTank, shedHalfDepth, shedHalfWidth, tankRadius, warehouse } from '../data/port'
import { isSeabedBase } from '../simulation/depth-charge'
import type { BuildingEntity, MapObstacle } from '../simulation/types'
import { islandCoast } from './island-surface'

const quayHeight = 10
const siteHeight = 20

// Repeating canopy and exposed rock detail at three scales. The world-locked
// mipmapped tile is shared across the whole chart, including small islands.
function groundTexture() {
  const size = 128
  const pixels = new Uint8Array(size * size * 4)
  const field = new Float32Array(size * size)
  for (const stride of [16, 5, 1]) {
    const n = Math.round(size / stride)
    const sample = (x: number, y: number) => {
      const h = Math.imul((x % n) + 19, 374761393) ^ Math.imul((y % n) + 11, 668265263)
      return (Math.imul(h ^ (h >>> 13), 1274126177) >>> 24) / 255
    }
    for (let i = 0; i < field.length; i++) {
      const u = (i % size) * n / size, v = Math.floor(i / size) * n / size
      const x = Math.floor(u), y = Math.floor(v)
      const row = (b: number) => THREE.MathUtils.lerp(sample(x, b), sample(x + 1, b), u - x)
      field[i] = field[i]! + THREE.MathUtils.lerp(row(y), row(y + 1), v - y)
    }
  }
  for (let i = 0; i < field.length; i++) {
    const tone = THREE.MathUtils.clamp(57 + field[i]! * 94, 0, 255)
    pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = tone
    pixels[i * 4 + 3] = 255
  }
  const texture = new THREE.DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = 4
  texture.generateMipmaps = texture.needsUpdate = true
  return texture
}

// Subdivide *after* triangulating the coast. A fan from the island centre
// would bridge inlets, and some chart centres are outside the polygon.
function headland(outline: THREE.Vector2[]) {
  let faces = THREE.ShapeUtils.triangulateShape(outline, [])
  const points = outline.slice()
  for (let pass = 0; pass < 2; pass++) {
    const splits = new Map<number, number>()
    const count = points.length
    function midpoint(a: number, b: number) {
      const key = Math.min(a, b) * count + Math.max(a, b)
      const index = splits.get(key)
      if (index !== undefined) return index
      const next = points.push(points[a]!.clone().lerp(points[b]!, .5)) - 1
      splits.set(key, next)
      return next
    }
    const triangles: number[][] = []
    for (const face of faces) {
      const a = face[0]!, b = face[1]!, c = face[2]!
      const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a)
      triangles.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca])
    }
    faces = triangles
  }
  const edges = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]!
    return { a, b, dx: b.x - a.x, dy: b.y - a.y, d2: Math.max(.001, a.distanceToSquared(b)) }
  })
  const positions: number[] = [], colors: number[] = [], uv: number[] = []
  const sand = new THREE.Color(0xb4a57f), stone = new THREE.Color(0x74786a)
  const pine = new THREE.Color(0x244437), scrub = new THREE.Color(0x82905a)
  const forest = new THREE.Color(), tint = new THREE.Color()
  for (const { x, y } of points) {
    let distance = 900
    for (const { a, b, dx, dy, d2 } of edges) {
      if (x < Math.min(a.x, b.x) - distance || x > Math.max(a.x, b.x) + distance ||
        y < Math.min(a.y, b.y) - distance || y > Math.max(a.y, b.y) + distance) continue
      const t = THREE.MathUtils.clamp(((x - a.x) * dx + (y - a.y) * dy) / d2, 0, 1)
      distance = Math.min(distance, Math.hypot(x - a.x - t * dx, y - a.y - t * dy))
    }
    // The low gradient at the waterline keeps the stern visible near shore.
    const slope = Math.sin(x / 540 + y / 340) * Math.cos(y / 370 - x / 590)
    const folds = Math.sin(x / 215 - y / 178) * Math.sin(y / 92)
    const height = Math.min(125, distance * (.118 + .045 * slope + .031 * folds))
    forest.copy(pine).lerp(scrub, .45 + .31 * folds + .18 * slope)
    tint.copy(sand).lerp(stone, Math.min(1, distance / 32)).lerp(forest, Math.min(1, distance / 105))
    positions.push(x, y, height)
    uv.push(x / 365, y / 365)
    colors.push(tint.r, tint.g, tint.b)
  }
  const surface = new THREE.BufferGeometry()
  surface.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  surface.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  surface.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  surface.setIndex(faces.flat())
  surface.computeVertexNormals()
  return surface
}

// Bake the fixed fittings into one draw call per site. All coordinates below
// are local to the site, with +Y north and +Z up.
class Site {
  private readonly parts: THREE.BufferGeometry[] = []

  add(shape: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    const rgb = new THREE.Color(color)
    const colors = new THREE.BufferAttribute(new Float32Array(shape.getAttribute('position').count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
    shape.setAttribute('color', colors)
    shape.deleteAttribute('uv')
    if (!shape.index) shape.setIndex(Array.from({ length: colors.count }, (_, i) => i))
    this.parts.push(shape.translate(x, y, z))
  }

  box(x: number, y: number, bottom: number, w: number, d: number, h: number, color: number) {
    this.add(new THREE.BoxGeometry(w, d, h), color, x, y, bottom + h / 2)
  }

  drum(bottom: number, radius: number, h: number, color: number) {
    this.add(new THREE.CylinderGeometry(radius, radius, h, 20).rotateX(Math.PI / 2), color, 0, 0, bottom + h / 2)
  }

  geometry() { return mergeGeometries(this.parts) }
}

function station(outline: THREE.Vector2[]) {
  const yard = new Site()
  const deck = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: quayHeight, bevelEnabled: false })
  yard.add(deck, 0x77776b)
  // Find the actual pier ends in the collision outline, leaving the water
  // between them open even when the station moves to another chart.
  for (const [i, a] of outline.entries()) {
    const b = outline[(i + 1) % outline.length]!
    if (a.y > -300 || a.y !== b.y) continue
    const x = (a.x + b.x) / 2, span = Math.abs(a.x - b.x)
    yard.box(x, a.y + 11, quayHeight, span * .91, 9, 1, 0xd4b25e)
    for (const side of [-1, 1]) {
      const edge = x + side * span * .4
      for (let y = a.y + 30; y < -180; y += 58) yard.box(edge, y, quayHeight, 8, 13, 8, 0x333b39)
    }
    for (let j = 0; j < 4; j++) {
      yard.box(x, -212 - j * 42, quayHeight, 40, 34, 27, [0x864935, 0x405457, 0xa27845, 0x485249][j]!)
    }
  }
  return yard.geometry()
}

function buildingModel(building: BuildingEntity, base: number) {
  const site = new Site()
  const { templateId: id, destroyed } = building
  const kind = buildingSite(id)
  const battery = batterySpec(id)
  const scale = battery?.scale ?? 1
  const model = facilities[kind === 'airfield' ? 'hangar' : kind]
  const width = id === warehouse ? shedHalfWidth * 2 : model.length * scale
  const depth = id === warehouse ? shedHalfDepth * 2 : model.depth * scale
  const concrete = 0x878b82, roof = 0x495656, dark = 0x283439
  const pavement = destroyed ? 0x413e37 : concrete
  function shed(x: number, y: number) {
    const h = id === warehouse ? 42 : model.roof * .72
    site.box(x, y, base, width * .95, depth * .93, h, 0xb6b2a1)
    const gable = new THREE.CylinderGeometry(1, 1, depth * .93, 3).scale(width * .55, 1, width * .1)
    site.add(gable, 0x92968b, x, y, base + h + width * .05)
    site.box(x, y - depth * .47, base, width * .72, 3, h * .82, roof)
    for (const j of [-1, 0, 1]) {
      site.box(x + j * width * .234, y - depth * .49, base + h * .53, width * .2, 3, h * .17, dark)
      site.box(x + j * width * .234, y - depth * .49, base, 2, 3, h * .51, 0x89928e)
    }
    site.box(x, y - depth * .48, base + h * .82, width * .8, 9, 3, 0x7d4c34)
    for (const s of [-1, 1]) {
      const panel = new THREE.BoxGeometry(width * .55, depth, 4).rotateY(s * .32)
      site.add(panel, roof, x + s * width * .25, y, base + h + width * .08)
    }
  }
  if (id === fuelTank) {
    site.drum(0, tankRadius, base + (destroyed ? 7 : 68), destroyed ? 0x473e38 : 0xd2cdbb)
    if (!destroyed) {
      site.drum(base + 48, tankRadius + 1, 7, 0x943f2e)
      site.drum(base + 68, tankRadius - 4, 3, concrete)
      site.drum(base + 71, 8, 3, roof)
    }
  } else if (kind === 'airfield') {
    for (const [i, rect] of pavementRects.entries()) {
      site.box(rect.x, -rect.y, 0, rect.halfX * 2, rect.halfY * 2, base - i * .3, i ? pavement : roof)
    }
    if (!destroyed) {
      for (let n = -10; n <= 10; n++) {
        site.box(n * airfield.runway / 24, 0, base, airfield.joint * 2, airfield.marking * 2, .4, 0xebe4c9)
      }
      for (const part of airfieldSites) {
        if (part.kind === 'hangar') shed(part.x, -part.y)
        else {
          site.box(0, -part.y, base, 25, 25, 61, concrete)
          site.box(0, -part.y, base + 61, 41, 39, 16, dark)
          site.box(0, -part.y, base + 77, 45, 43, 4, 0xcac7b6)
        }
      }
    }
  } else {
    site.box(0, 0, 0, width, depth, base + (destroyed ? 6 : 0), pavement)
    if (destroyed) {
      for (const s of [-1, 1]) site.box(s * width * .32, 0, base + 6, width * .17, depth * .8, s > 0 ? 8 : 16, 0x50463e)
    } else if (battery) {
      site.drum(base, width * .5, 10 * scale, dark)
      site.drum(base + 10 * scale, width * .4, 19 * scale, concrete)
      const tubes = battery.kind === 'missile' ? 3 : battery.kind === 'laser' ? 2 : 1
      for (let i = 0; i < tubes; i++) {
        const tube = new THREE.BoxGeometry(8 * scale, 54 * scale, 8 * scale).rotateX(-.22)
        site.add(tube, roof, (i - (tubes - 1) / 2) * 13 * scale, -32 * scale, base + 26 * scale)
      }
    } else if (kind === 'depot' || id === warehouse) shed(0, 0)
    else {
      site.box(0, 0, base, width * .86, depth * .85, model.roof * .6, 0xb5b2a3)
      site.box(0, 0, base + model.roof * .6, width * .92, depth * .91, 5, roof)
      site.drum(base + model.roof * .6, 4, model.top - model.roof * .6, dark)
      if (kind === 'radar') site.box(0, 0, base + model.top - 22, 79, 7, 26, roof)
      else site.box(0, 0, base + model.roof * .6 + 5, width * .58, depth * .6, 20, dark)
    }
  }
  return site.geometry()
}

type Land = { obstacle: MapObstacle; mesh: THREE.Mesh; original?: Float32Array }
type Structure = { mesh: THREE.Mesh; templateId: string; destroyed: boolean; onQuay: boolean }

// Cut a level pad only on triangles that touch a visible facility. Store the
// original relief so losing sight of a site cannot leave its shape on the map.
function levelSites({ mesh, original }: Land, sites: readonly THREE.Box3[]) {
  if (!original) return
  const geometry = mesh.geometry
  const pos = geometry.getAttribute('position')
  const index = geometry.index!
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const nearby = sites.filter(site => site.intersectsBox(geometry.boundingBox!))
  for (let i = 0; i < pos.count; i++) pos.setZ(i, original[i]!)
  for (let i = 0; nearby.length && i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    const x1 = pos.getX(a), x2 = pos.getX(b), x3 = pos.getX(c)
    const y1 = pos.getY(a), y2 = pos.getY(b), y3 = pos.getY(c)
    if (nearby.some(({ min, max }) => Math.min(x1, x2, x3) <= max.x && Math.max(x1, x2, x3) >= min.x &&
        Math.min(y1, y2, y3) <= max.y && Math.max(y1, y2, y3) >= min.y)) {
      for (const vertex of [a, b, c]) pos.setZ(vertex, Math.min(siteHeight - 2, original[vertex]!))
    }
  }
  pos.needsUpdate = true
  geometry.computeVertexNormals()
}

export class ChaseTerrain {
  readonly group = new THREE.Group()
  private readonly material = new THREE.MeshLambertMaterial({ vertexColors: true })
  private readonly ground = new THREE.MeshLambertMaterial({ vertexColors: true, map: groundTexture() })
  private readonly land: Land[] = []
  private readonly buildings = new Map<string, Structure>()

  update(obstacles: readonly MapObstacle[], buildings: readonly BuildingEntity[], _tick: number) {
    if (this.land.length !== obstacles.length || this.land.some(({ obstacle }, i) => {
      const next = obstacles[i]!
      if (obstacle === next) return false
      return obstacle.id !== next.id || obstacle.points !== next.points || obstacle.port !== next.port ||
        obstacle.x !== next.x || obstacle.y !== next.y || obstacle.rx !== next.rx || obstacle.ry !== next.ry
    })) {
      this.resetMap()
      for (const obstacle of obstacles) {
        const outline = islandCoast(obstacle).map(p => obstacle.port
          ? new THREE.Vector2(p.x - obstacle.x, obstacle.y - p.y) : new THREE.Vector2(p.x, -p.y))
        const geometry = obstacle.port ? station(outline) : headland(outline)
        const mesh = new THREE.Mesh(geometry, obstacle.port ? this.material : this.ground)
        mesh.name = obstacle.id
        if (obstacle.port) mesh.position.set(obstacle.x, -obstacle.y, 0)
        const pos = geometry.getAttribute('position')
        const original = obstacle.port ? undefined : Float32Array.from({ length: pos.count }, (_, i) => pos.getZ(i))
        this.land.push({ obstacle, mesh, original })
        this.group.add(mesh)
      }
    }

    if (!buildings.length && !this.buildings.size) return
    const visible = new Set<string>()
    let updatePads = false
    for (const b of buildings) {
      if (b.pos.z < 0 || isSeabedBase(b.templateId)) continue
      visible.add(b.id)
      const current = this.buildings.get(b.id)
      if (current && current.templateId === b.templateId && current.destroyed === b.destroyed &&
        current.mesh.position.x === b.pos.x && current.mesh.position.y === -b.pos.y) continue
      if (current) this.removeBuilding(b.id, current)
      const onQuay = obstacles.some(o => o.port && Math.abs(b.pos.x - o.x) <= o.rx && Math.abs(b.pos.y - o.y) <= o.ry)
      const mesh = new THREE.Mesh(buildingModel(b, onQuay ? quayHeight : siteHeight), this.material)
      mesh.name = b.id
      mesh.position.set(b.pos.x, -b.pos.y, 0)
      if (b.templateId === 'building.airfield.ns') {
        // airfieldAxes swaps the two axes, including the apron offset.
        mesh.rotation.z = -Math.PI / 2
        mesh.scale.y = -1
      }
      this.group.add(mesh)
      this.buildings.set(b.id, { mesh, templateId: b.templateId, destroyed: b.destroyed, onQuay })
      if (!onQuay || current?.onQuay === false) updatePads = true
    }
    for (const [id, site] of this.buildings) {
      if (visible.has(id)) continue
      this.removeBuilding(id, site)
      if (!site.onQuay) updatePads = true
    }
    if (updatePads) {
      const pads: THREE.Box3[] = []
      for (const site of this.buildings.values()) {
        if (!site.onQuay) pads.push(new THREE.Box3().setFromObject(site.mesh))
      }
      for (const island of this.land) levelSites(island, pads)
    }
  }

  private removeBuilding(id: string, site: Structure) {
    this.group.remove(site.mesh)
    site.mesh.geometry.dispose()
    this.buildings.delete(id)
  }

  private resetMap() {
    for (const { mesh } of this.land) mesh.geometry.dispose()
    for (const { mesh } of this.buildings.values()) mesh.geometry.dispose()
    this.group.clear()
    this.land.length = 0
    this.buildings.clear()
  }

  clear() {
    this.resetMap()
    this.material.dispose()
    this.ground.map?.dispose()
    this.ground.dispose()
  }
}
