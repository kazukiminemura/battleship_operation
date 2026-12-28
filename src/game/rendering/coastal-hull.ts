import { Vector3 } from 'three'
import { hullMetres, MODEL_UNITS_PER_METRE } from '../data/ship-dimensions'
import { CoastalMesh } from './coastal-geometry'
import { bowSheer } from './naval-geometry'

const plans = {
  'hull.enemy.boat':       { role: 'boat',      bridge: -.03,  rise: .18, side: 0x355766, cabin: 0x839495, trim: 0xefa646 },
  'hull.enemy.patrol':     { role: 'patrol',    bridge: .035,  rise: .39, side: 0xc4c7bd, cabin: 0xe3e2d5, trim: 0xdb5435 },
  'hull.enemy.transport':  { role: 'transport', bridge: -.295, rise: .48, side: 0x293d48, cabin: 0xefead6, trim: 0xe2a04e },
  'hull.enemy.torpedo-boat': { role: 'torpedo', bridge: .04,   rise: .18, side: 0x54645d, cabin: 0x859080, trim: 0xc89d61 },
  'hull.enemy.missile-boat': { role: 'missile', bridge: .04,   rise: .42, side: 0x485b70, cabin: 0x7a8c9a, trim: 0x65b9c4 },
} as const

export function isCoastalVessel(id: string): id is keyof typeof plans {
  return Object.hasOwn(plans, id)
}

export function coastalPlan(id: keyof typeof plans) {
  const { length: l, beam: w, draft, freeboard } = hullMetres(id, 'destroyer')
  const h = l * freeboard
  const deck = (u: number) => h + bowSheer(u + .5, h / .44)
  return { ...plans[id], l, w, h, draft, deck }
}

export type CoastalPlan = ReturnType<typeof coastalPlan>

export const sides = [-1, 1] as const
const boot = 0x21292f
const redLead = 0x9c4234
const edge = 0x929f9f
const iron = 0x414c51
type Rib = [number, number, number][]
type UV = [number, number]

// Paint insignia and scuppers just above the surface of a flared side plate.
function broadside(mesh: CoastalMesh, ribs: Rib[], { role, trim, w }: CoastalPlan) {
  for (const s of sides) {
    const rail = s > 0 ? 8 : 5
    function decal(i: number, lower: boolean, color: number, corners: UV[]) {
      const k = lower ? rail + s : rail
      const points = corners.map(([u, v]) => {
        const p = (r: Rib, axis: number) => (1 - v) * r[k]![axis]! + v * r[k + s]![axis]!
        const at = (axis: number) => (1 - u) * p(ribs[i]!, axis) + u * p(ribs[i + 1]!, axis)
        return [at(0), at(1), s * Math.min(s * at(2) + w * .0025, w / 2)] as [number, number, number]
      })
      mesh.face(s < 0 ? points.reverse() : points, color)
    }
    if (role === 'patrol' || role === 'boat') {
      for (const [offset, width, color] of [[.03, .29, trim], [.39, .099, 0x254367]] as const) {
        for (const lower of [false, true]) {
          const a = offset + (lower ? .22 : 0), b = a + .22
          decal(10, lower, color, [[a, 0], [b, 1], [b + width, 1], [a + width, 0]])
        }
      }
    }
    if (role === 'torpedo') {
      for (const i of [2, 4, 7, 9, 12, 14]) {
        decal(i, false, iron, [[.1, 0], [.29, 1], [.96, 1], [.44, 0]])
        decal(i, true, iron, [[.29, 0], [.66, 1], [.81, 1], [.96, 0]])
      }
    }
    if (role === 'missile') {
      for (let i = 3; i <= 15; i++) decal(i, false, 0xabbac6, [[0, .56], [0, .76], [1, .76], [1, .56]])
    }
    for (let i = 3; i < 13; i++) {
      if (i === 10) continue
      for (const j of [0, .52]) {
        decal(i, false, 0x162329, [[.09 + j, .14], [.09 + j, .34], [.25 + j, .34], [.25 + j, .14]])
      }
    }
    // Two climbing draft scales at the bow and stern.
    for (const i of [2, 14]) {
      for (let j = 0; j < 6; j++) {
        const t = .24 + .13 * j, width = j % 2 ? .11 : .21
        decal(i, true, edge, [[.31, t], [.31, t + .044], [.31 + width, t + .044], [.31 + width, t]])
      }
    }
  }
}

// A full, round-shouldered merchant hull, a fine run for the cutter and a broad planing transom.
export function coastalShell(plan: CoastalPlan) {
  const { role, l, w, draft, h, deck, side, trim } = plan
  const merchant = role === 'transport'
  const cutter = role === 'patrol'
  const planing = !merchant && !cutter
  const waterway = merchant ? 0x7d6550 : role === 'torpedo' ? 0x6e7166 : 0x697479
  const stations = [-.5, -.485, -.46, -.417, -.36, -.27, -.16, 0, .082, .148, .19, .231, .26, .31, .36, .402, .44, .475, .496, .5]
  const beam = merchant
    ? [.54, .69, .83, .924, .98, 1, 1, 1, 1, 1, 1, .99, .98, .93, .844, .7, .49, .25, .063, .038]
    : cutter
      ? [.56, .72, .814, .89, .93, .98, 1, 1, 1, .98, .94, .89, .83, .713, .571, .436, .29, .14, .044, .026]
      : [.783, .803, .84, .88, .923, .97, 1, 1, 1, .992, .972, .936, .897, .801, .664, .498, .331, .157, .047, .025]
  const shell = new CoastalMesh()
  const belt = [edge, side, side, boot, redLead, redLead, redLead]
  const colors = [...belt.slice(0, -1).reverse(), waterway, ...belt]
  const ribs = stations.map((u, i) => {
    const top = deck(u), b = beam[i]! * w / 2
    const slope = Math.max(0, (u - .28) / .22) ** 2
    const stern = Math.max(0, (-u - .34) / .16)
    const depth = draft * (1 - slope * .43 - stern * (planing ? .37 : .7))
    const sections = [
      [top, .94], [top - h * .075, 1], [h * .57, .978], [h * .13, planing ? .89 : .96],
      [-h * .029, planing ? .83 : .946], [-depth * .61, planing ? .59 : .85], [-depth, planing ? .13 : .43],
    ] as const
    const frame = (sign: number) => sections.map(([y, fraction]): [number, number, number] => {
      const rake = Math.min(1, (top - y) / top) * (stern * (planing ? .009 : .022) - slope * (planing ? .047 : .026))
      return [(u + rake) * l, y, sign * fraction * b]
    })
    return [...frame(-1).reverse(), ...frame(1)]
  })
  const first = ribs[0]!, last = ribs.at(-1)!
  for (let i = 1; i < ribs.length; i++) {
    const a = ribs[i - 1]!, b = ribs[i]!
    shell.loft(a, b, colors, false)
  }
  for (const rib of [first, last]) {
    for (let i = 0; i < 6; i++) {
      const p = [rib[i]!, rib[i + 1]!, rib[12 - i]!, rib[13 - i]!]
      shell.face(rib === first ? p.reverse() : p, belt[5 - i]!)
    }
  }
  shell.finishSilhouette()
  broadside(shell, ribs, plan)
  for (const sign of sides) {
    for (let i = 1; i < ribs.length - 1; i++) {
      const a = ribs[i - 1]!, b = ribs[i]!, lip = sign > 0 ? 8 : 5
      const chine = lip + sign
      if (planing || cutter) {
        shell.rod(boot, a[chine]!, b[chine]!, .011 * w, 4)
        if (i >= 12) shell.rod(trim, a[lip - sign]!, b[lip - sign]!, .011 * w)
      }
    }
    // Screws and rudders under each quarter, inboard of the transom.
    const z = sign * w * .205
    const y = -draft * .55
    shell.rod(iron, [-l * .455, y, z], [-l * .33, -.25 * draft, .75 * z], draft * .084, 7)
    shell.rod(0xb38345, [-l * .463, y, z], [-l * .447, y, z], draft * .116, 8, draft * .082)
    for (let j = 0; j < 4; j++) {
      const a = j * Math.PI / 2
      shell.rod(0xbc915a, [-l * .456, y, z], [-l * .451, y + Math.cos(a) * draft * .34,
        z + Math.sin(a) * draft * .34], draft * .083, 4, draft * .109)
    }
    shell.house(redLead, [-l * .474, -draft * .94, z], [l * .023, draft * .89, .034 * w], .94, .006 * l, 0)
  }
  // Keep one set of topside stations for the wake, regardless of the extra detail meshes.
  const ends: Record<number, Vector3[]> = { 1: [], [-1]: [] }
  for (const rib of ribs) {
    for (const [x, y, z] of rib) {
      if (Math.abs(x) > .14 * l && y >= 0) ends[Math.sign(x)]!.push(new Vector3(x, y, z).multiplyScalar(MODEL_UNITS_PER_METRE))
    }
  }
  return { shell: shell.build('coastal-hull'), ends }
}
