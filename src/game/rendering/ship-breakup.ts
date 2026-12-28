import * as THREE from 'three'
import { splitShell, wreckSamples } from './wreck-geometry'
import { magazineTick } from './boss-sinking'
import { sinkingTicks } from './sinking'

// Fracture coincides with the main magazine fire. Submergence is still
// governed by the existing wreck clock, including the final mission kill.
export const fractureAt = magazineTick / sinkingTicks

// A folded strip with a jagged torn edge catches the light as it tumbles.
const shard = new THREE.BufferGeometry()
shard.setAttribute('position', new THREE.Float32BufferAttribute([
  -.51, .4, -.45, -.41, .4, .6, -.16, -.7, -.1, -.1, 0, .43,
  .19, -.3, -.58, .56, 1, -.33, .39, .6, .5, .45, .24, .1,
], 3))
shard.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 7, 4, 7, 5, 4, 3, 6, 7])
shard.computeVertexNormals()
const steel = new THREE.MeshStandardMaterial({
  color: 0x715745, roughness: .56, metalness: .52, flatShading: true, side: THREE.DoubleSide,
})
const pose = new THREE.Object3D()

export function breakupSamples() {
  return [...wreckSamples(), new THREE.InstancedMesh(shard, steel, 1)]
}

export class ShipBreakup {
  private readonly length: number
  private readonly cut: number
  private readonly halves: ReturnType<typeof splitShell>
  private readonly fragments: THREE.InstancedMesh
  private readonly original: THREE.Object3D[]

  constructor(model: THREE.Object3D, large: boolean, night: boolean) {
    this.length = Number(model.userData.waterlineLength)
    this.cut = -this.length * .075
    this.halves = splitShell(model, this.cut, Number(model.userData.waterlineBeam), night)
    this.fragments = new THREE.InstancedMesh(shard, steel, large ? 32 : 12)
    this.fragments.name = 'ejected-armour'
    this.fragments.frustumCulled = false
    this.original = model.children.filter(child => child.visible)
    for (const child of this.original) child.visible = false
    const { bow, stern } = this.halves
    bow.name = 'fractured-bow'
    stern.name = 'fractured-stern'
    model.add(bow, stern, this.fragments)
  }

  update(progress: number) {
    const t = THREE.MathUtils.clamp((progress - fractureAt) / (1 - fractureAt), 0, 1)
    const shock = 1 - (1 - t) ** 4
    const { bow, stern } = this.halves
    // Momentum opens the seam first. Water entering the exposed compartments
    // pulls both cut faces under; the heavy stern disappears first.
    bow.position.set(this.cut + this.length * .053 * shock, -this.length * (.129 * t + .56 * t ** 5), 0)
    stern.position.set(this.cut - this.length * .046 * shock, -this.length * (.082 * t + .59 * t ** 5), 0)
    bow.rotation.set(.48 * t, -.085 * shock, .54 * t)
    stern.rotation.set(-.69 * t, .127 * shock, -.76 * t)
    let count = 0
    for (let i = 0; i < this.fragments.instanceMatrix.count; i++) {
      const phase = 2.4 * i, u = Math.sin(i * 73.7)
      const age = (t - (i % 4) * .026) / (.63 + .21 * u)
      if (age < 0 || age > 1) continue
      const extent = this.length * (.16 + .19 * Math.sin(phase * 7) ** 2) * age
      const height = this.length * (.08 + .21 * u ** 2)
      pose.position.set(this.cut + extent * Math.cos(phase), (1 - age) * (4 * height * age + this.length * .034),
        extent * Math.sin(phase))
      pose.rotation.set(phase + age * 8, age * (7 + 5 * u), phase * 3 + age * 13)
      const span = this.length * (.009 + .024 * Math.abs(u))
      pose.scale.set(span, span * .12, span * (.42 + u * .18))
      pose.updateMatrix()
      this.fragments.setMatrixAt(count++, pose.matrix)
    }
    this.fragments.count = count
    this.fragments.instanceMatrix.needsUpdate = true
  }

  dispose() {
    for (const child of this.original) child.visible = true
    for (const half of Object.values(this.halves)) {
      half.removeFromParent()
      for (const part of half.children) if (part instanceof THREE.InstancedMesh) part.dispose()
    }
    this.fragments.removeFromParent()
    this.fragments.dispose()
  }
}
