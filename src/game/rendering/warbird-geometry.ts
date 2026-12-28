import * as THREE from 'three'

// Original profiles, informed by the F4U's bent wings and the Mosquito's twin nacelles.
// https://www.si.edu/object/nasm_A19610124000
// https://www.rafmuseum.org.uk/documents/ALD-London/Materials_Mechanisms_Structures.pdf#page=14
type Point = [number, number, number]
type Panel = [span: number, height: number, leading: number, trailing: number, paint?: number]
type Section = [z: number, width: number, height: number, y?: number]
const foil = [[0, 0], [.17, .065], [.54, .052], [1, 0], [.55, -.03], [.14, -.045]] as const
const glass = 0x203d54, amber = 0xffb83a, charcoal = 0x233342, linen = 0xe6e4d4

export function warbirdGeometry(kind: 'gull' | 'twin'): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], indices: number[] = []
  const twin = kind === 'twin'
  const paint = twin ? 0x879775 : 0x39659a
  // Connect successive closed profiles, reversing the winding on mirrored surfaces.
  function loft(rows: Point[][], color: number, flip = false, panels?: Panel[]) {
    const start = positions.length / 3
    const n = rows[0]!.length
    const triangle = (a: number, b: number, c: number) => indices.push(a, flip ? c : b, flip ? b : c)
    for (const [i, row] of rows.entries()) {
      const rgb = new THREE.Color(panels?.[i]?.[4] ?? color)
      for (const [j, point] of row.entries()) {
        positions.push(...point)
        colors.push(rgb.r, rgb.g, rgb.b)
        if (i === 0) continue
        const a = start + (i - 1) * n + j
        const b = start + (i - 1) * n + (j + 1) % n
        triangle(a, b, a + n)
        triangle(b, b + n, a + n)
      }
    }
    const end = start + (rows.length - 1) * n
    for (let i = 1; i < n - 1; i++) {
      triangle(start, start + i + 1, start + i)
      triangle(end, end + i, end + i + 1)
    }
  }
  function body(x: number, color: number, sections: Section[]) {
    loft(sections.map(([z, w, h, y = 0]) => Array.from({ length: 16 }, (_, i): Point =>
      [x + w * Math.cos(i * Math.PI / 8), y + h * Math.sin(i * Math.PI / 8), z])), color)
  }
  function wing(side: number, panels: Panel[]) {
    // A zero side turns the same airfoil upright for the rudder.
    loft(panels.map(([span, height, lead, trail]) => foil.map(([u, v]): Point => {
      const z = lead + (trail - lead) * u
      const depth = (trail - lead) * v
      return side ? [side * span, height + depth, z] : [-depth, span, z]
    })), paint, side < 0, panels)
  }

  if (twin) {
    body(0, paint, [[-5.4,.48,.54], [-4,.72,.81], [-2,.78,.91], [.4,.68,.78], [4,.33,.44,.18], [6.9,.08,.1,.32]])
    body(0, glass, [[-6.16,.1,.11], [-5.9,.38,.43], [-5.36,.5,.55]])
    body(0, glass, [[-4.6,.27,.2,.6], [-3.9,.58,.54,.76], [-2.7,.56,.5,.76], [-2.1,.3,.23,.71]])
    wing(0, [[.2,0,3.3,6.95], [1.6,0,4.88,6.8], [2.04,0,5.43,6.51,amber], [2.12,0,5.8,6.12,amber]])
  } else {
    body(0, paint, [[-4.4,.73,.75], [-4,.81,.82], [-2,.77,.8], [.65,.64,.73], [3.8,.31,.39,.1], [5.55,.06,.1,.21]])
    body(0, charcoal, [[-4.45,.66,.68], [-4.39,.72,.74]])
    body(0, amber, [[-4.4,.74,.76], [-4.21,.78,.79]])
    body(0, glass, [[-.96,.2,.22,.61], [-.42,.42,.52,.71], [.45,.43,.55,.7], [1.4,.17,.18,.58]])
    wing(0, [[.1,0,2.58,5.6], [1.3,0,3.98,5.48], [1.78,0,4.37,5.2,linen], [1.89,0,4.58,4.93,linen]])
  }
  for (const side of [-1, 1]) {
    if (twin) {
      const x = side * 2.48
      body(x, paint, [[-3.99,.42,.45], [-3.5,.56,.63,-.12], [-1,.62,.82,-.24], [1,.53,.69,-.19], [2.53,.07,.09,.07]])
      body(x, charcoal, [[-3.94,.27,.13,-.44], [-3.44,.39,.19,-.53]])
      wing(side, [[.32,.14,-2.28,1.64], [2.48,.14,-2.1,1.44], [6,.38,-1.21,1.24],
        [7.26,.47,-.87,1.1], [7.34,.48,-.85,1.09,linen], [7.74,.51,-.72,.99,linen],
        [7.81,.52,-.7,.97], [8.4,.56,-.42,.71], [8.6,.57,-.05,.33]])
      wing(side, [[.08,.36,4.19,6.69], [2.63,.36,5.24,6.48], [3.15,.36,5.59,6.24], [3.29,.36,5.82,6.04]])
    } else {
      wing(side, [[.35,-.14,-2.53,.71], [1.91,-.83,-2.37,.76], [2.18,-.85,-2.28,.8],
        [4.83,-.08,-1.11,.86], [5.1,0,-.99,.86,linen], [5.43,.1,-.84,.86,linen],
        [5.61,.15,-.76,.86], [6.11,.3,-.47,.72], [6.3,.35,-.09,.45,amber]])
      wing(side, [[.08,.17,3.08,5.27], [1.97,.22,3.79,5.17], [2.39,.23,4.09,4.97], [2.56,.24,4.43,4.62]])
    }
  }
  for (const x of twin ? [-2.48, 2.48] : [0]) {
    const hub = twin ? -4.1 : -4.56
    body(x, twin ? amber : linen, [[hub - .5,.035,.035], [hub - .24,.24,.24], [hub + .18,.32,.32]])
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
