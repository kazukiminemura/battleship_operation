// Keep the existing part ID at its original mark so saved designs retain their stats.
const series = new Map<string, { id: string; mark: string }[]>()
const suffixes = new Map([['α', 'alpha'], ['β', 'beta'], ['γ', 'gamma'], ['δ', 'delta'], ['ε', 'epsilon'], ['ζ', 'zeta']])

function register(partId: string, lastNumber: number, letters: string, original = '1') {
  const marks = [...Array.from({ length: lastNumber }, (_, i) => String(i + 1)), ...letters]
  const stem = partId.replace(/\.gamma$/, '')
  series.set(partId, marks.map(mark => ({
    id: mark === original ? partId : stem + '.mk' + (suffixes.get(mark) ?? mark),
    mark,
  })))
}

export const modelNumerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

// Keep the saved IDs and prerequisite marks independent of their display names.
export function bridgeMark(mark: string) {
  return modelNumerals[Number(mark) - 1] ?? mark
}

// Whole deck cells, beam by length. Odd dimensions put the pivot on the
// centreline. Early, intermediate and late fits share a hull but not a deck plan.
type DeckSize = [beam: number, length: number]

function bridge(
  hull: 'dd' | 'ca' | 'bb', position: 'front' | 'rear', country: 'jp' | 'us' | 'uk' | 'de',
  lastNumber: number, letters: string, deckSizes: [DeckSize, DeckSize, DeckSize],
  weight: number, cost: number, command: number, aaControl = 0,
) {
  const partId = `part.bridge.${hull}.${position}.${country}`
  register(partId, lastNumber, letters)
  return { partId, hull, position, country, deckSizes, weight, cost, command, aaControl }
}

// Marks follow the national series. Dimensions, tonnage and ratings are game balance.
export const bridgeModels = [
  // Hull, position, country, last number, suffixes, wartime deck sizes, tonnes, cost, command, AA control.
  bridge('dd', 'front', 'jp', 5, 'αβγ', [[5, 7], [7, 7], [7, 9]], 210, 520, 1, 1),
  bridge('dd', 'front', 'us', 6, 'αβ', [[5, 7], [7, 7], [7, 5]], 235, 580, 1, 2),
  bridge('dd', 'front', 'uk', 4, 'αβ', [[7, 5], [7, 7], [7, 7]], 190, 490, 1),
  bridge('dd', 'front', 'de', 5, 'α', [[5, 5], [5, 7], [7, 7]], 225, 560, 2),
  bridge('ca', 'front', 'jp', 6, 'αβ', [[9, 11], [11, 11], [11, 13]], 495, 920, 2, 1),
  bridge('ca', 'front', 'us', 6, 'αβγδ', [[9, 9], [9, 11], [11, 11]], 600, 1080, 2, 3),
  bridge('ca', 'front', 'uk', 5, 'αβγ', [[11, 9], [11, 11], [11, 11]], 560, 980, 2, 2),
  bridge('ca', 'front', 'de', 5, 'α', [[7, 11], [9, 11], [9, 13]], 590, 1060, 3, 1),
  bridge('bb', 'front', 'jp', 7, 'αβγδ', [[13, 15], [15, 17], [15, 19]], 980, 1600, 3, 2),
  bridge('bb', 'front', 'us', 6, 'αβ', [[13, 13], [13, 15], [15, 17]], 940, 1550, 3, 3),
  bridge('bb', 'front', 'uk', 4, 'αβ', [[15, 13], [17, 13], [17, 15]], 890, 1480, 2, 1),
  bridge('bb', 'front', 'de', 5, 'α', [[11, 15], [13, 15], [13, 17]], 1080, 1760, 4, 2),

  bridge('dd', 'rear', 'jp', 5, 'αβγ', [[3, 5], [5, 5], [5, 7]], 185, 480, 1),
  bridge('dd', 'rear', 'us', 5, 'αβ', [[5, 3], [5, 5], [5, 5]], 170, 460, 1),
  bridge('dd', 'rear', 'uk', 4, 'α', [[5, 5], [7, 5], [7, 5]], 205, 520, 1, 2),
  bridge('dd', 'rear', 'de', 4, 'αβ', [[3, 3], [3, 5], [5, 5]], 215, 550, 2, 1),
  bridge('ca', 'rear', 'jp', 5, 'αβ', [[7, 7], [7, 9], [9, 9]], 395, 760, 1),
  bridge('ca', 'rear', 'us', 6, 'αβγ', [[5, 7], [7, 7], [7, 9]], 500, 940, 1, 3),
  bridge('ca', 'rear', 'uk', 5, 'αβ', [[9, 5], [9, 7], [9, 7]], 465, 880, 2),
  bridge('ca', 'rear', 'de', 5, 'α', [[5, 9], [7, 9], [7, 11]], 430, 820, 1, 1),
  bridge('bb', 'rear', 'jp', 7, 'αβγ', [[9, 11], [11, 11], [11, 13]], 650, 1100, 2),
  bridge('bb', 'rear', 'us', 6, 'α', [[9, 9], [9, 11], [11, 11]], 805, 1340, 2, 3),
  bridge('bb', 'rear', 'uk', 4, 'αβ', [[11, 7], [11, 9], [13, 9]], 720, 1200, 2, 1),
  bridge('bb', 'rear', 'de', 5, 'α', [[7, 11], [9, 11], [9, 13]], 850, 1420, 3, 1),
]

export const bridgeSeries: readonly string[] = bridgeModels.map(model => model.partId)

export const starterSensors = ['part.aux.acoustic', 'part.aux.radar']
for (const id of starterSensors) register(id, 6, 'αβ')
register('part.aux.gravity-field', 6, 'αβγ')
register('part.aux.mystery', 0, 'αβγδεζ', 'α')
register('part.aux.mystery-drive', 2, '')
register('part.aux.bargain', 2, '')
register('part.aux.aegis-basic', 3, '')
register('part.aux.em-barrier', 6, 'αβ', '3')
register('part.aux.radio-jammer', 6, 'αβ', '6')
register('part.aux.damage-control', 6, 'αβ', '6')
register('part.aux.flood-control', 6, 'αβ', '6')
register('part.aux.radio-sight', 6, 'αβγ', '6')
register('part.aux.fire-delay', 6, 'αβγ', 'γ')
register('part.aux.autoload.gamma', 6, 'αβγ', 'γ')
register('part.aux.sonar', 6, 'αβγ')
register('part.aux.convergence', 6, 'αβγ', 'γ')

export function equipmentSeries(partId: string): readonly { id: string; mark: string }[] {
  return series.get(partId) ?? []
}
