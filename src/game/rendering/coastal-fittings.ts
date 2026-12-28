import { CoastalMesh } from './coastal-geometry'
import { type CoastalPlan, sides } from './coastal-hull'

const dark = 0x20303b
const iron = 0x3f4f58
const grey = 0x80939a
const white = 0xe4e5dc
const glass = 0x193342
const brass = 0xd3a153
const red = 0xbc4732
type Point = [number, number, number]

function rails(mesh: CoastalMesh, start: Point, length: number, height: number, count: number) {
  const [x, y, z] = start
  const radius = Math.min(.055, height * .07)
  for (let i = 0; i <= count; i++) {
    const u = x + i * length / count
    mesh.rod(grey, [u, y, z], [u, y + height, z], radius)
  }
  for (const v of [.49, 1]) mesh.rod(white, [x, y + height * v, z], [x + length, y + height * v, z], radius)
}

function wheelhouse(ship: CoastalPlan) {
  const mesh = new CoastalMesh()
  const { l, w, h, cabin, role, trim } = ship
  const x = ship.bridge * l, y = h + ship.rise * w
  const swept = role === 'boat' || role === 'torpedo'
  const rake = swept ? -.016 * l : 0
  const ratio = swept ? .82 : 1.05
  mesh.house(cabin, [x, h - .04, 0], [.174 * l, y - h + .04, .7 * w], role === 'missile' ? .78 : .92, 0, .32)
  mesh.house(iron, [x, y - .015 * w, 0], [.152 * l, .023 * w, .72 * w], 1.03, 0, .37)
  mesh.house(glass, [x, y, 0], [.146 * l, .117 * w, .705 * w], ratio, rake, .38)
  mesh.house(role === 'torpedo' ? cabin : white, [x + rake, y + .11 * w, 0],
    [(swept ? .148 : .175) * l, .044 * w, (swept ? .7 : .79) * w], .93, 0, .34)

  // Sight line over the wheelhouse and a braced signal mast.
  const m = x - .05 * l, roof = y + .15 * w
  if (role === 'missile') {
    mesh.house(iron, [m + .06 * w, roof, 0], [.34 * w, .32 * w, .35 * w], .46, -.075 * w, .38)
    mesh.house(cabin, [m, y + .46 * w, 0], [.19 * w, .064 * w, .33 * w], .87)
    mesh.house(dark, [m, y + .52 * w, 0], [.133 * w, .164 * w, .53 * w], .93)
  } else {
    mesh.rod(iron, [m + .031 * w, roof, 0], [m, y + .575 * w, 0], .036 * w, 6, .014 * w)
    mesh.box(white, [m, y + .48 * w, 0], [.04 * w, .033 * w, .37 * w])
  }
  mesh.rod(iron, [m, y + .54 * w, 0], [m, y + .764 * w, 0], .012 * w, 4, .006 * w)
  for (const s of sides) {
    mesh.rod(grey, [m + .054 * w, roof, .14 * w * s], [m, y + .473 * w, 0], w * .014)
    mesh.box(trim, [m, y + .5 * w, .165 * w * s], [.034 * w, .037 * w, .037 * w])
  }

  mesh.finishSilhouette()
  for (const s of sides) {
    // Raked mullions in front of and behind the panoramic glass.
    for (let i = -2; i <= 2; i++) {
      const u = i * l * .023
      const z = s * w * .355
      mesh.rod(cabin, [x + u, y, z], [x + rake + u * ratio, y + .114 * w, z * ratio], w * .011)
      mesh.rod(cabin, [x + s * .0735 * l, y, w * .096 * i],
        [x + rake + s * .0735 * l * ratio, y + .114 * w, w * .096 * i * ratio], w * .01)
    }
    const z = s * w * (role === 'missile' ? .31 : .332)
    for (let i = -2; i <= 2; i++) {
      mesh.box(dark, [x + i * .024 * l, h + .55 * (y - h), z], [.014 * l, .042 * w, .025 * w])
    }
    if (!swept) {
      rails(mesh, [x - .07 * l, y - .009 * w, s * .36 * w], .14 * l, w * .054, 6)
      mesh.box(iron, [x, h + (y - h) * .32, s * .34 * w], [.122 * l, .018 * w, .021 * w])
    }
    mesh.rod(dark, [m, y + .559 * w, 0], [x + .039 * l, y + .151 * w, s * .245 * w], .0027 * w, 3)
    mesh.rod(iron, [x + .03 * l, y + .14 * w, s * .21 * w], [x + .025 * l, y + .338 * w, s * .21 * w], .005 * w)
    mesh.box(s > 0 ? 0x52bd83 : 0xe34b3e, [x + .019 * l, y + .119 * w, s * w * (swept ? .34 : .389)],
      [.04 * w, .023 * w, .019 * w])
  }
  mesh.box(red, [m, y + .751 * w, 0], [.019 * w, .026 * w, .019 * w])
  if (role === 'missile') {
    for (let i = -3; i <= 3; i++) {
      mesh.box(grey, [m + .065 * w, y + .537 * w, i * w * .067], [.01 * w, .112 * w, .009 * w])
    }
    mesh.box(trim, [m - .066 * w, y + .6 * w, 0], [.012 * w, .012 * w, .39 * w])
  }
  if (role === 'patrol' || role === 'missile') {
    const u = x + .031 * l
    mesh.rod(iron, [u, y + .15 * w, 0], [u, y + .21 * w, 0], .075 * w, 10)
    mesh.rod(white, [u, y + .21 * w, 0], [u, y + .29 * w, 0], .082 * w, 10, .071 * w)
    mesh.rod(white, [u, y + .29 * w, 0], [u, y + .344 * w, 0], .071 * w, 10, .026 * w)
  }
  return mesh.build('coastal-wheelhouse')
}

// Twin intake hoods on the interceptor, armoured coamings around the live launcher on strike boats.
function machinery(mesh: CoastalMesh, ship: CoastalPlan) {
  const { role, l, w, h, cabin } = ship
  const fast = role === 'boat'
  const missile = role === 'missile'
  for (const s of sides) {
    const z = s * w * (fast ? .22 : .27)
    const length = (fast ? .222 : .134) * l
    const x = l * (fast ? -.302 : -.345)
    mesh.house(iron, [x, h, z], [length, w * .13, w * .231], .79, -.012 * l, .36)
    mesh.house(dark, [x - .012 * l, h + .126 * w, z], [length * .73, w * .022, w * .15])
    if (missile) {
      mesh.house(cabin, [-.302 * l, h, z], [.116 * l, .239 * w, .222 * w], .68, -.037 * l, .46)
      mesh.house(dark, [-.339 * l, h + .239 * w, z], [.079 * l, .02 * w, .159 * w], .96, 0, .49)
    }
    if (!fast) {
      mesh.house(cabin, [l * -.17, h - .01, s * w * .304], [.18 * l, (missile ? .159 : .084) * w, w * .147], .76, -.015 * l)
    }
  }
}

function intakeGrilles(mesh: CoastalMesh, { role, l, w, h, trim }: CoastalPlan) {
  const fast = role === 'boat'
  for (const s of sides) {
    const z = s * w * (fast ? .22 : .27)
    for (let i = -3; i <= 3; i++) {
      const x = l * (fast ? -.314 + i * .019 : -.357 + i * .012)
      const raised = role === 'missile'
      const u = raised ? l * (-.339 + i * .009) : x
      mesh.box(i === 3 ? trim : grey, [u, h + (raised ? .258 : .147) * w, z], [l * .005, w * .014, w * .148])
    }
    if (!fast) {
      for (let i = 0; i < 5; i++) mesh.box(dark, [l * (-.238 + i * .022), h + .047 * w, s * w * .373],
        [.014 * l, .027 * w, .014 * w])
    }
    // Transom wash outlets and aft deck capstans.
    const y = h * .36
    mesh.rod(iron, [-.474 * l, y, z], [-.499 * l, y, z], .086 * w, 10)
    mesh.rod(dark, [-.496 * l, y, z], [-.5 * l, y, z], .066 * w, 10)
    mesh.rod(iron, [-.447 * l, h, z], [-.447 * l, h + .049 * w, z], .031 * w, 7)
    mesh.rod(grey, [-.447 * l, h + .048 * w, z], [-.447 * l, h + .058 * w, z], .039 * w, 7)
  }
}

function stack(mesh: CoastalMesh, ship: CoastalPlan) {
  const cargo = ship.role === 'transport'
  const { l, w, h } = ship
  const x = l * (cargo ? -.42 : -.16)
  const top = h + w * (cargo ? .56 : .66)
  const length = l * (cargo ? .05 : .07)
  mesh.house(iron, [x, h, 0], [length, top - h, .37 * w], .84, -.015 * l, .57)
  mesh.house(cargo ? brass : red, [x - .011 * l, top - .18 * w, 0], [length * .917, .1 * w, .356 * w], .99, -.003 * l, .54)
  mesh.house(dark, [x - .015 * l, top - .053 * w, 0], [length * .912, .058 * w, .349 * w], 1.02, 0, .57)
  return { x: x - .015 * l, y: top + .005 * w, z: 0, radius: w * .141 }
}

function rescueLaunch(mesh: CoastalMesh, { l, h, w }: CoastalPlan) {
  const x = -.32 * l
  mesh.house(iron, [x, h, 0], [.133 * l, .039 * w, .56 * w], .91)
  mesh.house(red, [x, h + .035 * w, 0], [.106 * l, .117 * w, .326 * w], 1.19, -.004 * l, .77)
  mesh.house(dark, [x - .004 * l, h + .15 * w, 0], [.128 * l, .039 * w, .425 * w], 1, 0, .74)
  mesh.house(white, [x, h + .18 * w, 0], [.04 * l, .12 * w, .24 * w], .74, -.005 * l, .41)
  for (const p of [x - .04 * l, x + .04 * l]) {
    mesh.rod(grey, [p, h, .313 * w], [p, h + .362 * w, .313 * w], .032 * w, 6)
    mesh.rod(grey, [p, h + .35 * w, .313 * w], [p, h + .424 * w, 0], .034 * w, 5)
    mesh.rod(dark, [p, h + .42 * w, 0], [p, h + .165 * w, 0], .009 * w)
  }
}

const bays = [-.115, .04, .195]
const derricks = [-.195, .275]
const cargoColors = [0xa4523f, 0x5c8280, 0xb9b4a1, 0x516976, 0xcf904d, 0x823f36]

// Cargo is stowed between the fore and after kingposts. The slings pass over the holds.
function holds(mesh: CoastalMesh, { l, w, h }: CoastalPlan) {
  for (const [i, x] of bays.entries()) {
    mesh.house(iron, [x * l, h, 0], [.15 * l, .08 * w, .83 * w], .99)
    for (const s of sides) {
      const tone = cargoColors[2 * i + (s > 0 ? 1 : 0)]!
      mesh.box(tone, [x * l, h + .08 * w, s * .2 * w], [.14 * l, .26 * w, .36 * w])
    }
  }
  for (const x of derricks) {
    const direction = -Math.sign(x)
    const center = x * l
    mesh.rod(brass, [center, h, 0], [center, h + .94 * w, 0], .037 * w, 8, .023 * w)
    mesh.box(brass, [center, h + .89 * w, 0], [.013 * l, .044 * w, .85 * w])
    for (const s of sides) {
      const tip: Point = [center + direction * l * .137, h + .628 * w, s * .342 * w]
      mesh.rod(brass, [center, h + .27 * w, 0], tip, .023 * w, 6, .013 * w)
      mesh.rod(dark, [center, h + .93 * w, s * .367 * w], tip, .006 * w)
      mesh.rod(iron, [center, h + .31 * w, 0], [center, h + .915 * w, s * .39 * w], .011 * w)
    }
  }
}

function cargoDetails(mesh: CoastalMesh, { l, w, h }: CoastalPlan) {
  for (const x of bays) {
    for (const s of sides) {
      for (let i = -6; i <= 6; i++) {
        const u = (x + i * .01) * l
        mesh.box(iron, [u, h + .091 * w, s * .381 * w], [.002 * l, .237 * w, .014 * w])
        mesh.box(i % 3 ? grey : dark, [u, h + .34 * w, s * .2 * w], [.002 * l, .007 * w, .349 * w])
      }
      for (const t of sides) {
        const u = (x + t * .07) * l
        mesh.box(iron, [u, h + .08 * w, s * .202 * w], [.0035 * l, .262 * w, .023 * w])
        mesh.rod(white, [u, h + .044 * w, s * .415 * w], [u - t * l * .047, h + .346 * w, s * .381 * w], .005 * w)
      }
    }
  }
  for (const x of derricks) {
    for (const s of sides) {
      const y = h + .63 * w, z = s * .342 * w
      const p = (x - Math.sign(x) * .137) * l
      mesh.rod(iron, [p, y, z], [p, y - .12 * w, z], .006 * w)
      mesh.box(dark, [p, y - .14 * w, z], [.033 * w, .045 * w, .033 * w])
      const anchor: Point = x > 0
        ? [.349 * l, h * 1.297, s * .257 * w]
        : [-.242 * l, h + .612 * w, s * .358 * w]
      mesh.rod(dark, [x * l, h + .92 * w, s * .372 * w], anchor, .004 * w)
    }
  }
  // Split-level accommodation, boat stations and the two stern mooring drums.
  for (const s of sides) {
    const z = s * .365 * w
    mesh.box(white, [-.294 * l, h + w * .23, z], [.143 * l, .021 * w, .118 * w])
    rails(mesh, [-.358 * l, h + .25 * w, z + s * .047 * w], .126 * l, .054 * w, 9)
    mesh.box(iron, [-.327 * l, h + w * .032, z - s * .023 * w], [.016 * l, .124 * w, .043 * w])
    mesh.box(grey, [-.327 * l, h + w * .037, z - s * .002 * w], [.012 * l, .116 * w, .014 * w])
    for (let i = 0; i < 8; i++) {
      mesh.box(white, [-.276 * l, h + w * (.019 + .027 * i), z], [.009 * l, .008 * w, .033 * w])
    }
    mesh.rod(iron, [-.455 * l, h, z * .59], [-.455 * l, h + .05 * w, z * .59], .047 * w, 8)
    mesh.rod(brass, [-.455 * l, h + .05 * w, z * .59], [-.455 * l, h + .067 * w, z * .59], .062 * w, 8)
    rails(mesh, [-.431 * l, h, s * .352 * w], .084 * l, .06 * w, 5)
  }
  // Foredeck windlass and anchor chains.
  for (const s of sides) {
    const z = w * .119 * s
    mesh.rod(iron, [.37 * l, h * 1.31, z], [.37 * l, h * 1.45, z], .05 * w, 8)
    mesh.rod(dark, [.37 * l, h * 1.38, z], [.428 * l, h * 1.33, z], .014 * w)
    for (let i = 0; i < 5; i++) {
      mesh.box(glass, [-.351 * l + i * .025 * l, h + w * .152, s * .344 * w], [.012 * l, .049 * w, .016 * w])
    }
  }
}

function bowEquipment(mesh: CoastalMesh, ship: CoastalPlan, gun: number) {
  const { role, deck, l, w, h } = ship
  // The sloping deck passes beneath the gun race. Keep the seat level with the pivot.
  const x = l * gun, y = deck(gun)
  const radius = (role === 'boat' ? .126 : .179) * w
  mesh.rod(iron, [x, y - .116 * h, 0], [x, y, 0], radius * 1.12, 16, radius)
  mesh.rod(grey, [x, y - .01 * h, 0], [x, y + .02 * h, 0], radius, 16)
  mesh.house(iron, [l * .14, h + .006, 0], [.048 * l, .027 * h, .297 * w], .96)
  mesh.box(grey, [l * .14, h + .031 * h, 0], [.04 * l, .021 * h, .237 * w])
  for (const s of sides) {
    // Low fairleads forward of the mount stay below a level shot from the tube.
    const z = s * w * .143
    mesh.rod(iron, [.333 * l, deck(.333) + .06, z], [.431 * l, deck(.431) + .05, s * w * .064], .048)
    mesh.rod(iron, [.334 * l, deck(.334) - .055, z], [.334 * l, deck(.334) + .123, z], .031 * w, 8)
    mesh.rod(brass, [.334 * l, deck(.334) + .121, z], [.334 * l, deck(.334) + .169, z], .036 * w, 8)
    mesh.box(dark, [l * .071, h, s * w * .37], [.065 * l, .045 * w, .076 * w])
  }
}

function stackDetails(mesh: CoastalMesh, top: { x: number; y: number }, w: number) {
  for (const s of sides) {
    const z = s * .077 * w
    mesh.rod(iron, [top.x, top.y, z], [top.x, top.y + .047 * w, z], .081 * w, 10)
    mesh.rod(dark, [top.x, top.y + .046 * w, z], [top.x, top.y + .05 * w, z], .067 * w, 10)
    mesh.rod(grey, [top.x + .172 * w, top.y - .552 * w, z], [top.x + .17 * w, top.y + .02 * w, z], .016 * w, 6)
  }
}

export function coastalFittings(ship: CoastalPlan, gun?: number) {
  const { role, l, h, w } = ship
  const mesh = new CoastalMesh()
  const outlets = []
  if (role === 'transport' || role === 'patrol') {
    outlets.push(stack(mesh, ship))
    if (role === 'transport') holds(mesh, ship)
    else rescueLaunch(mesh, ship)
  } else machinery(mesh, ship)
  mesh.finishSilhouette()

  for (const mouth of outlets) {
    stackDetails(mesh, mouth, w)
    mouth.y += .05 * w
  }
  if (gun !== undefined) bowEquipment(mesh, ship, gun)
  if (role === 'transport') cargoDetails(mesh, ship)
  else if (role !== 'patrol') intakeGrilles(mesh, ship)
  for (const s of sides) {
    rails(mesh, [-.34 * l, h, .426 * s * w], .471 * l, Math.min(w * .107, 1.06), role === 'transport' ? 17 : 10)
    if (role === 'patrol') {
      mesh.box(iron, [-.095 * l, h, s * .32 * w], [.097 * l, .093 * w, .166 * w])
      for (let i = 0; i < 4; i++) {
        const x = l * (-.129 + i * .021)
        mesh.rod(white, [x, h + .135 * w, s * w * .226], [x, h + .135 * w, s * .41 * w], .061 * w, 7)
      }
    }
  }
  return { fittings: mesh.build('coastal-fittings'), cabin: wheelhouse(ship), outlets }
}
