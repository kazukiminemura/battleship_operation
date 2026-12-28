import * as THREE from 'three'
import { MODEL_UNITS_PER_METRE as unit } from '../data/ship-dimensions'
import { coastalFittings } from './coastal-fittings'
import { coastalPlan, coastalShell, isCoastalVessel, type CoastalPlan, sides } from './coastal-hull'
import { metricArmament } from './metric-armament'
import { bowSheer } from './naval-geometry'
import type { ShipDesignerPreviewConfig } from './three-ship-designer-renderer'
import { addWeapon, MOUNT_LENGTH_SCALE, shipFrame } from './weapon-model'

export { isCoastalVessel }
const templates = new Map<string, ReturnType<typeof buildHull>>()
const box = new THREE.BoxGeometry()

// Keep the original hull-relative dimensions and matrix precision for fire control.
// The gun solver groups nearby triangles per mesh. Keep overlapping silhouettes
// in separate batches so that the space between the mast, glass and roof stays clear.
function clearanceBatch(l: number, w: number, h: number) {
  const geometry = new THREE.BufferGeometry()
  const points: number[] = []
  const indices: number[] = []
  const vertices = box.getAttribute('position')
  function block(x: number, y: number, length: number, height: number, width: number, z = 0) {
    const offset = points.length / 3
    for (let i = 0; i < vertices.count; i++) {
      points.push(l * x + vertices.getX(i) * (l * length), h + w * y + vertices.getY(i) * (w * height),
        w * z + vertices.getZ(i) * (w * width))
    }
    for (let j = 0; j < box.index!.count; j++) indices.push(offset + box.index!.getX(j))
  }
  function finish() {
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float64Array(points), 3))
    geometry.setIndex(indices)
    return geometry
  }
  return { block, finish }
}

function clearanceGeometry({ role, bridge, rise, l, w, h }: CoastalPlan) {
  const lower = clearanceBatch(l * unit, w * unit, h * unit)
  const upper = clearanceBatch(l * unit, w * unit, h * unit)
  lower.block(bridge, rise / 2, .17, rise, .7)
  upper.block(bridge, rise + .055, .15, .11, .74)
  const roof = role === 'boat' ? upper : lower
  roof.block(bridge, rise + .135, .175, .05, .79)
  lower.block(bridge - .05, rise + .36, .008, .43, .035)
  upper.block(bridge - .05, rise + .49, .013, .035, .36)
  if (role === 'missile') upper.block(bridge - .05, rise + .58, .024, .15, .51)
  if (role === 'transport') {
    for (const x of [-.115, .04, .195]) {
      const hold = x === .04 ? upper : lower
      hold.block(x, .04, .15, .08, .83)
      for (const side of sides) hold.block(x, .19, .14, .26, .36, side * .2)
    }
    for (const x of [-.195, .275]) {
      lower.block(x, .46, .012, .92, .07)
      upper.block(x, .9, .013, .045, .85)
    }
  }
  if (role === 'patrol') {
    lower.block(-.16, .33, .07, .66, .37)
    upper.block(-.16, .52, .075, .14, .39)
    lower.block(-.32, .12, .13, .24, .58)
  }
  if (role === 'boat') for (const z of [-.22, .22]) lower.block(-.295, .065, .21, .13, .23, z)
  return { lower: lower.finish(), upper: upper.finish() }
}

function buildHull(plan: CoastalPlan, gun?: number) {
  const { shell, ends } = coastalShell(plan)
  const { fittings, cabin, outlets } = coastalFittings(plan, gun)
  const { lower, upper } = clearanceGeometry(plan)
  fittings.geometry.userData.clearanceGeometry = lower
  cabin.geometry.userData.clearanceGeometry = upper
  const bridge = new THREE.Object3D()
  bridge.name = 'coastal-bridge'
  bridge.position.set(plan.bridge * plan.l, plan.h + plan.w * (plan.rise + .12), 0).multiplyScalar(unit)
  const funnelOutlets = outlets.map(({ x, y, z, radius }) => ({ x: x * unit, y: y * unit, z: z * unit, radius: radius * unit }))
  return { plan, shell, fittings, cabin, bridge, ends, funnelOutlets }
}

// Cache only fixed geometry. Mounts retain separate yaw and elevation axes for each ship.
export function coastalVessel({ hull, weapons }: ShipDesignerPreviewConfig, clearance = false) {
  const id = hull.templateId
  if (!isCoastalVessel(id)) return
  const battery = weapons.find(weapon => weapon.type === 'gun')
  const seat = battery && -battery.mount.y * MOUNT_LENGTH_SCALE
  const key = id + '/' + (seat ?? '')
  let template = templates.get(key)
  if (!template) {
    template = buildHull(coastalPlan(id), seat)
    templates.set(key, template)
  }
  const { plan, shell, fittings, cabin, bridge, ends, funnelOutlets } = template
  const ship = new THREE.Group()
  const l = plan.l * unit, h = plan.h * unit
  ship.name = plan.role === 'transport' ? '輸送船' : plan.role === 'patrol' ? '哨戒艇' : plan.role === 'boat' ? '高速ボート' : id
  ship.add(shell.clone(), fittings.clone(), cabin.clone(), bridge.clone())
  ship.userData = { waterlineLength: l, waterlineBeam: plan.w * unit, shellScale: [1, 1, 1], shellEnds: ends, funnelOutlets }
  for (const weapon of weapons) {
    const gun = weapon.type === 'gun' && metricArmament(weapon.id, weapon.barrels ?? 1, clearance)?.model
    if (!gun) {
      addWeapon(ship, weapon, shipFrame(hull), undefined, clearance)
      continue
    }
    const x = -weapon.mount.y * MOUNT_LENGTH_SCALE
    gun.position.set(x * l, h + bowSheer(x + .5, h / .44), 0)
    gun.rotation.y = -Math.PI / 2
    gun.name = weapon.name
    gun.userData = { weaponId: weapon.id, weaponType: weapon.type, canTraverse: true,
      designInstanceId: weapon.instanceId, baseRotationY: gun.rotation.y }
    ship.add(gun)
  }
  return ship
}
