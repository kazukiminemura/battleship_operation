import * as THREE from 'three'
import woodlandUrl from '../../assets/coast/woodland.png'
import basalt from '../../assets/coast/basalt.json'
import { hash, noise, smooth } from './coastal-relief'

// Keep surf and rock detail fixed to the chart, even as the vessel turns.
export const grainNoise = `
  float coastHash(vec2 point) {
    vec3 p = fract(point.xyx * vec3(.1031, .1030, .0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float coastNoise(vec2 point) {
    vec2 a = floor(point), f = fract(point);
    f = f * f * (3. - 2. * f);
    return mix(mix(coastHash(a), coastHash(a + vec2(1., 0.)), f.x),
               mix(coastHash(a + vec2(0., 1.)), coastHash(a + 1.), f.x), f.y);
  }
`

const treeLimit = 4650, rockLimit = 180
const cellSize = 1050
const treeRange = 6800, rockRange = 3300

// The same orthographic atlas supplies the silhouette in colour and depth
// passes. The lower and upper rows contain conifers and broadleaf crowns.
function woodland() {
  const map = typeof document === 'undefined' ? new THREE.Texture() : new THREE.TextureLoader().load(woodlandUrl)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 2
  const tree = new THREE.MeshLambertMaterial({
    map, side: THREE.DoubleSide, alphaTest: .23, alphaToCoverage: true, vertexColors: true,
  })
  const depth = new THREE.MeshDepthMaterial({
    map, side: THREE.DoubleSide, alphaTest: .23, depthPacking: THREE.RGBADepthPacking,
  })
  tree.onBeforeCompile = depth.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec3 root = instanceMatrix[3].xyz;
      float treeIndex = fract(abs(root.x * .353 + root.y * .172));
      float slope = sin(root.x * .0061 + root.y * .0012) + cos(root.y * .0038);
      float deciduous = step(0., .62 + slope + fract(abs(root.x * .532)) * 1.6 - root.z * .0068);
      vMapUv = (uv + vec2(floor(treeIndex * 4.), deciduous)) * vec2(.25, .5);
    `)
    // The upper half of the crown faces the sky on both sides of the fins.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      'vec3 normal = normalize(vNormal);')
  }
  const crown = new THREE.BufferGeometry()
  const positions: number[] = [], uv: number[] = [], colors: number[] = [], normals: number[] = [], indices: number[] = []
  for (let i = 0; i < 2; i++) {
    const x = 1 - i, y = i
    for (const top of [0, 1]) for (const side of [-1, 1]) {
      const h = .51 * side
      positions.push(h * x, h * y, top - .08)
      normals.push(h * x, h * y, .42 + top * .67)
      const tint = .52 + top * .76
      colors.push(tint, tint, tint)
      uv.push(side < 0 ? 0 : 1, top)
    }
    const a = i * 4
    indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
  }
  crown.setIndex(indices)
  crown.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  crown.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  crown.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  crown.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))

  const rocks = new THREE.BufferGeometry()
  rocks.setAttribute('position', new THREE.Float32BufferAttribute(basalt.vertices, 3))
  rocks.setIndex(basalt.indices)
  rocks.computeVertexNormals()
  const stone = new THREE.MeshStandardMaterial({ roughness: .91 })
  stone.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 bed;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n bed = (instanceMatrix * vec4(position,1.)).xyz;')
    shader.fragmentShader = grainNoise + 'varying vec3 bed;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 uv = bed.xy + bed.z * vec2(.37, 1.25);
      float grain = coastNoise(uv * .59);
      float fault = coastNoise(vec2((bed.x - bed.y) * .077, bed.z * .23 + grain * .75));
      float salt = smoothstep(.63, .91, fault + grain * .18);
      float wash = smoothstep(.2, 6., bed.z + grain * 2.);
      diffuseColor.rgb *= (.45 + wash * .55) * (.52 + grain * .47 + .39 * fault);
      diffuseColor.rgb += vec3(.08,.073,.052) * salt * wash;
    `)
  }
  return { tree, crown, map, depth, rocks, stone }
}

let tiles = 0
let kit: ReturnType<typeof woodland> | undefined

function batch(shape: THREE.BufferGeometry, finish: THREE.Material, capacity: number, name: string) {
  const mesh = new THREE.InstancedMesh(shape, finish, capacity)
  mesh.name = name
  mesh.count = 0
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.receiveShadow = mesh.castShadow = true
  mesh.raycast = () => {}
  return mesh
}

function submit(mesh: THREE.InstancedMesh, camera: THREE.Vector3) {
  if (!mesh.count) return
  for (const buffer of [mesh.instanceMatrix, mesh.instanceColor!]) {
    buffer.clearUpdateRanges()
    buffer.addUpdateRange(0, mesh.count * buffer.itemSize)
    buffer.needsUpdate = true
  }
  // Only nearby cells were copied. Avoid walking thousands of instance
  // matrices again in computeBoundingSphere().
  mesh.boundingSphere ??= new THREE.Sphere()
  mesh.boundingSphere.center.copy(camera)
  mesh.boundingSphere.radius = 7450
}

type Cell = {
  x: number; y: number; triangles: number[]
  samples?: number[]; density: number; distance: number
}

// All trees and rocks on an island share two draw calls. Keep triangle bins
// for reuse when moving along a coast. Discard distant foliage samples.
export class CoastalScenery extends THREE.Group {
  readonly trees: THREE.InstancedMesh
  readonly rocks: THREE.InstancedMesh
  private readonly cells: Cell[] = []
  private readonly last = new THREE.Vector3(Infinity, Infinity, 0)
  private readonly direction = new THREE.Vector3()
  private edge = 0
  private pads: readonly THREE.Box3[] = []

  constructor(private readonly surface: THREE.BufferGeometry) {
    super()
    tiles++
    const assets = kit ??= woodland()
    this.trees = batch(assets.crown, assets.tree, treeLimit, 'pine-groves')
    this.trees.customDepthMaterial = assets.depth
    this.rocks = batch(assets.rocks, assets.stone, rockLimit, 'reef-stone')
    this.add(this.trees, this.rocks)
    const pos = surface.getAttribute('position'), index = surface.index!
    const bins = new Map<number, Cell>()
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
      const x = Math.floor((pos.getX(a) + pos.getX(b) + pos.getX(c)) / (3 * cellSize))
      const y = Math.floor((pos.getY(a) + pos.getY(b) + pos.getY(c)) / (3 * cellSize))
      const key = x + y * 4096
      let cell = bins.get(key)
      if (!cell) {
        cell = { x: (x + .5) * cellSize, y: (y + .5) * cellSize, triangles: [], density: 0, distance: 0 }
        bins.set(key, cell)
        this.cells.push(cell)
      }
      cell.triangles.push(i)
    }
  }

  setPads(pads: readonly THREE.Box3[]) {
    this.pads = pads
    this.releaseSamples()
  }

  releaseSamples() {
    for (const cell of this.cells) cell.samples = undefined
    this.last.x = Infinity
  }

  private sample(cell: Cell, density: number) {
    const pos = this.surface.getAttribute('position'), index = this.surface.index!
    const coast = this.surface.getAttribute('coast')
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
    const points: number[] = []
    cell.density = density
    for (const i of cell.triangles) {
      const ia = index.getX(i), ib = index.getX(i + 1), ic = index.getX(i + 2)
      a.fromBufferAttribute(pos, ia)
      b.fromBufferAttribute(pos, ib)
      c.fromBufferAttribute(pos, ic)
      if (Math.min(a.z, b.z, c.z) > 720 || Math.max(a.z, b.z, c.z) < 1) continue
      const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) * .5
      const count = Math.min(600, Math.floor(area / 685 + hash(i, 25)))
      for (let j = 0; j < count; j++) {
        const lodSeed = hash(i + 11, j)
        if (lodSeed > density) continue
        const u = Math.sqrt(hash(i + 37, j + 1)), v = hash(i + 53, j + 7)
        const p = 1 - u, q = u * (1 - v), r = u * v
        const z = a.z * p + b.z * q + c.z * r
        if (z > 740 || z < .5) continue
        const x = a.x * p + b.x * q + c.x * r
        const y = a.y * p + b.y * q + c.y * r
        const distance = coast.getX(ia) * p + coast.getX(ib) * q + coast.getX(ic) * r
        const bluff = coast.getY(ia) * p + coast.getY(ib) * q + coast.getY(ic) * r
        const size = hash(i + 19, j), hue = hash(i + 41, j)
        const growth = noise(x / 265, y / 248) + .32 * (noise(x / 73, y / 86) - .5)
        const forest = distance > 73 && z > 8 && growth > .24 + .21 * size && (distance > 191 || bluff < .55)
        if (!forest && (distance > 146 || z > 76 || bluff + noise(x / 228, y / 191) < .62)) continue
        if (this.pads.some(({ min, max }) => x > min.x - 48 && x < max.x + 48 && y > min.y - 48 && y < max.y + 48)) continue
        const span = forest ? (21 + size * 42) * (.48 + .59 * growth) : -(7 + size * size * 29 + 18 * bluff)
        points.push(x, y, z, span, hue, lodSeed)
      }
    }
    return points
  }

  update(eye: THREE.Vector3, view?: THREE.PerspectiveCamera, look?: THREE.Vector3) {
    const { trees, rocks } = this
    // Pad the horizontal frustum by the entire cell and by the refresh
    // thresholds. The camera can turn and move before the next scatter.
    const edge = view ? Math.cos(Math.atan(view.aspect * Math.tan(view.fov * Math.PI / 360) / view.zoom) + .21) : -1
    if (this.last.distanceToSquared(eye) < 455 ** 2 && edge >= this.edge - .025 &&
        (!look || look.dot(this.direction) > .986)) return
    this.last.copy(eye)
    if (look) this.direction.copy(look)
    this.edge = edge
    const visible: Cell[] = []
    for (const cell of this.cells) {
      const x = cell.x - eye.x, y = cell.y - eye.y
      const d = cell.distance = x * x + y * y
      if (d > 9200 ** 2) cell.samples = undefined
      if (d > 7900 ** 2 || (look && x * look.x + y * look.y < edge * Math.sqrt(d) - 2100)) continue
      visible.push(cell)
    }
    // Reserve the finite instance budget for the nearest sections of coast.
    visible.sort((a, b) => a.distance - b.distance)
    trees.count = rocks.count = 0
    const pose = new THREE.Object3D(), color = new THREE.Color()
    for (const cell of visible) {
      if (trees.count >= treeLimit && (rocks.count >= rockLimit || cell.distance > (rockRange + 1210) ** 2)) break
      const density = cell.distance < 2900 ** 2 ? 1 : cell.distance < 4800 ** 2 ? .5 : .125
      if (!cell.samples || cell.density < density) cell.samples = this.sample(cell, density)
      const points = cell.samples
      for (let j = 0; j < points.length; j += 6) {
        const x = points[j]!, y = points[j + 1]!, z = points[j + 2]!
        const d2 = (x - eye.x) ** 2 + (y - eye.y) ** 2
        const span = points[j + 3]!, hue = points[j + 4]!, seed = points[j + 5]!
        const forest = span > 0
        const mesh = forest ? trees : rocks
        if (mesh.count >= mesh.instanceMatrix.count) continue
        const spread = forest ? 1080 : 810
        const range = forest ? treeRange : rockRange
        if (d2 > range ** 2 || d2 * seed > spread ** 2) continue
        if (look && (x - eye.x) * look.x + (y - eye.y) * look.y < edge * Math.sqrt(d2) - 700) continue
        const size = span * (1 - smooth(d2, range ** 2 * .53, range ** 2))
        pose.position.set(x, y, z)
        if (forest) {
          pose.rotation.set(.11 * (hue - .5), .13 * (seed - .5), hue * 6.28)
          pose.scale.set(size * (.81 + hue * .31), size, size)
          color.setRGB(.66 + .34 * hue, .7 + .29 * hue, .77 + .2 * seed)
        } else {
          pose.rotation.set(.51 * (hue - .5), .4 * (seed - .5), hue * 6.28)
          pose.scale.set(-size, -size * .81, -size * (.7 + seed * .65))
          color.setRGB(.083 + hue * .15, .08 + hue * .136, .072 + hue * .116)
        }
        pose.updateMatrix()
        mesh.setMatrixAt(mesh.count, pose.matrix)
        mesh.setColorAt(mesh.count++, color)
      }
    }
    submit(trees, eye)
    submit(rocks, eye)
  }

  dispose() {
    this.trees.dispose()
    this.rocks.dispose()
    if (--tiles === 0 && kit) {
      for (const asset of Object.values(kit)) asset.dispose()
      kit = undefined
    }
  }
}
