import * as THREE from 'three'
import { type ShipShapeClass, SHIP_SHAPES, worldUnitsPerMetre } from '../data/ship-dimensions'
import { ballisticProfile } from '../simulation/gun-profiles'
import type { CombatState, ProjectileEntity } from '../simulation/types'
import type { ChaseCamera } from './chase-camera'
import { shellFrame } from './chase-shell'
import { projectileWorldPoint } from './projectile-renderer'

const capacity = 80
const up = new THREE.Vector3(0, 1, 0)
const direction = new THREE.Vector3()
const pose = new THREE.Object3D()
const finish = {
  AP: new THREE.Color(0xd4e0ec), HE: new THREE.Color(0xffca8a), SAP: new THREE.Color(0xf3dcbd),
}

// Revolve a steel ogive, recessed base and raised copper driving bands. The
// tail and tip match the Blender flight atlas used below the detail threshold.
function round() {
  const rings = [
    [0, -1.74], [.42, -1.74], [.487, -1.58], [.49, -1.43],
    [.526, -1.4], [.526, -1.22], [.49, -1.19], [.49, -1.05],
    [.518, -1.04], [.518, -.94], [.49, -.91], [.49, .46],
    [.48, .55], [.39, .97], [.24, 1.37], [.082, 1.68], [0, 1.74],
  ] as const
  const geometry = new THREE.LatheGeometry(rings.map(([r, y]) => new THREE.Vector2(r, y)), 14)
  const positions = geometry.getAttribute('position')
  const tint = new THREE.Color()
  const colors = new Float32Array(positions.count * 3)
  for (let i = 0; i < positions.count; i++) {
    const [r, y] = rings[i % rings.length]!
    tint.setHex(r > .5 ? 0xeb9857 : y < -1.7 ? 0x252932 : y > .5 ? 0xc8c9c3 : 0x565c66)
    tint.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

// Share the projected diameter cutoff with the long-range tracer pass.
export function shellBody(state: CombatState, shell: ProjectileEntity, scale: number) {
  if (!shell.bore || (shell.weaponType !== 'gun' && shell.weaponType !== 'secondary')) return
  const profile = ballisticProfile(shell.weaponId)
  if (!profile || profile.caliber < 100) return
  const owner = state.entities.get(shell.ownerId)
  const hull: ShipShapeClass = owner?.kind === 'ship' ? SHIP_SHAPES[owner.templateId] ?? 'destroyer' : 'destroyer'
  const diameter = profile.caliber * worldUnitsPerMetre(hull) / 1000
  const { width } = shellFrame(diameter * scale, 0, profile.shellType)
  if (width >= 2.45) return { width, type: profile.shellType }
}

export class ShellBatch {
  readonly mesh = new THREE.InstancedMesh(round(), new THREE.MeshStandardMaterial({
    roughness: .31, metalness: .78, vertexColors: true,
  }), capacity)
  readonly modelled = new Set<ProjectileEntity>()

  constructor() {
    this.mesh.count = 0
    this.mesh.name = 'close-shells'
    this.mesh.setColorAt(0, finish.AP)
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }

  update(state: CombatState, shells: readonly ProjectileEntity[], chase?: ChaseCamera) {
    this.modelled.clear()
    this.mesh.count = 0
    if (chase) for (const shell of shells) {
      if (this.mesh.count >= capacity) break
      if (!shell.bore) continue
      const life = Math.max(1, shell.initialLifetime), age = life - shell.lifetime
      const head = projectileWorldPoint(shell, age / life)
      const scale = chase.scaleAt(head.x, head.y, head.z)
      if (chase.forwardDistance(head.x, head.y) <= 0) continue
      const frame = shellBody(state, shell, scale)
      if (!frame) continue
      const prev = projectileWorldPoint(shell, (age - 1) / life)
      const next = projectileWorldPoint(shell, (age + 1) / life)
      direction.set(next.x - prev.x, prev.y - next.y, next.z - prev.z).normalize()
      pose.position.set(head.x, -head.y, head.z)
      pose.quaternion.setFromUnitVectors(up, direction)
      pose.scale.setScalar(frame.width / scale)
      pose.updateMatrix()
      this.mesh.setColorAt(this.mesh.count, finish[frame.type])
      this.mesh.setMatrixAt(this.mesh.count++, pose.matrix)
      this.modelled.add(shell)
    }
    this.mesh.visible = this.mesh.count > 0
    if (!this.mesh.count) return
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.instanceColor!.needsUpdate = true
  }
}
