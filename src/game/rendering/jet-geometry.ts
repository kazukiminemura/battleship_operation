import * as THREE from 'three'

type Point = [number, number, number]
type Plan = [number, number][]
export type Jet = 'naval-jet' | 'strike-jet' | 'flying-wing'

// Local axes match the propeller models. The nose points down -Z.
export function jetGeometry(kind: Jet) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const skin = kind === 'naval-jet' ? 0x9aaebf : kind === 'strike-jet' ? 0x879688 : 0x58647a
  const dark = 0x263341, edge = 0xbac6ca, glass = 0x153c53, metal = 0x5c6874
  function add(g: THREE.BufferGeometry, paint: number) {
    const offset = positions.length / 3
    const color = new THREE.Color(paint)
    const vertices = g.getAttribute('position')
    for (let i = 0; i < vertices.count; i++) {
      positions.push(vertices.getX(i), vertices.getY(i), vertices.getZ(i))
      colors.push(color.r, color.g, color.b)
    }
    const index = g.index
    for (let i = 0; i < (index?.count ?? vertices.count); i++) indices.push(offset + (index ? index.getX(i) : i))
  }
  function shell(paint: number, [x,y,z]: Point, [w,h,l]: Point) {
    add(new THREE.SphereGeometry(1, 20, 14).scale(w,h,l).translate(x,y,z), paint)
  }
  function panel(paint: number, plan: Plan, y = 0, depth = .12, cant = 0) {
    const shape = new THREE.Shape(plan.map(([x,z]) => new THREE.Vector2(x,-z)))
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: .025, bevelThickness: .025, bevelSegments: 1 })
    g.rotateX(-Math.PI / 2).translate(0,y,0)
    if (cant) g.rotateZ(cant)
    add(g, paint)
  }
  function duct(x: number, y: number, z: number, radius: number, length: number) {
    function tube(paint: number, r: number, l: number, at: number) {
      add(new THREE.CylinderGeometry(r, r * .92, l, 20).rotateX(Math.PI / 2).translate(x,y,at), paint)
    }
    tube(skin, radius, length, z)
    tube(edge, radius + .02, .13, z - length / 2)
    tube(dark, radius * .85, .15, z - length / 2)
    tube(metal, radius * .93, .42, z + length / 2)
    tube(0x111b26, radius * .74, .44, z + length / 2)
  }
  if (kind === 'flying-wing') {
    // A continuous leading edge and stepped trailing edge without a vertical tail.
    shell(skin, [0,.06,-.74], [1.88,.6,3.45])
    shell(glass, [0,.42,-2.72], [.51,.17,.69])
    for (const side of [-1,1]) {
      const wing: Plan = [[0,-4.35],[9.35,3.72],[6.1,2.24],[5,3.15],[3.04,1.44],[1.96,2.48],[0,1.02]]
      panel(skin, wing.map(([x,z]) => [side*x,z]), -.12, .26)
      panel(0x8894a8, [[0,-4.35],[side*9.35,3.72],[side*8.3,3.07],[0,-4.07]], .15,.025)
      shell(metal, [side*1.57,.19,-.48], [.63,.26,1.77])
      shell(dark, [side*1.57,.32,-1.72], [.43,.13,.44])
      panel(dark, [[1.12*side,.78],[2.02*side,.78],[1.9*side,1.93],[1.12*side,1.32]],.2,.03)
    }
  } else {
    const naval = kind === 'naval-jet'
    shell(skin,[0,0,0],naval ? [.87,.76,7.2] : [.89,.89,6.48])
    shell(dark,[0,.48,-3.15],[.61,.51,1.7])
    shell(glass,[0,.57,-3.15],[.56,.52,1.55])
    shell(0x8bb8c2,[-.24,.95,-3.48],[.096,.08,.65])
    for (const side of [-1,1]) {
      const both = (plan: Plan) => plan.map(([x,z]): [number,number] => [side*x,z])
      if (naval) {
        panel(skin,both([[.36,-4.26],[1.65,-1.24],[6.3,1.42],[6.3,2.65],[1.05,2.14],[.48,3.4]]))
        panel(edge,both([[1.62,-1.25],[6.28,1.4],[6.28,1.58],[1.6,-.98]]),.13,.025)
        panel(metal,both([[.67,3.02],[3.95,5.14],[3.85,6.26],[.58,5.65]]))
        duct(side*.84,-.16,1.95,.59,7.67)
        panel(skin,both([[.62,1.56],[1.28,3.9],[1.27,5.7],[.62,4.8]]),0,1.02)
        panel(metal,both([[.44,1.96],[2.96,3.76],[2.88,5.04],[.46,5.21]]),-1.12,.11,side*1.28)
        panel(0xe28c35,both([[2.64,3.56],[2.96,3.76],[2.88,5.04],[2.59,5.06]]),-1.14,.15,side*1.28)
        shell(dark,[side*6.29,.06,1.96],[.086,.086,1.14])
      } else {
        panel(skin,both([[.4,-1.6],[7.97,-1.19],[8.15,-.79],[8.05,1.13],[.51,1.78]]))
        panel(metal,both([[.7,1.13],[7.95,.59],[7.96,1.09],[.7,1.71]]),.13,.02)
        panel(0xddd093,both([[6.85,-1.23],[7.17,-1.22],[7.17,1.18],[6.85,1.21]]),.17,.02)
        panel(skin,both([[.39,4.12],[3.18,4.47],[3.1,5.84],[.2,6.11]]))
        panel(skin,both([[-.44,4.45],[1.84,4.8],[1.69,6.06],[-.44,5.89]]),-3,.15,side*Math.PI/2)
        panel(metal,both([[.3,1.12],[1.72,1.76],[1.69,3.44],[.47,3.69]]),.1,.42)
        duct(side*1.47,.84,2.48,.82,3.23)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
