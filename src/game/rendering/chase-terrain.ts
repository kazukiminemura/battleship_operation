import * as THREE from 'three'
import { isPortSite } from '../data/port'
import { buildingSite } from '../data/facilities'
import { isSeabedBase } from '../simulation/depth-charge'
import type { BuildingEntity, MapObstacle } from '../simulation/types'
import { islandCoast } from './island-surface'
import { groundMaterial, headland, shoreline, type Shoreline } from './landscape'
import { harborFinish } from './harbor-finish'
import { disposeFacilityDetails, facilityDetails, quayDetails, yardDetails, RunwayScars, siteBeacons, StoreFittings } from './facility-details'
import { buildingModel, quayHeight, siteHeight, station } from './facility-geometry'

type Land = {
  obstacle: MapObstacle; mesh: THREE.Mesh; original?: Float32Array; shore?: Shoreline; pads?: THREE.Box3[]
  quay?: THREE.Object3D; yard?: THREE.Object3D; stores?: StoreFittings; lamps?: THREE.Points
}
type Structure = {
  mesh: THREE.Mesh; templateId: string; destroyed: boolean; onQuay: boolean
  detail?: THREE.Object3D; scars?: RunwayScars; lamps?: THREE.Points
}

// Cut a level pad only on triangles that touch a visible facility. Store the
// original relief so losing sight of a site cannot leave its shape on the map.
function levelSites(island: Land, sites: readonly THREE.Box3[]) {
  const { mesh, original, pads = [] } = island
  if (!original) return
  const geometry = mesh.geometry
  const pos = geometry.getAttribute('position')
  const index = geometry.index!
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const nearby = sites.filter(site => site.intersectsBox(geometry.boundingBox!))
  // Acquiring a target on another island must not resample this forest.
  if (nearby.length === pads.length && nearby.every((box, i) => box.equals(pads[i]!))) return
  island.pads = nearby
  island.shore?.setPads(nearby)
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
            entry.yard = yardDetails(quayHeight)
            entry.stores = new StoreFittings()
            mesh.add(entry.quay, entry.yard, entry.stores)
            entry.lamps = siteBeacons(geometry)
            if (entry.lamps) mesh.add(entry.lamps)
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
        current.mesh.position.x === b.pos.x && current.mesh.position.y === -b.pos.y) {
        current.scars?.update(b)
        continue
      }
      if (current) this.removeBuilding(b.id, current)
      const onQuay = obstacles.some(o => o.port && Math.abs(b.pos.x - o.x) <= o.rx && Math.abs(b.pos.y - o.y) <= o.ry)
      const base = onQuay ? quayHeight : siteHeight
      const mesh = new THREE.Mesh(buildingModel(b, base), this.material)
      mesh.castShadow = mesh.receiveShadow = true
      const detail = camera && !b.destroyed && !(onQuay && isPortSite(b)) ? facilityDetails(b, base) : undefined
      if (detail) mesh.add(detail)
      const lamps = camera ? siteBeacons(mesh.geometry) : undefined
      if (lamps) mesh.add(lamps)
      const scars = camera && buildingSite(b.templateId) === 'airfield' ? new RunwayScars(base) : undefined
      if (scars) {
        scars.update(b)
        mesh.add(scars)
      }
      mesh.name = b.id
      mesh.position.set(b.pos.x, -b.pos.y, 0)
      if (b.templateId === 'building.airfield.ns') {
        // airfieldAxes swaps the two axes, including the apron offset.
        mesh.rotation.z = -Math.PI / 2
        mesh.scale.y = -1
      }
      this.group.add(mesh)
      this.buildings.set(b.id, { mesh, detail, scars, lamps, templateId: b.templateId, destroyed: b.destroyed, onQuay })
      if (!onQuay || current?.onQuay === false) updatePads = true
    }
    for (const [id, site] of this.buildings) {
      if (visible.has(id)) continue
      this.removeBuilding(id, site)
      if (!site.onQuay) updatePads = true
    }
    if (camera) for (const { mesh, detail, scars, lamps } of this.buildings.values()) {
      const near = mesh.position.distanceToSquared(camera.position) < 4800 ** 2
      if (detail) detail.visible = near
      if (lamps) lamps.visible = near
      if (scars) scars.visible = near && scars.count > 0
    }
    if (updatePads) {
      const pads: THREE.Box3[] = []
      for (const site of this.buildings.values()) {
        if (!site.onQuay) pads.push(new THREE.Box3().setFromObject(site.mesh))
      }
      for (const island of this.land) levelSites(island, pads)
    }
    if (camera) for (const { mesh, quay, yard, stores, shore, lamps } of this.land) {
      if (quay && yard && stores) {
        const d2 = mesh.position.distanceToSquared(camera.position)
        quay.visible = d2 < 6500 ** 2
        if (lamps) lamps.visible = quay.visible
        yard.visible = d2 < 3650 ** 2
        stores.visible = d2 < 4800 ** 2
        if (stores.visible) stores.update(buildings, mesh.position, quayHeight)
      }
      shore?.update(camera.position, tick, camera)
    }
  }

  private removeBuilding(id: string, site: Structure) {
    this.group.remove(site.mesh)
    site.scars?.dispose()
    site.lamps?.geometry.dispose()
    site.mesh.geometry.dispose()
    this.buildings.delete(id)
  }

  private resetMap() {
    for (const { mesh, shore, stores, lamps } of this.land) {
      lamps?.geometry.dispose()
      stores?.dispose()
      shore?.dispose()
      mesh.geometry.dispose()
    }
    for (const { mesh, scars, lamps } of this.buildings.values()) {
      lamps?.geometry.dispose()
      scars?.dispose()
      mesh.geometry.dispose()
    }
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
