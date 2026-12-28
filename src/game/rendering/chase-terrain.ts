import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { airfield, airfieldSites, pavementRects } from '../data/airfield'
import { batterySpec } from '../data/coastal-battery'
import { buildingSite, facilities } from '../data/facilities'
import { fuelTank, shedHalfDepth, shedHalfWidth, tankRadius, warehouse } from '../data/port'
import { isSeabedBase } from '../simulation/depth-charge'
import type { BuildingEntity, MapObstacle } from '../simulation/types'
import { islandCoast } from './island-surface'
import { groundMaterial, headland, shoreline, type Shoreline } from './landscape'
import { harborFinish, siteUV } from './harbor-finish'
import { disposeFacilityDetails, facilityDetails, quayDetails } from './facility-details'

const quayHeight = 10
const siteHeight = 20

// Bake the fixed fittings into one draw call per site. All coordinates below
// are local to the site, with +Y north and +Z up.
class Site {
  private readonly parts: THREE.BufferGeometry[] = []

  add(shape: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    const rgb = new THREE.Color(color)
    const colors = new THREE.BufferAttribute(new Float32Array(shape.getAttribute('position').count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
    shape.setAttribute('color', colors)
    siteUV(shape)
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

type Land = { obstacle: MapObstacle; mesh: THREE.Mesh; original?: Float32Array; shore?: Shoreline; quay?: THREE.Object3D }
type Structure = { mesh: THREE.Mesh; templateId: string; destroyed: boolean; onQuay: boolean; detail?: THREE.Object3D }

// Cut a level pad only on triangles that touch a visible facility. Store the
// original relief so losing sight of a site cannot leave its shape on the map.
function levelSites({ mesh, original }: Land, sites: readonly THREE.Box3[]) {
  if (!original) return
  const geometry = mesh.geometry
  const pos = geometry.getAttribute('position')
  const index = geometry.index!
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const nearby = sites.filter(site => site.intersectsBox(geometry.boundingBox!))
  // Blend steep inland terrain down into the apron outside each pad.
  for (let i = 0; i < pos.count; i++) {
    let height = original[i]!
    for (const { min, max } of nearby) {
      const x = pos.getX(i), y = pos.getY(i)
      const distance = Math.hypot(Math.max(min.x - x, 0, x - max.x), Math.max(min.y - y, 0, y - max.y))
      height = Math.min(height, siteHeight - 2 + distance * .12)
    }
    pos.setZ(i, height)
  }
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
  private readonly material = harborFinish()
  private readonly ground = groundMaterial()
  private readonly land: Land[] = []
  private readonly buildings = new Map<string, Structure>()

  nearShore(eye: THREE.Vector3) {
    return this.land.some(({ mesh, obstacle }) => obstacle.port
      ? mesh.position.distanceToSquared(eye) < 5000 ** 2
      : mesh.geometry.boundingBox!.distanceToPoint(eye) < 4200)
  }

  update(obstacles: readonly MapObstacle[], buildings: readonly BuildingEntity[], tick: number, camera?: THREE.PerspectiveCamera) {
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
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        const mesh = new THREE.Mesh(geometry, obstacle.port ? this.material : this.ground)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.name = obstacle.id
        if (obstacle.port) mesh.position.set(obstacle.x, -obstacle.y, 0)
        const pos = geometry.getAttribute('position')
        const original = obstacle.port ? undefined : Float32Array.from({ length: pos.count }, (_, i) => pos.getZ(i))
        const entry: Land = { obstacle, mesh, original }
        if (camera) {
          if (obstacle.port) {
            entry.quay = quayDetails(quayHeight)
            mesh.add(entry.quay)
          } else {
            entry.shore = shoreline(outline, geometry)
            mesh.add(entry.shore)
          }
        }
        this.land.push(entry)
        this.group.add(mesh)
      }
    }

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
      mesh.castShadow = mesh.receiveShadow = true
      const detail = camera && !b.destroyed ? facilityDetails(b, onQuay ? quayHeight : siteHeight) : undefined
      if (detail) mesh.add(detail)
      mesh.name = b.id
      mesh.position.set(b.pos.x, -b.pos.y, 0)
      if (b.templateId === 'building.airfield.ns') {
        // airfieldAxes swaps the two axes, including the apron offset.
        mesh.rotation.z = -Math.PI / 2
        mesh.scale.y = -1
      }
      this.group.add(mesh)
      this.buildings.set(b.id, { mesh, detail, templateId: b.templateId, destroyed: b.destroyed, onQuay })
      if (!onQuay || current?.onQuay === false) updatePads = true
    }
    for (const [id, site] of this.buildings) {
      if (visible.has(id)) continue
      this.removeBuilding(id, site)
      if (!site.onQuay) updatePads = true
    }
    if (camera) for (const { mesh, detail } of this.buildings.values()) {
      if (detail) detail.visible = mesh.position.distanceToSquared(camera.position) < 4800 ** 2
    }
    if (updatePads) {
      const pads: THREE.Box3[] = []
      for (const site of this.buildings.values()) {
        if (!site.onQuay) pads.push(new THREE.Box3().setFromObject(site.mesh))
      }
      for (const island of this.land) {
        levelSites(island, pads)
        island.shore?.setPads(pads)
      }
    }
    if (camera) for (const { mesh, quay, shore } of this.land) {
      if (quay) quay.visible = mesh.position.distanceToSquared(camera.position) < 6500 ** 2
      shore?.update(camera.position, tick)
    }
  }

  private removeBuilding(id: string, site: Structure) {
    this.group.remove(site.mesh)
    site.mesh.geometry.dispose()
    this.buildings.delete(id)
  }

  private resetMap() {
    for (const { mesh, shore } of this.land) {
      shore?.dispose()
      mesh.geometry.dispose()
    }
    for (const { mesh } of this.buildings.values()) mesh.geometry.dispose()
    this.group.clear()
    this.land.length = 0
    this.buildings.clear()
  }

  clear() {
    this.resetMap()
    disposeFacilityDetails()
    this.material.map?.dispose()
    this.material.bumpMap?.dispose()
    this.material.dispose()
    this.ground.map?.dispose()
    this.ground.normalMap?.dispose()
    this.ground.dispose()
  }
}
