import * as THREE from 'three'

// Evaluate the deck station in the original ship frame before moving either
// piece. Clipping the interpolated coordinate splits even a long deck triangle
// without copying or rebuilding hull buffers at the moment of impact.
const steel = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexColors: true,
  uniforms: {
    cut: { value: new THREE.Vector4() },
    paint: { value: new THREE.Color() },
    daylight: { value: 1 },
  },
  vertexShader: `
    uniform vec4 cut;
    uniform vec3 paint;
    varying vec3 tint, surface;
    varying float distanceFromCut;
    void main() {
      vec4 local = vec4(position, 1.);
      vec3 n = normal;
      #ifdef USE_INSTANCING
        local = instanceMatrix * local;
        n = mat3(instanceMatrix) * n;
      #endif
      distanceFromCut = dot(local, cut);
      surface = normalize(normalMatrix * n);
      tint = paint * color.rgb;
      gl_Position = projectionMatrix * modelViewMatrix * local;
    }`,
  fragmentShader: `
    uniform float daylight;
    varying vec3 tint, surface;
    varying float distanceFromCut;
    void main() {
      if (distanceFromCut < 0.) discard;
      vec3 n = normalize(surface);
      float lit = max(0., dot(n, vec3(-.46,.76,.46)));
      float sheen = pow(1. - min(abs(n.z), 1.), 4.);
      float heat = 1. - smoothstep(0., .34, distanceFromCut);
      vec3 exterior = tint * (.28 + lit * .91) + sheen * vec3(.04,.054,.08);
      vec3 scorched = mix(exterior, vec3(.025,.013,.011), heat);
      gl_FragColor = vec4(scorched * daylight + vec3(.46,.054,.009) * pow(heat, 12.), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})

const timber = new THREE.Color(0x9b724c)
const cap = new THREE.MeshStandardMaterial({ color: 0x412820, side: THREE.DoubleSide, roughness: .91 })

// The bulkhead has a buckled lip of irregular strips, not an open hull.
function bulkhead() {
  const points = [0, 0, 0], faces: number[] = []
  for (let i = 0; i <= 36; i++) {
    const angle = i * Math.PI / 18, c = Math.cos(angle), s = Math.sin(angle)
    const y = .027 + Math.sign(c) * Math.sqrt(Math.abs(c)) * .17
    const z = .435 * Math.sign(s) * Math.sqrt(Math.abs(s))
    const at = points.length / 3
    points.push(0, y, z, -(.05 + .098 * Math.sin(i * 8.3) ** 2), y * 1.21, z * .91)
    if (i) faces.push(0, at - 2, at, at - 2, at + 1, at)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  return geo
}

const end = bulkhead()

export function wreckSamples() {
  return [
    new THREE.Mesh(end, steel), new THREE.InstancedMesh(end, steel, 1),
    new THREE.Mesh(end, cap),
  ]
}

function addSection(group: THREE.Group, source: THREE.Mesh, transform: THREE.Matrix4,
  sign: number, beam: number, night: boolean, paint: THREE.Color) {
  const { geometry } = source
  const e = transform.elements
  const cut = new THREE.Vector4(e[0], e[4], e[8], e[12]).multiplyScalar(sign / beam)
  // One copy for intact parts, two clipped copies for spanning parts. Existing
  // bounds are optional; never scan an entire unindexed mesh to compute them.
  const bounds = source instanceof THREE.InstancedMesh ? source.boundingSphere : geometry.boundingSphere
  if (bounds) {
    const p = bounds.center
    const r = bounds.radius * Math.hypot(cut.x, cut.y, cut.z)
    if (cut.x * p.x + cut.y * p.y + cut.z * p.z + cut.w < -r) return
  }
  let mesh: THREE.Mesh
  if (source instanceof THREE.InstancedMesh) {
    const copies = new THREE.InstancedMesh(geometry, steel, source.count)
    copies.instanceMatrix.array.set(source.instanceMatrix.array.subarray(0, 16 * source.count))
    mesh = copies
  } else mesh = new THREE.Mesh(geometry, steel)
  mesh.matrix.copy(transform)
  mesh.matrixAutoUpdate = false
  mesh.frustumCulled = false
  mesh.onBeforeRender = () => {
    steel.uniforms.cut!.value.copy(cut)
    steel.uniforms.paint!.value.copy(paint)
    steel.uniforms.daylight!.value = night ? .19 : 1
    steel.uniformsNeedUpdate = true
  }
  group.add(mesh)
}

export function splitShell(model: THREE.Object3D, cut: number, beam: number, night: boolean) {
  model.updateWorldMatrix(true, true)
  const inverse = new THREE.Matrix4().makeTranslation(-cut, 0, 0).multiply(model.matrixWorld.clone().invert())
  const transform = new THREE.Matrix4()
  const bow = new THREE.Group(), stern = new THREE.Group()
  model.traverseVisible(mesh => {
    if (!(mesh instanceof THREE.Mesh) || mesh.material.transparent || !mesh.material.color) return
    transform.multiplyMatrices(inverse, mesh.matrixWorld)
    const paint = mesh.name === 'blender-surface-hull-timber' ? timber : mesh.material.color
    addSection(bow, mesh, transform, 1, beam, night, paint)
    addSection(stern, mesh, transform, -1, beam, night, paint)
  })
  const wall = new THREE.Mesh(end, cap)
  wall.scale.setScalar(beam)
  bow.add(wall)
  const rearWall = wall.clone()
  rearWall.scale.x *= -1
  stern.add(rearWall)
  return { bow, stern }
}
