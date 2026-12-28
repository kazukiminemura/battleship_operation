import type { GalleryMount } from '../simulation/gallery-defense'
import { Box3, Group, Mesh, Vector3, type BufferGeometry, type Object3D } from 'three'
import type { CombatState, ShipEntity } from '../simulation/types'
import { reach, type DeckBox, type Turret } from '../simulation/turret-clearance'
import { buildCombatModel, shipDesignKey } from './combat-ship-visual'
import { energyMount } from './energy-mount'
import { specialVisual } from './special-visuals'
import { prepareGunPitch } from './gun-pitch'

const apertureCache = new Map<string, NonNullable<Turret['apertures']>>()

// Read the front face of the visible tube before batching. The clearance kit
// can have a shorter barrel or fewer optical channels than the display model.
function measureApertures(id: string, count: number, seat: number) {
  if (!specialVisual(id)) return
  const key = id + '/' + count
  let kit = apertureCache.get(key)
  if (!kit) {
    const { model } = energyMount(id, count)!
    model.userData.weaponType = 'gun'
    const axis = prepareGunPitch(model)!
    axis.updateWorldMatrix(true, true)
    const tube = axis.children[0]!
    const front = new Box3().setFromObject(tube, true).min.z
    const point = new Vector3()
    let low = Infinity, high = -Infinity
    tube.traverse(node => {
      if (!(node instanceof Mesh)) return
      const positions = node.geometry.getAttribute('position')
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld)
        if (point.z > front + 1e-5) continue
        low = Math.min(low, point.y)
        high = Math.max(high, point.y)
      }
    })
    kit = { height: axis.position.y, forward: -axis.position.z, length: axis.position.z - front,
      rise: (low + high) / 2 - axis.position.y, offsets: axis.children.map(child => child.position.x) }
    apertureCache.set(key, kit)
  }
  return { ...kit, height: seat + kit.height }
}

function bounds({ min, max }: Box3): DeckBox {
  return { x: (max.x + min.x) / 2, z: (max.z + min.z) / 2,
    halfX: (max.x - min.x) / 2, halfZ: (max.z - min.z) / 2, bottom: min.y, top: max.y }
}

// Preserve gaps under galleries and between merged deckhouses. Group triangles
// into small spatial cells instead of treating a whole bridge as one solid wall.
function structureBoxes(root: Object3D, minimumBore?: number): DeckBox[] {
  const cells = new Map<string, { box: Box3; faces?: number[] }>()
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  root.traverseVisible(node => {
    if (!(node instanceof Mesh)) return
    const g: BufferGeometry = node.geometry.userData.clearanceGeometry ?? node.geometry
    const pos = g.getAttribute('position')
    const vertex = (v: Vector3, i: number) => v.fromBufferAttribute(pos, g.index ? g.index.getX(i) : i).applyMatrix4(node.matrixWorld)
    // Small fittings appended to a rigid batch don't constrain the firing arc.
    const count = g.userData.clearanceIndexCount ?? g.index?.count ?? pos.count
    for (let i = 0; i < count; i += 3) {
      vertex(a, i); vertex(b, i + 1); vertex(c, i + 2)
      // Guns elevate from horizontal. Hull plates below the lowest bore can never obscure it.
      if (minimumBore !== undefined && Math.max(a.y, b.y, c.y) < minimumBore - 1e-7) continue
      const key = ['x', 'y', 'z'] as const
      const hash = key.map(axis => `${Math.floor(Math.min(a[axis], b[axis], c[axis]) * 10)}:${Math.ceil(Math.max(a[axis], b[axis], c[axis]) * 10)}`).join('/')
      let cell = cells.get(hash)
      if (!cell) {
        cell = { box: new Box3(), faces: minimumBore === undefined ? undefined : [] }
        cells.set(hash, cell)
      }
      cell.box.expandByPoint(a).expandByPoint(b).expandByPoint(c)
      cell.faces?.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    }
  })
  return Array.from(cells.values(), ({ box, faces }) => faces ? { ...bounds(box), faces } : bounds(box))
}

// Reject whole sections of superstructure before testing individual details.
function sectionBoxes(boxes: DeckBox[]) {
  const sections = new Map<number, DeckBox[]>()
  for (const b of boxes) {
    const key = Math.floor(b.x * 3)
    if (!sections.has(key)) sections.set(key, [])
    sections.get(key)!.push(b)
  }
  const point = new Vector3()
  return Array.from(sections.values(), parts => {
    const box = new Box3()
    for (const b of parts) {
      box.expandByPoint(point.set(b.x - b.halfX, b.bottom, b.z - b.halfZ))
      box.expandByPoint(point.set(b.x + b.halfX, b.top, b.z + b.halfZ))
    }
    return { ...bounds(box), parts }
  })
}

function mountBoxes(root: Object3D): DeckBox[] {
  const boxes: DeckBox[] = []
  function visit(node: Object3D) {
    if (node instanceof Mesh || node.name.startsWith('gun-barrel-') || node.name === 'gun-turret-housing') {
      const box = bounds(new Box3().setFromObject(node, true))
      if (node.name === 'gun-turret-housing') box.housing = true
      boxes.push(box)
    } else node.children.forEach(visit)
  }
  visit(root)
  return boxes
}

export function measureTurrets(ship: ShipEntity, gallery: GalleryMount[] = [], structures: DeckBox[] = []): Turret[] {
  // Research fittings are cosmetic and must not obstruct existing firing arcs.
  const model = buildCombatModel({ ...ship, refits: undefined }, true)
  model.scale.setScalar(1)
  model.updateMatrixWorld(true)
  // Read the assembled pivots once, including arbitrary designer rotations.
  model.traverseVisible(node => {
    if (node.name !== 'aa-yaw') return
    // The fixed boxes below reserve the full swept volume of each AA mount.
    node.visible = false
    const tubes = node.getObjectByName('aa-pitch')!
    const pivot = node.getWorldPosition(new Vector3())
    const forward = new Vector3(0, 0, -1).transformDirection(node.matrixWorld)
    const scale = node.getWorldScale(new Vector3()).x
    const mesh = tubes.children[0] as Mesh
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    const length = -mesh.geometry.boundingBox!.min.z
    const spacing = (node.userData.aaType === 'twin' ? .08 : .023) * scale
    gallery.push({
      type: node.userData.aaType, x: pivot.x, z: pivot.z, height: pivot.y + tubes.position.y * scale,
      bearing: Math.atan2(forward.z, forward.x), forward: -tubes.position.z * scale, length: length * scale, spacing,
      rest: tubes.rotation.x, pitch: tubes.rotation.x, yaw: 0, ready: 0, spent: 0,
    })
  })
  const fixed: DeckBox[] = gallery.map(g => {
    const radius = Math.hypot(g.forward + g.length, g.spacing / 2) + .015
    return { x: g.x, z: g.z, halfX: radius, halfZ: radius, bottom: g.height - .02, top: g.height + g.length + .015 }
  })
  const mounts: Turret[] = []
  const entries = ship.weapons.flatMap((w, slot) => w.mounts?.length
    ? w.mounts.map((m, index) => ({ id: m.instanceId, slot, index }))
    : [{ id: w.instanceId, slot, index: 0 }])
  let flagship: Object3D | undefined
  let visual = 0
  for (const node of model.children) {
    if (!node.visible || node.name === 'blender-hull' || node.name === 'coastal-hull' || node.name === 'yukimura-snowman') continue
    // The flagship shell includes the rotating guns' own supports. Check
    // its actual surfaces along each bore without locking the bearings.
    if (node.name === ship.superweapon) { flagship = node; continue }
    if (!(node instanceof Group && node.userData.weaponId)) {
      if (node.name.startsWith('gun-pedestal-')) fixed.push(bounds(new Box3().setFromObject(node, true)))
      else {
        const boxes = structureBoxes(node)
        fixed.push(...boxes)
        structures.push(...boxes)
      }
      continue
    }
    const order = visual++
    const entry = node.userData.designInstanceId ? entries.find(e => e.id === node.userData.designInstanceId) : entries[order]
    if (!entry || !node.userData.canTraverse || node.userData.weaponType === 'missile') {
      fixed.push(bounds(new Box3().setFromObject(node, true)))
      continue
    }
    const { x, z } = node.position
    const yaw = node.rotation.y
    const boxes = mountBoxes(node)
    const axis = prepareGunPitch(node)
    let barrel: Turret['barrel']
    if (axis) {
      axis.removeFromParent()
      const tip = new Box3().setFromObject(axis, true)
      barrel = {
        height: node.position.y + axis.position.y * node.scale.y,
        forward: -axis.position.z * node.scale.z,
        length: (axis.position.z - tip.min.z) * node.scale.z,
        offsets: [...new Set(axis.children.map(t => t.position.x * node.scale.x))].sort((a, b) => a - b),
      }
    }
    const apertures = barrel && measureApertures(node.userData.weaponId, barrel.offsets.length, node.position.y)
    mounts.push({ ...(apertures && { apertures }), slot: entry.slot, index: entry.index, visual: order, x, z, home: yaw, yaw, boxes, barrel, obstacles: [], radius: 0 })
  }
  if (flagship) {
    const lowest = mounts.reduce((h, m) => Math.min(h, m.barrel?.height ?? Infinity), Infinity)
    structures.push(...structureBoxes(flagship, lowest))
  }
  for (const mount of mounts) {
    mount.radius = Math.max(...mount.boxes.map(box => reach(mount, box)))
    mount.obstacles = fixed.filter(box => Math.hypot(Math.max(0, Math.abs(box.x - mount.x) - box.halfX),
      Math.max(0, Math.abs(box.z - mount.z) - box.halfZ)) <= mount.radius &&
      mount.boxes.some(part => part.top > box.bottom + 1e-7 && part.bottom < box.top - 1e-7))
  }
  return mounts
}

// At launch only. Simulation receives immutable numbers, never Three objects.
export function withTurretGeometry(state: CombatState): CombatState {
  const entities = new Map(state.entities)
  const cache = new Map<string, { mounts: Turret[]; gallery: GalleryMount[]; structures: DeckBox[] }>()
  for (const ship of entities.values()) {
    if (ship.kind !== 'ship') continue
    const key = ship.templateId + shipDesignKey(ship)
    let measured = cache.get(key)
    if (!measured) {
      const gallery: GalleryMount[] = []
      const structures: DeckBox[] = []
      const mounts = measureTurrets(ship, gallery, structures)
      measured = { mounts, gallery, structures: sectionBoxes(structures) }
      cache.set(key, measured)
    }
    const { mounts, gallery, structures } = measured
    entities.set(ship.id, { ...ship, gallery, traverse: { mounts, orders: [], structures } })
  }
  return { ...state, entities }
}
