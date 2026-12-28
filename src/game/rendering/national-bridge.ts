import * as THREE from 'three'
import { MountParts } from './mount-parts'
import { navalPaintFinish, plateUV } from './naval-finish'
import type { BridgeShape, BridgeTier } from '../data/bridge-shape'
import type { DesignedStructure } from '../data/ship-design-layout'
import { MOUNT_BEAM_SCALE, MOUNT_LENGTH_SCALE } from './weapon-model'

type Palette = Record<'hull' | 'metal' | 'dark' | 'armor' | 'glass', THREE.Material>
type Point = [number, number, number]

// Blender kit units. Keep the battleship tower inboard of the AA galleries.
const envelopes = {
  dd: { length: .84, beam: 1.08, height: 1.684 },
  ca: { length: 1.08, beam: 1.08, height: 2.144 },
  bb: { length: 1.04, beam: .76, height: 2.112 },
}
const rim = new THREE.MeshStandardMaterial({ color: 0x9aa6a8, roughness: .64, metalness: .2 })
const templates = new WeakMap<Palette, Map<string, THREE.Group>>()

function buildBridge(shape: BridgeShape, m: Palette) {
  const parts = new MountParts()
  function place(g: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z = 0) {
    parts.add(material, g, x, y, z)
  }
  function box(x: number, y: number, z: number, l: number, h: number, w: number, material = m.hull) {
    parts.box(material, l, h, w, x, y, z)
  }
  function stay(a: Point, b: Point, radius: number, material = m.metal) {
    // Open ends meet the supporting structure. Thin wires use square sections.
    parts.rod(material, a, b, radius, radius < .01 ? 4 : 6)
  }
  function drum(x: number, y: number, z: number, r: number, h: number, material = m.hull, foot = r) {
    place(new THREE.CylinderGeometry(r, foot, h, 10), material, x, y, z)
  }

  // A trunnion on each side of the lamp holds the barrel above the wing's
  // windbreak. Compensate for the vertical stretch of the bridge template.
  function signalLamp(x: number, deckY: number, z: number, side: number) {
    const y = deckY + .061
    drum(x, deckY + .017, z, .032, .034, m.armor, .047)
    box(x, deckY + .035, z, .102, .009, .028, rim)
    for (const dx of [-.047, .047]) {
      box(x + dx, y - .012, z, .009, .038, .025, m.metal)
    }
    const barrel = new THREE.CylinderGeometry(.044, .035, .076, 10, 1, true)
    place(barrel.rotateX(side * Math.PI / 2).scale(1, .5, 1), m.hull, x, y, z)
    const front = z + side * .038
    const angle = side > 0 ? 0 : Math.PI
    place(new THREE.RingGeometry(.032, .045, 10).rotateY(angle).scale(1, .5, 1), rim, x, y, front)
    place(new THREE.CircleGeometry(.035, 10).rotateY(angle).scale(1, .5, 1), m.glass, x, y, front - side * .005)
    place(new THREE.CircleGeometry(.035, 10).rotateY(angle + Math.PI).scale(1, .5, 1), m.metal, x, y, z - side * .038)
  }

  const roof = shape.tiers[shape.tiers.length - 1]!.top
  function deck(tier: BridgeTier, index: number) {
    const { outline, top, bottom, windows, wingX, wingLength, wingSpan } = tier
    // The plan uses +Z to starboard. Extrusion rotates from +Z into +Y.
    const path = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)))
    const slab = (depth: number) => new THREE.ExtrudeGeometry(path, { depth, bevelEnabled: false }).rotateX(-Math.PI / 2)
    const h = top - bottom
    const lip = Math.min(h * .17, .012)
    place(slab(h - lip), m.hull, 0, bottom)
    place(slab(lip).scale(windows ? 1.08 : 1.025, 1, windows ? 1.08 : 1.025), windows ? rim : m.metal, 0, top - lip)

    // Put flat panes just outside the actual hull face. A whole row of solid
    // boxes produces redundant outlines in both projected blueprint views.
    const open = top === roof && shape.openBridge
    if (windows || open || index === 0) {
      const clockwise = THREE.ShapeUtils.isClockWise(path.getPoints())
      outline.forEach(([x, z], i) => {
        const [endX, endZ] = outline[(i + 1) % outline.length]!
        const dx = endX - x, dz = endZ - z
        const span = Math.hypot(dx, dz)
        if (!span) return
        const angle = -Math.atan2(dz, dx) + (clockwise ? Math.PI : 0)
        const walkway = index === 0 && dz === 0 && span > .26
        if (walkway) {
          // Side ladders rise to the lower gallery. Keep a gap in both the
          // handrail and the scuttles directly behind the ladder.
          const side = Math.sign(z)
          const aft = Math.min(x, endX)
          const ladderZ = z + side * .012
          for (const offset of [.014, .069]) {
            box(aft + offset, top / 2 + .017, ladderZ, .008, top + .034, .009, rim)
          }
          for (let y = .022; y < top; y += .029) box(aft + .041, y, ladderZ, .054, .005, .008, rim)
          const railZ = z * 1.009
          box(aft + (span + .069) / 2, top + .032, railZ, span - .069, .005, .006, rim)
          for (const offset of [.069, (span + .069) / 2, span]) {
            box(aft + offset, top + .016, railZ, .006, .034, .007, rim)
          }
        }
        if (open) {
          const rail = new THREE.BoxGeometry(span + .005, .035, .014).rotateY(angle)
          place(rail, m.metal, x + dx / 2, top + .0175, z + dz / 2)
        }
        const count = Math.round(span / (windows ? .069 : .136))
        if (!windows && index > 0) return
        for (let j = 0; j < count; j++) {
          const t = (j + .5) / count
          if (walkway && t * dx + x < Math.min(x, endX) + .09) continue
          const pane = windows
            ? new THREE.PlaneGeometry(span / count * .78, Math.min(.032, h * .38))
            : new THREE.CircleGeometry(.016, 8).scale(1, .55, 1)
          place(pane.rotateY(angle), windows ? m.glass : m.dark,
            x + t * dx + .002 * Math.sin(angle), top - h * .4, z + t * dz + .002 * Math.cos(angle))
        }
      })
    }
    if (!wingSpan) return
    const edge = wingSpan / 2
    box(wingX, top - .008, 0, wingLength, .016, wingSpan, m.metal)
    for (const s of [-1, 1]) {
      // Slanted struts beneath the projecting wing and its windbreak.
      for (const x of [wingX - wingLength * .38, wingX + wingLength * .38]) {
        stay([x, bottom + .014, .14 * s], [x, top - .013, (edge - .035) * s], .012, rim)
      }
      box(wingX, top + .014, s * (edge - .008), wingLength, .028, .016, rim)
      box(wingX + wingLength / 2 - .007, top + .014, s * edge * .8, .014, .028, edge * .4, m.hull)
      signalLamp(wingX, top, s * (edge - .062), s)
    }
  }

  function opticalDirector() {
    const { directorWidth: width, directorX: x, country, openBridge } = shape
    if (!width) return
    const height = openBridge ? .103 : .081
    const y = roof + height
    drum(x, roof + (height - .02) / 2, 0, .081, height - .02, m.metal, .106)
    if (country === 'us' || country === 'de') {
      drum(x, y, 0, country === 'us' ? .108 : .088, .06, m.hull, .112)
    } else {
      box(x, y, 0, .17, .06, .19)
      box(x, y + .029, 0, .18, .006, .20, rim)
    }
    // Binocular end hoods are connected by a horizontal optical tube.
    stay([x, y, -width / 2], [x, y, width / 2], .023, rim)
    for (const s of [-1, 1]) {
      const z = (width / 2 - .032) * s
      box(x, y, z, .095, .047, .064)
      box(x + .049, y, z, .006, .028, .043, m.dark)
      // Overhanging visor and cheek plates shade the forward aperture.
      box(x + .024, y + .025, z, .094, .006, .071, rim)
      for (const offset of [-.026, .026]) {
        box(x + .056, y + .005, z + offset, .021, .034, .009, m.armor)
      }
    }
  }

  function aerials(x: number) {
    const { radar } = shape
    if (radar === 'none') return
    if (radar === 'yard') {
      box(x, .913, 0, .018, .012, .38, rim)
      for (const s of [-1, 1]) stay([x, .913, s * .175], [x, .977, 0], .003, rim)
      return
    }
    // Open rectangular arrays retain the sky between the dipoles.
    const wide = radar === 'bedstead'
    const half = wide ? .221 : radar === 'twin' ? .064 : .16
    const high = wide ? .046 : .033
    const bars = wide ? 8 : radar === 'twin' ? 3 : 6
    if (radar === 'twin') box(x, .944, 0, .018, .012, .36, m.metal)
    for (const z of radar === 'twin' ? [-.122, .122] : [0]) {
      for (const y of [-high, 0, high]) box(x, .944 + y, z, .012, .005, half * 2, rim)
      for (let i = 0; i <= bars; i++) box(x, .944, z - half + 2 * half * i / bars, .01, high * 2, .007, rim)
    }
  }

  function signalMast() {
    const { mastX: x, mast, yardWidth } = shape
    const foot = shape.tiers[0]!.top
    const radius = mast === 'pole' ? .019 : .022
    drum(x, .4, 0, radius, .8, m.metal, radius * 1.7)
    drum(x, .89, 0, .009, .22, rim, .015)
    if (mast === 'tower') {
      drum(x, .41, 0, .065, .73, m.hull, .137)
      drum(x, .754, 0, .117, .025, rim, .07)
      drum(x, .78, 0, .089, .03, m.armor)
      drum(x, .798, 0, .106, .009, rim)
    } else if (mast === 'tripod' || mast === 'lattice') {
      // Two aft legs and a forward pole, with transverse bracing only on
      // the lattice. Every cross member meets its sloping supports.
      const node = (t: number, sign: number): Point => [x - .063 * t, .817 + (foot - .817) * t, .17 * t * sign]
      for (const sign of [-1, 1]) {
        stay(node(1, sign), node(0, sign), .016, m.metal)
        if (mast === 'lattice') {
          for (let i = 0; i < 5; i++) stay(node(i / 5, sign), node((i + 1) / 5, -sign), .006, rim)
        }
      }
      drum(x, .783, 0, .094, .031, m.metal, .052)
      drum(x, .801, 0, .096, .009, rim)
    }
    box(x, .835, 0, .023, .013, yardWidth, rim)
    for (const sign of [-1, 1]) {
      const tip: Point = [x, .835, sign * yardWidth * .48]
      stay([x, .907, 0], tip, .004, rim)
      stay([x, .727, 0], [x, .835, tip[2] * .75], .008, m.metal)
      // Signal halyards lead down to the lower deck beside the mast.
      stay(tip, [x, foot, sign * .145], .003, rim)
    }
    aerials(x)
  }

  // A projecting walkway below the windows follows the faceted wheelhouse.
  // Keep the rail on the bow round so the wing lamps remain unobstructed.
  function lookoutWalk({ outline, bottom, top }: BridgeTier, below: BridgeTier) {
    const deck = outline.map(([x, z]) => new THREE.Vector2(x * 1.065, -z * 1.16))
    // Roll the edge of the gallery plate within the existing .011 thickness.
    // The negative offset keeps the rail posts on the original perimeter.
    const bevel = .0035
    const ledge = new THREE.ExtrudeGeometry(new THREE.Shape(deck), {
      depth: .011 - 2 * bevel, bevelThickness: bevel, bevelSize: .008, bevelOffset: -.008, bevelSegments: 1,
    })
    place(ledge.rotateX(-Math.PI / 2), rim, 0, bottom - .005 + bevel)
    const high = bottom + Math.min(.033, (top - bottom) * .34)
    const start = Math.max(...deck.map(p => p.x)) * .45
    const post = (p: THREE.Vector2): Point => [p.x, high, -p.y]
    deck.forEach((p, i) => {
      const q = deck[(i + 1) % deck.length]!
      if (p.x < start) return
      stay([p.x, bottom, -p.y], post(p), .004, rim)
      if (q.x >= start) stay(post(p), post(q), .004, rim)
    })
    // Knee braces meet the narrower deckhouse one level down. Keep the
    // lower sight lines clear when two glazed stations are stacked.
    if (below.windows) return
    const nose = Math.max(...below.outline.map(([x]) => x))
    const edge = deck.find(p => p.x >= start)!
    for (const s of [-1, 1]) {
      stay([nose * .56, bottom - .061, .095 * s], [edge.x, bottom, Math.abs(edge.y) * s], .012, m.metal)
    }
  }

  // Fit doors and intake grilles to the longest straight run of each wall.
  // A short aft bridge may have only one solid wall below the wheelhouse.
  function bulkhead({ outline, bottom, top }: BridgeTier) {
    let aft = 0, span = 0, z = 0
    outline.forEach(([x, a], i) => {
      const [end, b] = outline[(i + 1) % outline.length]!
      if (a === b && a > 0 && end - x > span) {
        aft = x; span = end - x; z = a
      }
    })
    if (!span) return
    for (const s of [-1, 1]) {
      if (bottom === 0) {
        // Centre a small door over a scuttle on the shortest deckhouses.
        const count = Math.max(1, Math.round(span / .136))
        const x = aft + span * (count - .5) / count
        const width = Math.min(span * .30, shape.hull === 'dd' ? .098 : .072)
        const h = Math.min(top * .78, shape.hull === 'dd' ? .12 : .073)
        const y = h * .57
        box(x, y, s * (z + .003), width, h, .008, m.armor)
        box(x, y, s * (z + .008), width * .84, h * .91, .006, m.metal)
        box(x + width * .24, y, s * (z + .013), width * .32, .005, .005, m.dark)
        for (const dy of [-.3, .3]) box(x - width * .44, y + h * dy, s * (z + .012), .012, .007, .006, rim)
        const port = new THREE.CircleGeometry(width * .17, 8).scale(1, .5, 1)
        place(port.rotateY(s > 0 ? 0 : Math.PI), m.dark, x, y + h * .23, s * (z + .012))
      } else {
        const x = aft + span * .62
        const y = top - .055
        const length = Math.min(span * .57, .168)
        box(x, y, s * (z + .002), length, .043, .007, m.armor)
        for (const dy of [-.013, 0, .013]) {
          box(x, y + dy, s * (z + .008), length, .005, .013, rim)
        }
      }
    }
  }

  function signalYard() {
    const { mastX: x, yardWidth } = shape
    // Keep a clear view from aft stations and from enclosed tower masts.
    if (shape.rear || shape.mast === 'tower') return
    const y = .69, half = yardWidth * .39
    box(x, y, 0, .03, .012, half * 2, rim)
    drum(x, y, 0, .046, .025, m.metal, .06)
    for (const s of [-1, 1]) {
      const tip: Point = [x, y, half * s]
      stay([x, .776, 0], tip, .004, rim)
      stay([x, .605, 0], [x, y, half * s * .75], .007)
      stay(tip, [x, shape.tiers[0]!.top, .103 * s], .003, rim)
    }
  }

  shape.tiers.forEach(deck)
  opticalDirector()
  signalMast()

  parts.finishClearance()
  shape.tiers.forEach((tier, index) => {
    if (tier.windows && index > 0) lookoutWalk(tier, shape.tiers[index - 1]!)
    else if (tier.top - tier.bottom > .095) bulkhead(tier)
  })
  signalYard()

  const root = parts.build('national-bridge')
  const walls = root.children.find(node => node instanceof THREE.Mesh && node.material === m.hull)
  if (walls instanceof THREE.Mesh && m.hull instanceof THREE.MeshStandardMaterial) {
    plateUV(walls.geometry, 1.6, 1.8)
    walls.material = navalPaintFinish(m.hull.color)
  }
  root.userData.hullKind = ({ dd: 'destroyer', ca: 'cruiser', bb: 'battleship' } as const)[shape.hull]
  return root
}

interface BridgeDeck {
  part: DesignedStructure
  length: number
  beam: number
}

// Local X runs fore/aft. Deck dimensions are in hull axes, so a quarter
// turn exchanges the axes after applying each axis's own physical pitch.
export function bridgeDeckScale(shape: BridgeShape, scale: number, { part, length, beam }: BridgeDeck) {
  const along = length * part.footprint.length * 2 * MOUNT_LENGTH_SCALE
  const across = beam * part.footprint.beam * 2 * MOUNT_BEAM_SCALE
  const sideways = part.rotation === 90 || part.rotation === 270
  // Leave a small margin for projecting deck lips, ladders and windbreaks.
  // Limit very narrow towers by base area so rotating never changes height.
  const height = Math.min(envelopes[shape.hull].height * scale, 3.2 * Math.sqrt(along * across))
  return new THREE.Vector3((sideways ? across : along) * .94, height * shape.height, (sideways ? along : across) * .96)
}

export function nationalBridge(partId: string, shape: BridgeShape, materials: Palette, scale: number, deck: BridgeDeck | number) {
  const kit = templates.get(materials) ?? new Map<string, THREE.Group>()
  templates.set(materials, kit)
  if (!kit.has(partId)) kit.set(partId, buildBridge(shape, materials))
  const instance = kit.get(partId)!.clone()
  if (typeof deck === 'number') {
    // Direct-start ships without a design use the historical kit clearance.
    const size = envelopes[shape.hull]
    const fit = Math.min(scale, deck / size.length)
    instance.scale.set(size.length * fit, size.height * scale * shape.height, size.beam * fit)
  } else instance.scale.copy(bridgeDeckScale(shape, scale, deck))
  return instance
}
