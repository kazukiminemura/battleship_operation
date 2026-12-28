import * as THREE from 'three'
import { shipContactDimensions } from '../simulation/ship-contact'
import type { CombatState, ShipEntity } from '../simulation/types'

// Local fractions of length (+bow) and beam (+starboard). A replay can
// reconstruct the damage without storing renderer objects on simulation state.
export interface Scar {
  along: number
  across: number
  side: number
  size: number
  tick: number
}

const capacity = 6
export class HullDamageLog {
  private readonly scars = new Map<string, Scar[]>()
  private lastTick = -1

  record(state: CombatState) {
    if (state.tick < this.lastTick) this.scars.clear()
    if (state.tick === this.lastTick) return
    this.lastTick = state.tick
    for (let i = 0; i < state.eventLog.length; i++) {
      const hit = state.eventLog[i]!
      if (hit.type !== 'weapon.hit' || !hit.targetId || !hit.position) continue
      const target = state.entities.get(hit.targetId)
      if (target?.kind !== 'ship' || target.hp >= target.maxHp) continue
      if (target.team === 'enemy' && !state.detectedByPlayer.has(target.id)) continue
      // Direct impacts report the actual post-armour loss immediately after the hit.
      const next = state.eventLog[i + 1]
      const loss = next?.type === 'damage.taken' && next.targetId === target.id ? next.damage : hit.damage
      if (!loss || loss <= 0) continue
      const { length, beam } = shipContactDimensions(target)
      const c = Math.cos(target.angle), s = Math.sin(target.angle)
      const dx = hit.position.x - target.pos.x, dy = hit.position.y - target.pos.y
      const along = THREE.MathUtils.clamp((dx * c + dy * s) / length, -.436, .436)
      const lateral = (dy * c - dx * s) / beam
      const side = Math.abs(lateral) > .38 || hit.weaponId?.includes('torpedo') ? Math.sign(lateral) || 1 : 0
      const half = .34 * Math.min(1, (0.5 - Math.abs(along)) * 7)
      const across = side ? side * half : THREE.MathUtils.clamp(lateral, -half, half)
      const size = Math.min(.44, .15 + Math.sqrt(loss / target.maxHp) * .8)
      const marks = this.scars.get(target.id) ?? []
      const index = marks.findIndex(m => m.side === side && Math.abs(m.along - along) < .035 &&
        Math.abs(m.across - across) < .23)
      if (index >= 0 && marks[index]!.size >= size) continue
      if (index >= 0) marks.splice(index, 1)
      if (marks.length === capacity) {
        const smallest = marks.reduce((a, b) => a.size <= b.size ? a : b)
        if (size < smallest.size) continue
        marks.splice(marks.indexOf(smallest), 1)
      }
      marks.push({ along, across, side, tick: state.tick, size })
      this.scars.set(target.id, marks)
    }
  }

  marks(ship: ShipEntity) {
    return this.scars.get(ship.id)
  }
}

// Soot, oxidised steel, exposed rim, dark puncture. Transparent outer texels
// let a long deck triangle extend past the projector without a square border.
function breachMaterial() {
  const n = 128, pixels = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4
    const u = 2 * x / (n - 1) - 1, v = 2 * y / (n - 1) - 1
    const phi = Math.atan2(v, u), r = Math.hypot(u, v)
    const grain = Math.sin(541 * x + 73 * y + 31 * x * y)
    const ridge = Math.sin(5 * phi) + .5 * Math.sin(phi * 13) + .45 * Math.sin(17 * phi)
    const d = r * (1.1 + .117 * ridge + .067 * grain)
    const edge = d > .29 && d < .33
    const shade = edge ? 98 + 39 * grain : d < .29 ? 11 : 38 + 14 * grain
    pixels[i] = shade + (d > .32 && d < .44 ? 13 : 0)
    pixels[i + 1] = shade * .89
    pixels[i + 2] = shade * .79
    pixels[i + 3] = 255 * Math.min(1, Math.max(0, (.96 - d) * 1.7)) * (1 - THREE.MathUtils.smoothstep(r, .81, .99))
  }
  const map = new THREE.DataTexture(pixels, n, n)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = map.needsUpdate = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  return new THREE.MeshBasicMaterial({
    map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, forceSinglePass: true,
  })
}

let soot: THREE.MeshBasicMaterial | undefined

export function scarSample() {
  return new THREE.Mesh(new THREE.BufferGeometry(), soot ??= breachMaterial())
}

// Project onto the actual curved shell and raised forecastle, leaving other
// instances of the same hull, gun pivots and model buffers untouched.
function tornPlate(model: THREE.Object3D, mark: Scar) {
  const hull = model.children[0]
  if (!hull) return
  const beam = Number(model.userData.waterlineBeam)
  const x = Number(model.userData.waterlineLength) * mark.along
  const side = mark.side
  const y = (side ? .094 : mark.across) * beam
  const radius = mark.size * beam
  const positions: number[] = [], uvs: number[] = [], colors: number[] = []
  const point = new THREE.Vector3(x, y, -Infinity)
  const normal = new THREE.Vector3()
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const vertex = (p: THREE.Vector3, u: number, v: number, shade = 1) => {
    positions.push(p.x, p.y, p.z)
    uvs.push(u, v)
    colors.push(shade, shade, shade)
  }
  const project = (p: THREE.Vector3) => vertex(p, .5 + (p.x - x) / (2 * radius),
    .5 + ((side ? p.y : p.z) - y) / (2 * radius))
  model.updateWorldMatrix(true, false)
  hull.updateWorldMatrix(false, true)
  const inverse = model.matrixWorld.clone().invert()
  let depth = -Infinity
  hull.traverseVisible(mesh => {
    if (!(mesh instanceof THREE.Mesh) || mesh instanceof THREE.InstancedMesh) return
    const geometry = mesh.geometry
    const pos = geometry.getAttribute('position')
    const index = geometry.index
    const transform = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)
    const read = (p: THREE.Vector3, i: number) =>
      p.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(transform)
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      read(a, i); read(b, i + 1); read(c, i + 2)
      if (Math.max(a.x, b.x, c.x) < x - radius || Math.min(a.x, b.x, c.x) > x + radius) continue
      const ay = side ? a.y : a.z, by = side ? b.y : b.z, cy = side ? c.y : c.z
      if (Math.max(ay, by, cy) < y - radius || Math.min(ay, by, cy) > y + radius) continue
      if (side ? side * (a.z + b.z + c.z) <= 0 : a.y + b.y + c.y <= 0) continue
      const det = (by - cy) * (a.x - c.x) + (c.x - b.x) * (ay - cy)
      if (Math.abs(det) < 1e-10) continue
      project(a); project(b); project(c)
      const u = ((by - cy) * (x - c.x) + (c.x - b.x) * (y - cy)) / det
      const v = ((cy - ay) * (x - c.x) + (a.x - c.x) * (y - cy)) / det
      if (u < 0 || v < 0 || u + v > 1) continue
      const z = side ? side * (u * a.z + v * b.z + (1 - u - v) * c.z) : u * a.y + v * b.y + (1 - u - v) * c.y
      if (z <= depth) continue
      depth = z
      THREE.Triangle.getNormal(a, b, c, normal)
      if ((side ? normal.z * side : normal.y) < 0) normal.negate()
      point.set(x, side ? y : z, side ? side * z : y)
    }
  })
  if (!positions.length) return
  if (Number.isFinite(depth) && mark.size > .2) {
    // Fold the lip of the hole up into separate petals with torn tips.
    const tangent = new THREE.Vector3(1, 0, 0).projectOnPlane(normal).normalize()
    const bitangent = new THREE.Vector3().crossVectors(normal, tangent)
    const rim = (angle: number, r: number, lift: number) => point.clone()
      .addScaledVector(tangent, radius * r * Math.cos(angle))
      .addScaledVector(bitangent, radius * r * Math.sin(angle)).addScaledVector(normal, radius * lift)
    for (let i = 0; i < 13; i++) {
      const angle = i * 2 * Math.PI / 13
      const tear = Math.sin(mark.tick * 37 + i * 1.73)
      vertex(rim(angle, .31, -.014), .68, .5, .8)
      vertex(rim(angle + .51, .32, -.014), .68, .5, .94)
      vertex(rim(angle + .29, .24 + .06 * tear, .11 + .08 * tear), .67, .5, 2.2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const plate = new THREE.Mesh(geometry, soot ??= breachMaterial())
  plate.name = 'torn-plating'
  plate.renderOrder = 1
  return plate
}

export class HullScars {
  private readonly plates = new Map<Scar, THREE.Mesh>()
  private readonly missed = new WeakSet<Scar>()
  constructor(private readonly model: THREE.Object3D) {}

  sync(marks: readonly Scar[]) {
    for (const [mark, mesh] of this.plates) {
      if (marks.includes(mark)) continue
      mesh.geometry.dispose()
      mesh.removeFromParent()
      this.plates.delete(mark)
    }
    for (const mark of marks) {
      if (this.plates.has(mark) || this.missed.has(mark)) continue
      const plate = tornPlate(this.model, mark)
      if (plate) {
        this.model.add(plate)
        this.plates.set(mark, plate)
      } else this.missed.add(mark)
    }
  }
}
