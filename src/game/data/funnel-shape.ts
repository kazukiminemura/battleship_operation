import { modelNumerals } from './equipment-series'

export const funnelCountries = { jp: '日本', us: '米国', uk: '英国', de: 'ドイツ' }
type Country = keyof typeof funnelCountries
type Size = 'small' | 'large'
type Point = [number, number]
type Deck = [width: number, length: number]

export interface FunnelShape {
  country: Country
  size: Size
  grade: number
  footprint: { w: number; h: number }
  height: number
  rings: { y: number; outline: Point[] }[]
  bandHeights: number[]
  cap: 'straight' | 'hood' | 'lip' | 'cowl'
  pipes: number
  dividers: number
}

interface Profile {
  decks: [Deck, Deck, Deck]
  height: number
  rake: number
  exponent: number
  cap: FunnelShape['cap']
  pipes: number
}

// A single uptake per part, in early / middle / late deck envelopes.
// See docs/funnel-references.md for the wartime silhouettes.
const profiles: Record<Country, Record<Size, Profile>> = {
  jp: {
    small: { decks: [[3,3],[5,5],[5,7]], height: 1.82, rake: .22, exponent: .92, cap: 'lip', pipes: 2 },
    large: { decks: [[7,9],[7,11],[9,13]], height: 1.41, rake: .29, exponent: .75, cap: 'hood', pipes: 3 },
  },
  us: {
    small: { decks: [[3,3],[3,5],[5,5]], height: 1.98, rake: .07, exponent: 1, cap: 'straight', pipes: 2 },
    large: { decks: [[7,7],[9,9],[9,11]], height: 1.70, rake: .06, exponent: .60, cap: 'lip', pipes: 2 },
  },
  uk: {
    small: { decks: [[3,5],[5,5],[5,5]], height: 1.36, rake: .11, exponent: .71, cap: 'straight', pipes: 1 },
    large: { decks: [[9,7],[9,9],[11,9]], height: 1.6, rake: .025, exponent: .55, cap: 'straight', pipes: 2 },
  },
  de: {
    small: { decks: [[5,5],[5,7],[5,7]], height: 1.57, rake: .16, exponent: .80, cap: 'cowl', pipes: 1 },
    large: { decks: [[7,9],[9,11],[11,11]], height: 1.52, rake: .12, exponent: .82, cap: 'cowl', pipes: 2 },
  },
}

export function funnelPartId(country: Country, size: Size, grade: number) {
  // The original unqualified IDs remain the Japanese branch in old saves.
  return 'part.funnel.' + size + (country === 'jp' ? '' : '.' + country) + (grade === 1 ? '' : '.' + grade)
}

function buildFunnel(country: Country, size: Size, grade: number): FunnelShape {
  const profile = profiles[country][size]
  const [w, h] = profile.decks[grade <= 2 ? 0 : grade <= 5 ? 1 : 2]
  const refit = (grade - 1) / (modelNumerals.length - 1)
  const rake = profile.rake * (.9 + .2 * refit)
  const trunk = country === 'jp' && size === 'large'
  const power = (v: number) => Math.sign(v) * Math.abs(v) ** profile.exponent
  // +X is forward. Cross sections retain vertex order from base to rim.
  function ring(y: number, reach: number, breadth: number, shift = 0) {
    const x = rake * (.5 - y) + shift
    const radius = (.45 - rake / 2) * reach
    const outline = Array.from({ length: 24 }, (_, i): Point => {
      const angle = i * Math.PI / 12
      return [x + radius * power(Math.cos(angle)), breadth * power(Math.sin(angle))]
    })
    return { y, outline }
  }
  const cap = profile.cap
  const shoulder = .87 - .04 * refit
  const barrel = .92 - (trunk ? .16 : .02) * refit
  const width = .34 + .035 * refit
  const rings = [
    ring(0, 1, .395),
    ring(trunk ? .39 : .16, trunk ? .82 : .95, width),
    ring(shoulder, barrel, width),
    ring(shoulder + .035, cap === 'straight' ? barrel : 1, width + .023),
    cap === 'cowl' ? ring(1, .66, width * .84, -.085)
      : cap === 'hood' ? ring(1, .73, width * .88, -.045)
      : ring(1, cap === 'lip' ? .99 : barrel, width + .01),
  ]
  return {
    country, size, grade, footprint: { w, h }, rings, cap,
    height: profile.height * (.97 + .06 * refit),
    pipes: Math.min(3, profile.pipes + Number(grade >= 5)),
    dividers: Number(size === 'large') + Number(grade >= 4),
    bandHeights: grade <= 2 ? [.24, .72] : grade <= 5 ? [.21, .48, .75] : [.19, .39, .59, .79],
  }
}

const shapes = new Map<string, FunnelShape>()
for (const country of Object.keys(profiles) as Country[]) {
  for (const size of ['small', 'large'] as const) {
    modelNumerals.forEach((_, i) => shapes.set(funnelPartId(country, size, i + 1), buildFunnel(country, size, i + 1)))
  }
}

export function funnelShape(partId: string) {
  return shapes.get(partId.replace(/\.aa$/, ''))
}
