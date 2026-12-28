import * as THREE from 'three'
import { TICKS_PER_SECOND } from '../simulation/ticker'

const { lerp, smoothstep, clamp } = THREE.MathUtils

function hash(x: number, y: number) {
  const h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  return (Math.imul(h ^ (h >>> 13), 1274126177) >>> 0) / 4294967296
}

function noise(x: number, y: number, repeat = 0) {
  const i = Math.floor(x), j = Math.floor(y)
  const u = smoothstep(x - i, 0, 1), v = smoothstep(y - j, 0, 1)
  const row = (b: number) => lerp(hash(i, b), hash(repeat ? (i + 1) % repeat : i + 1, b), u)
  return lerp(row(j), row(repeat ? (j + 1) % repeat : j + 1), v)
}

// Tile the same mineral field for diffuse pigment and tangent-space relief.
// There is no baked light direction, so night and storm lighting still work.
export function groundMaterial() {
  const n = 256, heights = new Float32Array(n * n)
  for (let i = 0; i < heights.length; i++) {
    const x = (i % n) / n, y = Math.floor(i / n) / n
    heights[i] = .35 * noise(x * 7, y * 7, 7) + .27 * noise(x * 22, y * 22, 22)
      + .23 * noise(x * 55, y * 55, 55) + .15 * hash(i, 91)
  }
  const albedo = new Uint8Array(4 * n * n), normals = new Uint8Array(albedo.length)
  const sample = (x: number, y: number) => heights[(x & 255) + n * (y & 255)]!
  for (let i = 0; i < heights.length; i++) {
    const x = i % n, y = Math.floor(i / n)
    const value = clamp(207 + 370 * (heights[i]! - .5), 30, 255)
    albedo.set([value, value, value, 255], i * 4)
    const dx = sample(x - 1, y) - sample(x + 1, y)
    const dy = sample(x, y - 1) - sample(x, y + 1)
    const k = 127 / Math.sqrt(dx * dx + dy * dy + .16)
    normals.set([128 + dx * k, 128 + dy * k, 128 + .4 * k, 255], i * 4)
  }
  function texture(pixels: Uint8Array) {
    const map = new THREE.DataTexture(pixels, n, n)
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.magFilter = THREE.LinearFilter
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.anisotropy = 4
    map.generateMipmaps = map.needsUpdate = true
    return map
  }
  return new THREE.MeshStandardMaterial({
    vertexColors: true, map: texture(albedo), normalMap: texture(normals), roughness: .92,
  })
}

// Split shared edges using the same length criterion on both sides. This
// preserves concave bays, with extra detail on small islands seen up close.
function tessellate(outline: THREE.Vector2[]) {
  const points = outline.slice()
  const triangles = THREE.ShapeUtils.triangulateShape(points, [])
  const size = new THREE.Box2().setFromPoints(points).getSize(new THREE.Vector2())
  const resolution = clamp(Math.max(size.x, size.y) / 42, 82, 870)
  const indices: number[] = [], midpoints = new Map<number, number>()
  function split(a: number, b: number, c: number) {
    const ab = points[a]!.distanceToSquared(points[b]!)
    const bc = points[b]!.distanceToSquared(points[c]!)
    const ca = points[c]!.distanceToSquared(points[a]!)
    if (Math.max(ab, bc, ca) <= resolution ** 2) {
      indices.push(a, b, c)
      return
    }
    if (bc > ab && bc >= ca) [a, b, c] = [b, c, a]
    else if (ca > ab) [a, b, c] = [c, a, b]
    const key = Math.min(a, b) * 0x1000000 + Math.max(a, b)
    let m = midpoints.get(key)
    if (m === undefined) {
      m = points.push(points[a]!.clone().lerp(points[b]!, .5)) - 1
      midpoints.set(key, m)
    }
    split(a, m, c)
    split(m, b, c)
  }
  for (const t of triangles) split(t[0]!, t[1]!, t[2]!)
  return { points, indices }
}

export function headland(outline: THREE.Vector2[]) {
  const { points, indices } = tessellate(outline)
  const edges = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]!
    return { a, b, dx: b.x - a.x, dy: b.y - a.y, d2: Math.max(.001, a.distanceToSquared(b)) }
  })
  const positions: number[] = [], colors: number[] = [], uv: number[] = []
  const sand = new THREE.Color(0xd8bf91), stone = new THREE.Color(0x827b70)
  const pine = new THREE.Color(0x1c3f35), scrub = new THREE.Color(0x94a15d)
  const upland = new THREE.Color(0x666862), tint = new THREE.Color()
  for (const { x, y } of points) {
    let distance = 3300
    for (const { a, b, dx, dy, d2 } of edges) {
      if (x < Math.min(a.x, b.x) - distance || x > Math.max(a.x, b.x) + distance ||
        y < Math.min(a.y, b.y) - distance || y > Math.max(a.y, b.y) + distance) continue
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / d2, 0, 1)
      distance = Math.min(distance, Math.hypot(x - a.x - t * dx, y - a.y - t * dy))
    }
    // Warp the ridgeline and break up mountain flanks without shifting the coast.
    const warp = noise(x / 1270, y / 1270) * 1850
    const ridge = 1 - Math.abs(2 * noise((x + warp) / 2550, (y - warp) / 2900) - 1)
    const folds = noise(x / 620, y / 510), rock = noise(x / 195, y / 243)
    const bluff = smoothstep(folds, .4, .78)
    const slope = .086 + .082 * bluff + smoothstep(distance, 180, 1250) *
      (.235 * ridge ** 3 + .115 * folds + .063 * rock)
    const height = distance < .001 ? 0 : distance * slope
    const beach = 65 - 47 * bluff
    tint.copy(pine).lerp(scrub, .09 + .52 * rock + .27 * folds)
    tint.lerp(upland, smoothstep(height + rock * 300, 510, 970))
    tint.lerp(stone, 1 - smoothstep(distance, beach, beach * 2 + 50))
    tint.lerp(sand, (1 - .75 * bluff) * (1 - smoothstep(distance, 0, beach * 1.32)))
    positions.push(x, y, height)
    uv.push(x / 535, y / 535)
    colors.push(tint.r, tint.g, tint.b)
  }
  const surface = new THREE.BufferGeometry()
  surface.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  surface.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  surface.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  surface.setIndex(indices)
  surface.computeVertexNormals()
  const normal = surface.getAttribute('normal'), color = surface.getAttribute('color')
  for (let i = 0; i < normal.count; i++) {
    const exposure = 1 - smoothstep(normal.getZ(i), .58, .86)
    if (exposure) {
      tint.fromBufferAttribute(color, i).lerp(stone, exposure)
      color.setXYZ(i, tint.r, tint.g, tint.b)
    }
  }
  return surface
}

// A continuous offshore strip follows the original shoreline, including the
// inner walls of bays. Breakers move landward, leaving intermittent foam.
function breakers(outline: THREE.Vector2[], time: { value: number }) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = []
  const sign = THREE.ShapeUtils.isClockWise(outline) ? -1 : 1
  const tangent = new THREE.Vector2(), next = new THREE.Vector2()
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i]!
    tangent.subVectors(p, outline[(i + outline.length - 1) % outline.length]!).normalize()
    next.subVectors(outline[(i + 1) % outline.length]!, p).normalize()
    tangent.add(next).normalize().multiplyScalar(sign * (130 + 61 * hash(i, 70)))
    positions.push(p.x, p.y, 2.1, p.x + tangent.y, p.y - tangent.x, 1.1)
    uv.push(0, 0, 0, 1)
    const j = 2 * i, k = 2 * ((i + 1) % outline.length)
    if (sign < 0) indices.push(j, k, j + 1, k, k + 1, j + 1)
    else indices.push(j, j + 1, k, k, j + 1, k + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  const normals = new THREE.BufferAttribute(new Float32Array(positions.length), 3)
  for (let i = 0; i < normals.count; i++) normals.setZ(i, 1)
  geometry.setAttribute('normal', normals)
  const material = new THREE.MeshLambertMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = shader => {
    shader.uniforms.surfTime = time
    shader.vertexShader = 'varying vec3 shore;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      shore = vec3(position.xy, uv.y);
    `)
    shader.fragmentShader = 'varying vec3 shore;uniform float surfTime;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        vec2 p = shore.xy;
        float swell = sin(p.x * .041 + surfTime) * cos(p.y * .057 - surfTime * .7);
        float v = shore.z + .036 * swell;
        float age = fract(v * 1.7 + surfTime * .32 + .045 * sin(p.y * .09 + p.x * .046));
        float turbulence = sin(p.x * .39 + 2.1 * swell) * sin(p.y * .26 - 4. * age);
        float crest = 1. - smoothstep(.015, .21, abs(age - .61 + .045 * turbulence));
        float wash = (1. - smoothstep(.03, .37, v)) * .88;
        float foam = clamp((crest + wash) * (.72 + .35 * turbulence + .27 * swell), 0., 1.);
        diffuseColor.rgb = mix(vec3(.026,.39,.36), vec3(1.55,1.68,1.8), foam);
        diffuseColor.a *= (.42 + .58 * foam) * (1. - smoothstep(.42,1.,v));
      `)
  }
  const strip = new THREE.Mesh(geometry, material)
  strip.name = 'shore-breakers'
  strip.raycast = () => {}
  return strip
}

function scenery(shape: THREE.BufferGeometry, count: number, name: string) {
  const mesh = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({
    roughness: .95, vertexColors: shape.hasAttribute('color'),
  }), count)
  mesh.name = name
  mesh.count = 0
  mesh.receiveShadow = mesh.castShadow = true
  mesh.raycast = () => {}
  return mesh
}

// Three overlapping whorls give an irregular, broken silhouette in profile.
function conifer() {
  const vertices: number[] = [], colors: number[] = [], indices: number[] = []
  for (let tier = 0; tier < 3; tier++) {
    const top = vertices.length / 3
    vertices.push(0, 0, .15 + tier * .19)
    colors.push(1.26, 1.36, 1.1)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + tier * 1.35
      const r = (1.05 - .205 * tier) * (.81 + hash(i + 2, tier) * .28)
      vertices.push(Math.cos(a) * r, Math.sin(a) * r, -.5 + tier * .234 + hash(i, tier + 7) * .125)
      const value = .47 + hash(i, tier + 40) * .47
      colors.push(value, value, value)
      indices.push(top, top + i + 1, top + (i + 1) % 8 + 1)
    }
  }
  const canopy = new THREE.BufferGeometry()
  canopy.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  canopy.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  canopy.setIndex(indices)
  canopy.computeVertexNormals()
  return canopy
}

export class Shoreline extends THREE.Group {
  private readonly time = { value: 0 }
  private readonly surf: ReturnType<typeof breakers>
  private readonly trees = scenery(conifer(), 4100, 'pine-groves')
  private readonly rocks = scenery(new THREE.DodecahedronGeometry(), 720, 'reef-stone')
  private readonly last = new THREE.Vector3(Infinity, Infinity, 0)
  private pads: readonly THREE.Box3[] = []

  constructor(outline: THREE.Vector2[], private readonly surface: THREE.BufferGeometry) {
    super()
    surface.computeBoundingBox()
    this.surf = breakers(outline, this.time)
    this.add(this.surf, this.trees, this.rocks)
  }

  setPads(pads: readonly THREE.Box3[]) {
    this.pads = pads
    this.last.x = Infinity
  }

  update(camera: THREE.Vector3, tick: number) {
    this.time.value = tick / TICKS_PER_SECOND
    const distance = this.surface.boundingBox!.distanceToPoint(camera)
    this.visible = distance < 9800
    this.trees.visible = this.rocks.visible = distance < 7100
    if (!this.trees.visible || this.last.distanceToSquared(camera) < 550 ** 2) return
    this.last.copy(camera)
    this.scatter(camera)
  }

  // Place details on the actual triangles after site grading. Use stable
  // samples so revisiting the same cove restores exactly the same trees.
  private scatter(camera: THREE.Vector3) {
    const pos = this.surface.getAttribute('position'), index = this.surface.index!
    const { trees, rocks } = this
    trees.count = rocks.count = 0
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
    const p = new THREE.Vector3(), pose = new THREE.Object3D(), tint = new THREE.Color()
    const needle = new THREE.Color(0x64814c), stone = new THREE.Color(0x958a71)
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i))
      b.fromBufferAttribute(pos, index.getX(i + 1))
      c.fromBufferAttribute(pos, index.getX(i + 2))
      if (Math.min(a.z, b.z, c.z) > 640 || Math.max(a.z, b.z, c.z) < 1) continue
      if (Math.min(a.distanceToSquared(camera), b.distanceToSquared(camera), c.distanceToSquared(camera)) > 9000 ** 2) continue
      const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) * .5
      const count = Math.min(850, Math.floor(area / 1800 + hash(i, 25)))
      for (let j = 0; j < count; j++) {
        const u = Math.sqrt(hash(i + 37, j + 1)), v = hash(i + 53, j + 7)
        p.copy(a).multiplyScalar(1 - u).addScaledVector(b, u * (1 - v)).addScaledVector(c, u * v)
        const r2 = p.distanceToSquared(camera)
        if (r2 > 6800 ** 2 || p.z > 670 || p.z < 1) continue
        if (hash(i + 11, j) * Math.max(1, r2 / 2400 ** 2) > 1) continue
        const size = hash(i + 19, j), hue = hash(i + 41, j)
        const forest = p.z > 19 && noise(p.x / 245, p.y / 310) > .39
        const batch = forest ? trees : rocks
        if (batch.count >= batch.instanceMatrix.count) continue
        if (!forest && (p.z > 32 || noise(p.x / 330, p.y / 275) < .47)) continue
        if (this.pads.some(({ min, max }) => p.x > min.x - 55 && p.x < max.x + 55 &&
          p.y > min.y - 55 && p.y < max.y + 55)) continue
        const lod = 1 - smoothstep(r2, 3900 ** 2, 6800 ** 2)
        pose.position.copy(p)
        if (forest) {
          const h = (46 + size * 65) * lod
          pose.rotation.set(.07 * hue, .15 * (size - .5), hue * 6)
          pose.scale.set(h * .31, h * .32, h)
          pose.position.z += h * .33
          tint.setHex(0x233f2b).lerp(needle, hue)
        } else {
          const s = (12 + size * 31) * lod
          pose.rotation.set(.31 * hue, .8 * size, hue * 6)
          pose.scale.set(s, s * .76, s * .65)
          tint.setHex(0x41423e).lerp(stone, hue)
        }
        pose.updateMatrix()
        batch.setMatrixAt(batch.count, pose.matrix)
        batch.setColorAt(batch.count++, tint)
      }
    }
    for (const batch of [trees, rocks]) {
      batch.instanceMatrix.needsUpdate = true
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true
      batch.computeBoundingSphere()
    }
  }

  dispose() {
    for (const mesh of [this.surf, this.trees, this.rocks]) {
      mesh.material.dispose()
      mesh.geometry.dispose()
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
    }
  }
}

export function shoreline(outline: THREE.Vector2[], geometry: THREE.BufferGeometry) {
  return new Shoreline(outline, geometry)
}
