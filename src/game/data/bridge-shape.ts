import { bridgeMark, bridgeModels, equipmentSeries } from './equipment-series'

type Model = typeof bridgeModels[number]
type Point = [number, number]

export interface BridgeTier {
  // Local deck coordinates, bow first (+x), starboard positive (+y).
  outline: Point[]
  bottom: number
  top: number
  windows: boolean
  wingX: number
  wingLength: number
  wingSpan: number
}

export interface BridgeShape {
  footprint: { w: number; h: number }
  country: Model['country']
  hull: Model['hull']
  rear: boolean
  grade: number
  mark: string
  height: number
  tiers: BridgeTier[]
  mast: 'pole' | 'tripod' | 'lattice' | 'tower'
  mastX: number
  radar: 'none' | 'yard' | 'panel' | 'twin' | 'bedstead'
  directorWidth: number
  directorX: number
  yardWidth: number
  openBridge: boolean
}

// Independent decks, from the weather deck to the director. Heights are
// fractions of mast height. Plans are normalized to the existing part kit.
// Reference photos and boundaries of the interpretation: docs/bridge-references.md.
type Plan = 'round' | 'box' | 'octagon' | 'faceted' | 'castle' | 'bulwark'
type Deck = [plan: Plan, top: number, stern: number, bow: number, beam: number, windows?: boolean, wingSpan?: number]
interface Profile {
  height: number
  mast: BridgeShape['mast']
  mastX: number
  director: number
  open: boolean
  decks: Deck[]
}

const profiles: Record<Model['country'], Record<Model['hull'], Profile>> = {
  jp: {
    // Fubuki: a raised wheelhouse over a narrow waist.
    dd: { height: .97, mast: 'tripod', mastX: -.32, director: .39, open: true, decks: [
      ['faceted', .16, -.47, .46, .73], ['octagon', .29, -.24, .31, .48, false, .98],
      ['faceted', .43, -.21, .41, .69, true],
    ] },
    // Takao: deep, forward-projecting command block and stepped observation decks.
    ca: { height: 1.02, mast: 'tripod', mastX: -.33, director: .56, open: false, decks: [
      ['bulwark', .19, -.48, .47, .83], ['faceted', .35, -.39, .40, .76, false, .98],
      ['faceted', .47, -.25, .45, .67, true], ['octagon', .56, -.19, .30, .46, false, .87],
      ['faceted', .65, -.16, .34, .57, true],
    ] },
    // Yamato: narrow shaft, projecting galleries, broad optical rangefinder.
    bb: { height: 1.04, mast: 'pole', mastX: -.298, director: .89, open: false, decks: [
      ['bulwark', .14, -.47, .47, .81], ['round', .25, -.34, .43, .59, false, .96],
      ['octagon', .42, -.22, .23, .43], ['faceted', .50, -.23, .32, .59, true, .92],
      ['octagon', .59, -.21, .22, .42, false, .72], ['round', .69, -.21, .29, .57, true],
    ] },
  },
  us: {
    // Fletcher: early rounded pilot house and the lower square-front wartime variant.
    dd: { height: .98, mast: 'pole', mastX: -.34, director: .33, open: true, decks: [
      ['round', .16, -.48, .46, .77], ['round', .30, -.22, .38, .60, false, .99],
      ['round', .46, -.19, .41, .69, true],
    ] },
    ca: { height: .96, mast: 'pole', mastX: -.26, director: .44, open: true, decks: [
      ['box', .15, -.48, .43, .83], ['round', .28, -.35, .46, .75, false, .96],
      ['round', .40, -.29, .36, .56, true], ['box', .49, -.24, .30, .48, false, .88],
      ['round', .57, -.12, .34, .53, true],
    ] },
    bb: { height: 1, mast: 'tower', mastX: -.21, director: .52, open: false, decks: [
      ['faceted', .12, -.47, .46, .82], ['round', .26, -.39, .43, .67, false, .98],
      ['round', .36, -.30, .44, .76, true], ['octagon', .52, -.33, .22, .39, false, .85],
      ['round', .61, -.28, .26, .50, true],
    ] },
  },
  uk: {
    dd: { height: .91, mast: 'tripod', mastX: -.32, director: .39, open: true, decks: [
      ['box', .15, -.45, .45, .71], ['castle', .29, -.24, .37, .64, true, 1],
      ['castle', .40, -.28, .4, .73],
    ] },
    ca: { height: .97, mast: 'tripod', mastX: -.33, director: .47, open: true, decks: [
      ['box', .15, -.47, .46, .86], ['castle', .30, -.39, .43, .72, true, 1],
      ['box', .42, -.20, .31, .52, false, .87], ['castle', .54, -.24, .38, .75, true],
    ] },
    bb: { height: .99, mast: 'pole', mastX: -.35, director: .54, open: true, decks: [
      ['box', .14, -.48, .46, .83], ['castle', .29, -.37, .39, .74, false, 1],
      ['box', .44, -.32, .36, .69, true], ['castle', .55, -.31, .40, .78, true, .98],
      ['box', .63, -.19, .23, .47],
    ] },
  },
  de: {
    dd: { height: .96, mast: 'pole', mastX: -.31, director: .48, open: true, decks: [
      ['bulwark', .17, -.47, .47, .78], ['octagon', .31, -.32, .38, .56, false, .96],
      ['faceted', .45, -.24, .37, .64, true],
    ] },
    ca: { height: 1, mast: 'tower', mastX: -.18, director: .69, open: false, decks: [
      ['octagon', .15, -.47, .46, .85], ['faceted', .29, -.39, .40, .68, true, 1],
      ['octagon', .48, -.31, .27, .40], ['faceted', .58, -.33, .31, .63, true, .86],
      ['octagon', .65, -.19, .22, .40],
    ] },
    bb: { height: 1.02, mast: 'tower', mastX: -.17, director: .85, open: false, decks: [
      ['bulwark', .14, -.48, .45, .81], ['round', .26, -.38, .47, .59, true, .98],
      ['octagon', .37, -.36, .28, .54, false, .91], ['octagon', .55, -.28, .19, .35],
      ['faceted', .64, -.31, .26, .56, true, .77],
    ] },
  },
}

// Starboard half outlines, stern to bow. The centreline is mirrored below.
const plans: Record<Plan, Point[]> = {
  round: [[0,.78],[.12,1],[.64,1],[.78,.92],[.9,.71],[.97,.38],[1,0]],
  box: [[0,.85],[.09,1],[.93,1],[1,.86]],
  octagon: [[0,.47],[.21,1],[.76,1],[1,.52]],
  faceted: [[0,.73],[.16,1],[.64,1],[.92,.72],[1,.31]],
  castle: [[0,.62],[.43,.62],[.43,1],[.89,1],[.89,.74],[1,.74]],
  bulwark: [[0,.5],[.22,.85],[.61,.85],[.68,1],[.84,1],[1,.42]],
}

function buildShape(model: Model, grade: number, mark: string, last: number, starter = false): BridgeShape {
  const { country, hull } = model
  const profile = profiles[country][hull]
  const rear = model.position === 'rear'
  const refit = (grade - 1) / Math.max(1, last - 1)
  const stage = starter || refit < 1 / 3 ? 0 : refit < 2 / 3 ? 1 : 2
  const [w, h] = model.deckSizes[stage]
  const square = country === 'us' && hull === 'dd' && refit >= .5
  // Aft stations have a shorter deckhouse and a separate lookout platform.
  const decks = rear ? profile.decks.filter((_, i, all) => i === 0 || i >= all.length - (hull === 'dd' ? 1 : 2)) : profile.decks
  const tiers: BridgeTier[] = []
  decks.forEach(([plan, top, stern, bow, beam, windows, span], index) => {
    const upper = index === decks.length - 1
    // Long bases leave a walk around a narrower forward wheelhouse. Wide
    // platforms carry a transverse lookout deck instead of a stretched tower.
    const broad = w > h
    const setback = index === 0 ? 0 : broad ? .035 : h > w ? .085 : .055
    const length = (bow - stern) * (1 - setback)
    const x0 = stern + setback - .018 * refit
    const halfWidth = beam * (.46 + .06 * refit) * (index && broad ? .87 : 1)
    const profilePlan = square && index ? 'box' : plan
    const outline: Point[] = plans[profilePlan].map(([x, y]) =>
      [x0 + x * length, y * halfWidth])
    outline.push(...outline.filter(([, y]) => y > 0).reverse().map(([x, y]): Point => [x, -y]))
    const wingSpan = rear && !index ? .94 : span ?? 0
    tiers.push({
      outline, bottom: tiers.at(-1)?.top ?? 0,
      top: top * (square ? .89 : 1) * (.96 + .06 * refit),
      windows: !!windows || (rear && upper),
      wingSpan, wingLength: length * (country === 'uk' || broad ? .54 : .32 + .11 * refit),
      wingX: x0 + length * (country === 'uk' ? .65 : .48 + .12 * refit),
    })
  })
  const radar = grade === 1 ? 'none' : refit < .34 ? 'yard' :
    country === 'jp' && refit > .7 ? 'twin' : refit > .66 ? 'bedstead' : 'panel'
  return {
    country, hull, rear, grade, mark: bridgeMark(mark), footprint: { w, h }, tiers,
    height: profile.height * (.95 + .11 * refit) * (rear ? .70 : 1) * (square ? .94 : 1),
    mast: rear ? 'pole' : country === 'uk' && refit > .6 ? 'lattice' : profile.mast,
    mastX: profile.mastX * (rear ? .82 : 1), radar,
    directorWidth: profile.director * (.91 + .18 * refit) * (rear ? .82 : 1),
    directorX: hull === 'dd' ? .12 : .06,
    yardWidth: (.56 + .26 * refit) * (rear ? .74 : 1),
    openBridge: profile.open || rear,
  }
}

const shapes = new Map<string, BridgeShape>()
for (const model of bridgeModels) {
  const levels = equipmentSeries(model.partId)
  levels.forEach(({ id, mark }, index) => shapes.set(id, buildShape(model, index + 1, mark, levels.length)))
  // The original hull kits represent Fubuki, Takao and Yamato. Keep their IDs
  // and the existing battleship signal rigging attachment at kit height 2.112.
  if (model.position === 'front' && model.country === 'jp') {
    const starter = buildShape(model, model.hull === 'bb' ? levels.length : 1, '', levels.length, true)
    shapes.set('part.bridge.' + model.hull, { ...starter, height: 1 })
  }
}

export function bridgeShape(partId: string): BridgeShape | undefined {
  return shapes.get(partId.replace(/\.aa$/, ''))
}
