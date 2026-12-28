import * as THREE from 'three'
import type { AircraftEntity } from '../simulation/types'
import type { WorldToScreen } from './ship-projection'
import type { ChaseCamera } from './chase-camera'
import parts from './assets/aircraft.json'
import { jetGeometry } from './jet-geometry'
import { warbirdGeometry } from './warbird-geometry'

type Airframe = NonNullable<AircraftEntity['airframe']>
const baseFrames = {
  bomber: 'bomber', heavy: 'heavy', attacker: 'attacker', fighter: 'fighter',
  torpedo: 'attacker', dive: 'bomber', rocket: 'fighter',
} as const
const palette: Record<string, number> = {
  ivory: 0xfff6df, sage: 0x9eb69a, azure: 0x86bde6, silver: 0xd5e2eb,
  gold: 0xffaf18, scarlet: 0xdc3525, glass: 0x123348, sky: 0x438aa9,
  edge: 0xa9b6b8, steel: 0x394855, dark: 0x19232a,
}

// One indexed mesh per airframe. Keep the Blender proportions at tactical zoom.
export function aircraftGeometry(kind: Airframe): THREE.BufferGeometry {
  if (kind === 'naval-jet' || kind === 'strike-jet' || kind === 'flying-wing') return jetGeometry(kind)
  if (kind === 'gull' || kind === 'twin') return warbirdGeometry(kind)
  const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = []
  for (const surface of parts.frames[baseFrames[kind]]) {
    const offset = positions.length / 3
    const paint = kind === 'torpedo' && surface.material === 'azure' ? 0x4bbabc
      : kind === 'dive' && surface.material === 'ivory' ? 0xe5a15c
      : kind === 'rocket' && surface.material === 'silver' ? 0xa8a4d4 : palette[surface.material]
    const color = new THREE.Color(paint)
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
  // Deform the wing panels and their markings together, leaving the engine and hub aligned.
  if (kind === 'torpedo' || kind === 'dive' || kind === 'rocket') {
    const points = geometry.getAttribute('position')
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i), z = points.getZ(i)
      const span = Math.abs(x) - .7
      if (span <= 0 || z > 2.5) continue
      if (kind === 'torpedo') points.setX(i, x + Math.sign(x) * span * .23)
      if (kind === 'dive') {
        const gull = -.25 * Math.min(span, 1.5) + .22 * Math.max(0, span - 1.5)
        points.setXYZ(i, x * 1.06, points.getY(i) + gull, z)
      }
      if (kind === 'rocket') points.setXYZ(i, x * 1.12, points.getY(i), z + span * .42)
    }
    geometry.computeVertexNormals()
  }
  return geometry
}

function externalStores(kind: Airframe) {
  const rockets = kind === 'rocket' || kind === 'strike-jet' || kind === 'naval-jet'
  if (kind !== 'torpedo' && kind !== 'dive' && kind !== 'gull' && !rockets) return
  const rack = new THREE.Group()
  const body = new THREE.SphereGeometry(1, 12, 10)
  const rail = new THREE.BoxGeometry(.14, .45, 1.2)
  const steel = new THREE.MeshPhongMaterial({ color: palette.steel })
  const tip = new THREE.MeshPhongMaterial({ color: palette.gold })
  const stations = rockets ? [-3.2, -2.5, 2.5, 3.2] : [0]
  const radius = rockets ? .2 : .36
  const length = kind === 'torpedo' ? 5.8 : rockets ? 3.4 : 2.6
  for (const x of stations) {
    const y = x ? -.4 : -.98
    const pylon = new THREE.Mesh(rail, steel)
    pylon.position.set(x, y + radius, x ? .65 : 0)
    const casing = new THREE.Mesh(body, steel)
    casing.scale.set(radius, radius, length / 2)
    casing.position.set(x, y, 0)
    const nose = new THREE.Mesh(body, tip)
    nose.scale.set(radius * .8, radius * .8, length * .12)
    nose.position.set(x, y, -length * .4)
    rack.add(pylon, casing, nose)
  }
  return rack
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
  return { ...aircraftMotion(plane, tick, scale), x: sx, y: chase ? sy : sy - z * scale, yaw }
}

export function aircraftMotion(plane: AircraftEntity, tick: number, scale: number) {
  const { z } = plane.pos
  const falling = plane.phase === 'crashing'
  const age = tick - (plane.crashTick ?? tick)
  const pitch = falling ? -.72 : plane.phase === 'takeoff' && z > 0 ? .23
    : plane.vel?.z ? Math.atan2(plane.vel.z, Math.hypot(plane.vel.x, plane.vel.y)) : 0
  const roll = falling ? age * .16 : 0
  const spin = (falling ? tick - age : tick) * .73
  const compact = plane.airframe === 'fighter' || plane.airframe === 'rocket'
  return { spin, loaded: plane.phase === 'takeoff' || plane.phase === 'attack',
    pitch, roll, pixelsPerUnit: Math.max(compact ? 1.6 : 1.35, 1 + scale * 8.4) }
}

const material = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 18 })
const rotor = new THREE.BufferGeometry()
const bladePaint = new THREE.MeshPhongMaterial({ color: palette.dark })
rotor.setAttribute('position', new THREE.Float32BufferAttribute(parts.rotor.positions, 3))
rotor.setAttribute('normal', new THREE.Float32BufferAttribute(parts.rotor.normals, 3))
rotor.setIndex(parts.rotor.indices)
const templates = new Map<Airframe, THREE.Mesh>()

// The chart thumbnail and the chase scene share geometry, never live pose.
export function airframeModel(kind: Airframe) {
  let model = templates.get(kind)
  if (!model) {
    model = new THREE.Mesh(aircraftGeometry(kind), material)
    const stores = externalStores(kind)
    if (stores) model.add(stores)
    const hubs = kind === 'gull' ? [[0,0,-4.56]]
      : kind === 'twin' ? [[-2.48,0,-4.1],[2.48,0,-4.1]]
      : kind === 'naval-jet' || kind === 'strike-jet' || kind === 'flying-wing' ? [] : parts.hubs[baseFrames[kind]]
    for (const hub of hubs) {
      const propeller = new THREE.Mesh(rotor, bladePaint)
      propeller.position.fromArray(hub)
      propeller.scale.setScalar(kind === 'gull' ? 1.48 : kind === 'twin' ? 1.31 : 1)
      model.add(propeller)
    }
    model.name = kind
    templates.set(kind, model)
  }
  return model.clone()
}

export function rigAircraft(model: THREE.Mesh, pose: ReturnType<typeof aircraftMotion>) {
  for (const child of model.children) {
    if (child instanceof THREE.Group) child.visible = pose.loaded
    else child.rotation.z = pose.spin
  }
}

// Terrain and fog are on the 2D overlay above the sea. Composite a small
// transparent Three.js view here so departing aircraft stay above the runway.
class AircraftView {
  private readonly renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  private readonly camera = new THREE.OrthographicCamera(-10, 10, 10, -10, .1, 60)
  private readonly scene = new THREE.Scene()
  private readonly models = new Map<Airframe, THREE.Mesh>()

  constructor() {
    this.renderer.setSize(192, 192, false)
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2)
    sun.position.set(-4, 8, 3)
    this.scene.add(sun, new THREE.HemisphereLight(0xf4fbff, 0x8292a6, 1.85))
  }

  draw(kind: Airframe, pose: ReturnType<typeof aircraftPose>, tilt: number) {
    let model = this.models.get(kind)
    if (!model) {
      model = airframeModel(kind)
      this.models.set(kind, model)
      this.scene.add(model)
    }
    rigAircraft(model, pose)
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
