import * as THREE from 'three'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { CoastalScenery, grainNoise } from './coastal-scenery'
import { bluffAt, distanceToCoast, hash, noise, reliefHeight } from './coastal-relief'

const { clamp, smoothstep } = THREE.MathUtils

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
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, map: texture(albedo), normalMap: texture(normals), roughness: .94,
    normalScale: new THREE.Vector2(.58, .58),
  })
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 coast; varying vec4 soil;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n soil = vec4(coast, normal.z, position.z);')
    shader.fragmentShader = 'varying vec4 soil;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      // A second orientation breaks up repeating mineral seams on steep faces.
      vec2 uv = vMapUv;
      float mottling = texture2D(map, uv * .36).r - .8;
      float grit = texture2D(map, uv * 2.7).r - .8;
      float strata = texture2D(map, vec2(uv.x + .59 * uv.y, soil.w * .023 + mottling)).r;
      float bluff = soil.y;
      float edge = soil.x + 28. * mottling + 17. * grit;
      float wall = max(bluff * (1. - smoothstep(65., 310., edge)), 1. - smoothstep(.6, .91, soil.z));
      float sand = 1. - smoothstep(25., 94., edge + 53. * bluff);
      float wet = 1. - smoothstep(.55, 2.7, soil.w + grit);
      float exposed = smoothstep(.24, .65, wall + .42 * mottling + .31 * grit);
      vec3 rock = mix(vec3(.071,.066,.054), vec3(.32,.303,.249), smoothstep(.48, 1., strata));
      float grass = smoothstep(.02, .29, mottling + .38 * grit);
      vec3 meadow = mix(vColor.rgb, vec3(.164,.132,.068), grass);
      vec3 sediment = mix(meadow, vec3(.61,.483,.295), sand);
      diffuseColor.rgb = mix(sediment, rock, exposed) * (.9 + .92 * grit + .72 * mottling);
      diffuseColor.rgb *= 1. - .59 * wet;
    `).replace('#include <color_fragment>', '').replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, .33, wet);
    `)
  }
  return material
}

// Split shared edges using the same length criterion on both sides. This
// preserves concave bays, with extra detail on small islands seen up close.
function tessellate(outline: THREE.Vector2[]) {
  const points = outline.slice()
  const triangles = THREE.ShapeUtils.triangulateShape(points, [])
  const size = new THREE.Box2().setFromPoints(points).getSize(new THREE.Vector2())
  const resolution = clamp(Math.max(size.x, size.y) / 42, 82, 680)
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
  const depth = distanceToCoast(outline)
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], coast: number[] = []
  const pine = new THREE.Color(0x234339), scrub = new THREE.Color(0x90994f)
  const upland = new THREE.Color(0x686858), tint = new THREE.Color()
  for (const { x, y } of points) {
    const distance = depth(x, y), bluff = bluffAt(x, y)
    const height = reliefHeight(x, y, distance, bluff)
    const cover = noise(x / 265, y / 248)
    tint.copy(pine).lerp(scrub, .9 - .68 * cover)
    tint.lerp(upland, smoothstep(height + cover * 270, 520, 1000))
    positions.push(x, y, height)
    uv.push(x / 417, y / 417)
    coast.push(distance, bluff)
    colors.push(tint.r, tint.g, tint.b)
  }
  const surface = new THREE.BufferGeometry()
  surface.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  surface.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  surface.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  surface.setAttribute('coast', new THREE.Float32BufferAttribute(coast, 2))
  surface.setIndex(indices)
  surface.computeVertexNormals()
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
    tangent.add(next).normalize().multiplyScalar(sign * (172 + 116 * hash(i, 70)))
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
    shader.fragmentShader = grainNoise + 'varying vec3 shore;uniform float surfTime;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        vec2 p = shore.xy;
        float swell = sin(p.x * .041 + surfTime) * cos(p.y * .057 - surfTime * .7);
        float ground = coastNoise(p * .017);
        float wash = coastNoise(p * .119 + .29 * surfTime + .32 * swell);
        float bubbles = coastNoise(p * .42 + vec2(-.5, .19) * surfTime + wash);
        float v = shore.z + .021 * swell;
        float age = fract(v * 2.3 + surfTime * .28 + .25 * ground + .065 * wash);
        float crest = 1. - smoothstep(.014, .144, abs(age - .63 + .084 * bubbles));
        float edge = 1. - smoothstep(.028, .215, v + ground * .058);
        float foam = clamp((crest * (1. - v) + edge) * (wash + .41 * swell + bubbles), 0., 1.);
        vec3 shallow = mix(vec3(.012,.214,.219), vec3(.063,.55,.414), ground);
        diffuseColor.rgb = mix(shallow, vec3(1.55,1.68,1.8), foam);
        diffuseColor.a *= (.27 + .14 * ground + .63 * foam) * (1. - smoothstep(.36,1.,v));
      `)
  }
  const strip = new THREE.Mesh(geometry, material)
  strip.name = 'shore-breakers'
  strip.raycast = () => {}
  return strip
}

export class Shoreline extends THREE.Group {
  private readonly time = { value: 0 }
  private readonly surf: ReturnType<typeof breakers>
  private readonly forward = new THREE.Vector3()
  private scenery?: CoastalScenery
  private pads: readonly THREE.Box3[] = []

  constructor(outline: THREE.Vector2[], private readonly surface: THREE.BufferGeometry) {
    super()
    if (!surface.boundingBox) surface.computeBoundingBox()
    this.surf = breakers(outline, this.time)
    this.add(this.surf)
  }

  setPads(pads: readonly THREE.Box3[]) {
    this.pads = pads
    this.scenery?.setPads(pads)
  }

  update(camera: THREE.Vector3, tick: number, view?: THREE.PerspectiveCamera) {
    this.time.value = tick / TICKS_PER_SECOND
    const bounds = this.surface.boundingBox!
    const distance = bounds.distanceToPoint(camera)
    if (this.visible && distance >= 9800) this.scenery?.releaseSamples()
    this.visible = distance < 9800
    let near = distance < 7100
    const look = near && view ? view.getWorldDirection(this.forward) : undefined
    if (look) {
      // Reject even the frontmost corner of a wholly aft island before
      // creating its instance buffers. Keep nearby shadow casters.
      const x = look.x >= 0 ? bounds.max.x : bounds.min.x
      const y = look.y >= 0 ? bounds.max.y : bounds.min.y
      near = (x - camera.x) * look.x + (y - camera.y) * look.y > -675
    }
    if (near && !this.scenery) {
      this.scenery = new CoastalScenery(this.surface)
      this.scenery.setPads(this.pads)
      this.add(this.scenery)
    }
    if (!this.scenery) return
    this.scenery.trees.visible = this.scenery.rocks.visible = near
    if (near) this.scenery.update(camera, view, look)
  }

  dispose() {
    this.surf.material.dispose()
    this.surf.geometry.dispose()
    this.scenery?.dispose()
    this.scenery = undefined
  }
}

export function shoreline(outline: THREE.Vector2[], geometry: THREE.BufferGeometry) {
  return new Shoreline(outline, geometry)
}
