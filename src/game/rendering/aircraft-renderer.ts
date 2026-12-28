import * as THREE from 'three'
import type { AircraftEntity } from '../simulation/types'
import type { WorldToScreen } from './ship-projection'
import type { ChaseCamera } from './chase-camera'
import parts from './assets/aircraft.json'

type Airframe = keyof typeof parts.frames
const palette: Record<string, number> = {
  ivory: 0xfff6df, sage: 0x9eb69a, azure: 0x86bde6, silver: 0xd5e2eb,
  gold: 0xffaf18, scarlet: 0xdc3525, glass: 0x123348, sky: 0x438aa9,
  edge: 0xa9b6b8, steel: 0x394855, dark: 0x19232a,
}

// One indexed mesh per airframe. Keep the Blender proportions at tactical zoom.
export function aircraftGeometry(kind: Airframe): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = []
  for (const surface of parts.frames[kind]) {
    const offset = positions.length / 3
    const color = new THREE.Color(palette[surface.material])
    for (let i = 0; i < surface.positions.length; i += 3) colors.push(color.r, color.g, color.b)
    for (const index of surface.indices) indices.push(offset + index)
    positions.push(...surface.positions)
    normals.push(...surface.normals)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return geometry
}

export function aircraftPose(plane: AircraftEntity, scale: number, w2s: WorldToScreen, tick: number, tilt: number,
  chase?: ChaseCamera) {
  const { x, y, z } = plane.pos
  const [sx, sy] = chase ? chase.project(x, y, z) : w2s(x, y)
  let yaw: number
  if (chase) {
    const eye = chase.camera.position
    yaw = Math.atan2(y + eye.y, x - eye.x) - plane.angle
  } else {
    // Undo the vertical foreshortening before rotating the local -Z nose.
    const [fx, fy] = w2s(x + Math.cos(plane.angle), y + Math.sin(plane.angle))
    yaw = Math.atan2(sx - fx, (sy - fy) / tilt)
  }
  const falling = plane.phase === 'crashing'
  const age = tick - (plane.crashTick ?? tick)
  const pitch = falling ? -.72 : plane.phase === 'takeoff' && z > 0 ? .23 : 0
  const roll = falling ? age * .16 : 0
  const spin = (falling ? tick - age : tick) * .73
  return { spin, x: sx, y: chase ? sy : sy - z * scale, yaw, pitch, roll, pixelsPerUnit: Math.max(plane.airframe === 'fighter' ? 1.6 : 1.35, 1 + scale * 8.4) }
}

// Terrain and fog are on the 2D overlay above the sea. Composite a small
// transparent Three.js view here so departing aircraft stay above the runway.
class AircraftView {
  private readonly renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  private readonly camera = new THREE.OrthographicCamera(-10, 10, 10, -10, .1, 60)
  private readonly scene = new THREE.Scene()
  private readonly models = new Map<Airframe, THREE.Mesh>()
  private readonly material = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 18 })

  private readonly rotor = new THREE.BufferGeometry()
  private readonly bladePaint = new THREE.MeshPhongMaterial({ color: palette.dark })

  constructor() {
    this.rotor.setAttribute('position', new THREE.Float32BufferAttribute(parts.rotor.positions, 3))
    this.rotor.setAttribute('normal', new THREE.Float32BufferAttribute(parts.rotor.normals, 3))
    this.rotor.setIndex(parts.rotor.indices)
    this.renderer.setSize(192, 192, false)
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2)
    sun.position.set(-4, 8, 3)
    this.scene.add(sun, new THREE.HemisphereLight(0xf4fbff, 0x8292a6, 1.85))
  }

  draw(kind: Airframe, pose: ReturnType<typeof aircraftPose>, tilt: number) {
    let model = this.models.get(kind)
    if (!model) {
      model = new THREE.Mesh(aircraftGeometry(kind), this.material)
      for (const hub of parts.hubs[kind]) {
        const propeller = new THREE.Mesh(this.rotor, this.bladePaint)
        propeller.position.fromArray(hub)
        model.add(propeller)
      }
      this.models.set(kind, model)
      this.scene.add(model)
    }
    for (const propeller of model.children) propeller.rotation.z = pose.spin
    model.visible = true
    model.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ')
    this.camera.position.set(0, 25 * tilt, 25 * Math.sqrt(1 - tilt * tilt))
    this.camera.lookAt(0, 0, 0)
    this.renderer.render(this.scene, this.camera)
    model.visible = false
    return this.renderer.domElement
  }
}

let view: AircraftView | undefined

export function renderAircraft(ctx: CanvasRenderingContext2D, plane: AircraftEntity, scale: number, w2s: WorldToScreen,
  tick: number, tilt = Math.sin(.6), chase?: ChaseCamera): void {
  if (plane.phase === 'crashed') return
  const { x, y, z } = plane.pos
  if (chase) {
    if (chase.forwardDistance(x, y) <= 0) return
    scale = chase.scaleAt(x, y, z)
    const eye = chase.camera.position
    tilt = (eye.z - z) / Math.hypot(x - eye.x, y + eye.y, eye.z - z)
  }
  const pose = aircraftPose(plane, scale, w2s, tick, tilt, chase)
  const r = 10 * pose.pixelsPerUnit
  const altitude = plane.pos.z * scale
  if (pose.x < -r - altitude || pose.x > ctx.canvas.width + r ||
      pose.y < -r - altitude * 1.1 || pose.y > ctx.canvas.height + r) return
  view ??= new AircraftView()
  const image = view.draw(plane.airframe ?? 'bomber', pose, tilt)
  ctx.save()
  ctx.globalAlpha = .24
  ctx.filter = 'brightness(0)'
  const [shadowX, shadowY] = chase ? w2s(x, y) : [pose.x + altitude * .15, pose.y + altitude * 1.08]
  ctx.drawImage(image, shadowX - r, shadowY - r, r * 2, r * 2)
  ctx.globalAlpha = 1
  ctx.filter = 'none'
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, pose.x - r, pose.y - r, r * 2, r * 2)
  ctx.restore()
}
