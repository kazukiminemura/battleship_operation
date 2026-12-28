import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { airfield, airfieldSites, pavementRects } from '../data/airfield'
import { batterySpec } from '../data/coastal-battery'
import { buildingSite, facilities } from '../data/facilities'
import { fuelTank, shedHalfDepth, shedHalfWidth, tankRadius, warehouse } from '../data/port'
import type { BuildingEntity } from '../simulation/types'
import { hangarRoof, runwayLights } from './facility-layout'
import { rubble } from './facility-details'
import { siteUV } from './harbor-finish'

export const quayHeight = 10
export const siteHeight = 20

// Bake the fixed fittings into one draw call per site. All coordinates below
// are local to the site, with +Y north and +Z up.
class Site {
  private readonly parts: THREE.BufferGeometry[] = []
  private readonly lamps: number[] = []

  add(shape: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, glow = 0) {
    const count = shape.getAttribute('position').count
    if (!shape.hasAttribute('color')) {
      const rgb = new THREE.Color(color)
      const colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
      for (let i = 0; i < count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
      shape.setAttribute('color', colors)
      shape.setAttribute('lamp', new THREE.BufferAttribute(new Float32Array(count).fill(glow), 1))
    }
    siteUV(shape)
    if (!shape.index) shape.setIndex(Array.from({ length: count }, (_, i) => i))
    this.parts.push(shape.translate(x, y, z))
  }

  box(x: number, y: number, bottom: number, w: number, d: number, h: number, color: number) {
    this.add(new THREE.BoxGeometry(w, d, h), color, x, y, bottom + h / 2)
  }

  stripe(x: number, y: number, z: number, width: number, length: number, color: number) {
    this.add(new THREE.PlaneGeometry(width, length), color, x, y, z)
  }

  light(x: number, y: number, base: number, color: number) {
    this.add(new THREE.BoxGeometry(6.5, 5.8, 5), color, x, y, base + 2.5, 1.55)
    this.lamps.push(x, y, base + 5, color)
  }

  drum(bottom: number, radius: number, h: number, color: number) {
    this.add(new THREE.CylinderGeometry(radius, radius, h, 20).rotateX(Math.PI / 2), color, 0, 0, bottom + h / 2)
  }

  geometry() {
    const geometry = mergeGeometries(this.parts)
    if (this.lamps.length) geometry.userData.lamps = this.lamps
    return geometry
  }
}

export function station(outline: THREE.Vector2[]) {
  const yard = new Site()
  const deck = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: quayHeight, bevelEnabled: false })
  yard.add(deck, 0x858174)
  // Truck access between warehouses and gun emplacements. These thin road
  // markings are planes so no hidden walls enter the shadow pass.
  yard.stripe(0, -17, quayHeight + .2, 1610, 36, 0x494c49)
  yard.stripe(85, 120, quayHeight + .2, 36, 239, 0x4c504e)
  for (let x = -770; x < 781; x += 56) yard.stripe(x, -17, quayHeight + .55, 25, 2, 0xe4cca1)
  for (let y = 21; y < 222; y += 46) yard.stripe(85, y, quayHeight + .55, 2, 22, 0xe4cca1)
  for (const side of [-1, 1]) {
    for (const [left, right] of [[55, 570], [680, 850]] as const) {
      const length = right - left
      const x = side * (left + right) * .5
      yard.light(x, -173, quayHeight + 1, 0xffd27f)
      yard.box(x, -177, 5, length, 8, 6, 0x454944)
      yard.stripe(x, -171, quayHeight + .35, length, 5, 0xc9a449)
      for (let u = left + 25; u < right; u += 51) {
        yard.box(u * side, -181, 0, 8, 5, 13, 0x202929)
        yard.box(u * side, -168, quayHeight, 5, 5, 5, 0x282e2b)
        yard.stripe(u * side, -171, quayHeight + .6, 20, 6, 0x363737)
      }
    }
  }
  // Find the actual pier ends in the collision outline, leaving the water
  // between them open even when the station moves to another chart.
  for (const [i, a] of outline.entries()) {
    const b = outline[(i + 1) % outline.length]!
    if (a.y > -300 || a.y !== b.y) continue
    const x = (a.x + b.x) / 2, span = Math.abs(a.x - b.x)
    yard.box(x, a.y + 11, quayHeight, span * .91, 9, 1, 0xd4b25e)
    yard.light(x, a.y + 11, quayHeight + 1, x < 0 ? 0xff7352 : 0x62f1c7)
    for (const side of [-1, 1]) {
      const edge = x + side * span * .4
      const length = -180 - a.y
      yard.box(x + side * span * .495, a.y + length / 2, 4, 4, length, 5, 0x464a49)
      yard.stripe(x + side * 26, a.y + length / 2, quayHeight + .24, 3, length - 44, 0x313630)
      for (let y = a.y + 30; y < -180; y += 58) {
        yard.box(edge, y, quayHeight, 8, 13, 6, 0x282e2c)
        yard.box(x + side * span * .505, y, 1, 5, 13, 11, 0x1d2426)
        yard.stripe(edge, y, quayHeight + 6.2, 7.5, 12.5, 0xc29139)
      }
    }
    for (let j = 0; j < 4; j++) {
      const y = -212 - j * 42
      const stacks = j === (x > 0 ? 1 : 2) && x !== 0 ? 2 : 1
      for (let k = 0; k < stacks; k++) {
        const color = [0x984634, 0x425c67, 0xae844e, 0x465947][(j + k + (x < 0 ? 2 : 0)) % 4]!
        yard.box(x, y, quayHeight + k * 24, 40, 34, 24, color)
        yard.box(x, y, quayHeight + k * 24 + 21, 41, 35, 2, 0x443f39)
      }
    }
  }
  return yard.geometry()
}

function runway(site: Site, base: number) {
  const { runway, width, lane, marking, joint, threshold, taxiway, taxiWidth } = airfield
  const white = 0xe9e7d7, yellow = 0xe5b755
  for (let n = -10; n <= 10; n++) site.stripe(n * runway / 24, 0, base + .31, joint * 2, marking * 2, white)
  site.stripe(0, -lane, base + .26, taxiway - taxiWidth, marking, yellow)
  for (const side of [-1, 1]) {
    site.stripe(0, side * width * .44, base + .31, runway * .98, marking, white)
    site.stripe(side * (taxiway - taxiWidth) * .5, -lane / 2, base + .27, marking, lane, yellow)
    for (const stripe of [-3, -2, -1, 1, 2, 3]) {
      site.stripe(side * threshold, stripe * width / 9, base + .31, joint * 2, marking * 2, white)
    }
  }
  for (const { x, y, color } of runwayLights) site.light(x, -y, base, color)
}

export function buildingModel(building: BuildingEntity, base: number) {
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
    const style = kind === 'airfield' ? hangarRoof(x) : 'gable'
    const tin = style === 'arch' ? 0x6e7e7b : style === 'monitor' ? 0x735243 :
      id === warehouse && Math.abs(building.pos.x) % 3 > 1 ? 0x536877 : roof
    site.box(x, y, base, width * .95, depth * .93, h, style === 'arch' ? 0x959b88 : 0xb6b2a1)
    if (style === 'arch') {
      const vault = new THREE.CylinderGeometry(width * .51, width * .51, depth, 12, 1, false, -Math.PI / 2, Math.PI)
      site.add(vault.scale(1, 1, .33), tin, x, y, base + h)
    } else {
      const gable = new THREE.CylinderGeometry(1, 1, depth * .93, 3).scale(width * .55, 1, width * .1)
      site.add(gable, 0x92968b, x, y, base + h + width * .05)
      for (const sign of [-1, 1]) {
        const panel = new THREE.BoxGeometry(width * .55, depth, 4).rotateY(sign * .32)
        site.add(panel, tin, x + sign * width * .25, y, base + h + width * .08)
      }
      if (style === 'monitor') {
        site.box(x, y, base + h + width * .13, 25, depth * .87, 11, 0x2e4445)
        site.box(x, y, base + h + width * .13 + 10, 29, depth * .92, 3.5, 0xabb0a2)
      }
    }
    site.box(x, y - depth * .47, base, width * .72, 3, h * .82, roof)
    for (const j of [-1, 0, 1]) {
      site.box(x + j * width * .234, y - depth * .49, base + h * .53, width * .2, 3, h * .17, dark)
      site.box(x + j * width * .234, y - depth * .49, base, 2, 3, h * .51, 0x89928e)
    }
    site.box(x, y - depth * .48, base + h * .82, width * .8, 9, 3, 0x7d4c34)
  }
  function collapsed(x: number, y: number, z: number, w: number, d: number) {
    const shape = rubble('collapse').scale(w / 144, d / 136, Math.min(1, w / 115))
    if (x < 0) shape.rotateZ(Math.PI)
    site.add(shape, 0, x, y, z)
  }
  if (id === fuelTank) {
    site.drum(0, tankRadius, base + (destroyed ? 7 : 68), destroyed ? 0x473e38 : 0xd2cdbb)
    if (!destroyed) {
      site.drum(base + 48, tankRadius + 1, 7, 0x943f2e)
      site.drum(base + 68, tankRadius - 4, 3, concrete)
      site.drum(base + 71, 8, 3, roof)
    } else site.add(rubble('buckled').rotateZ(building.pos.x * .011), 0, 0, 0, base + 7)
  } else if (kind === 'airfield') {
    for (const [i, rect] of pavementRects.entries()) {
      site.box(rect.x, -rect.y, 0, rect.halfX * 2, rect.halfY * 2, base - i * .06, i || destroyed ? pavement : roof)
    }
    if (destroyed) {
      for (const part of airfieldSites) {
        const model = facilities[part.kind]
        collapsed(part.x, -part.y, base, model.length, model.depth)
      }
    } else {
      runway(site, base)
      for (const part of airfieldSites) {
        if (part.kind === 'hangar') {
          shed(part.x, -part.y)
          const gap = part.y - airfield.lane - depth / 2
          site.stripe(part.x, -airfield.lane - gap / 2, base + .24, airfield.marking, gap, 0xf2c363)
        } else {
          site.box(0, -part.y, base, 25, 25, 61, concrete)
          site.box(0, -part.y, base + 61, 41, 39, 16, dark)
          site.box(0, -part.y, base + 77, 45, 43, 4, 0xcac7b6)
        }
      }
    }
  } else {
    site.box(0, 0, 0, width, depth, base + (destroyed ? 6 : 0), pavement)
    if (destroyed) {
      collapsed(0, 0, base + 6, width, depth)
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
