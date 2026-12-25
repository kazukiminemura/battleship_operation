// Keep the existing part ID at its original mark so saved designs retain their stats.
const series = new Map<string, { id: string; mark: string }[]>()
const suffixes = new Map([['α', 'alpha'], ['β', 'beta'], ['γ', 'gamma'], ['δ', 'delta']])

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

function bridge(
  hull: 'dd' | 'ca' | 'bb', position: 'front' | 'rear', country: 'jp' | 'us' | 'uk' | 'de',
  lastNumber: number, letters: string, footprint: [width: number, length: number],
  weight: number, cost: number, command: number, aaControl = 0,
) {
  const partId = `part.bridge.${hull}.${position}.${country}`
  register(partId, lastNumber, letters)
  return { partId, hull, position, country, footprint, weight, cost, command, aaControl }
}

// Marks follow the national series. Dimensions, tonnage and ratings are game balance.
export const bridgeModels = [
  // Hull, position, country, last number, suffixes, [beam, length], tonnes, cost, command, AA control.
  bridge('dd', 'front', 'jp', 5, 'αβγ', [3, 3], 210, 520, 1, 1),
  bridge('dd', 'front', 'us', 6, 'αβ', [3, 3], 235, 580, 1, 2),
  bridge('dd', 'front', 'uk', 4, 'αβ', [2, 3], 190, 490, 1),
  bridge('dd', 'front', 'de', 5, 'α', [3, 3], 225, 560, 2),
  bridge('ca', 'front', 'jp', 6, 'αβ', [4, 4], 495, 920, 2, 1),
  bridge('ca', 'front', 'us', 6, 'αβγδ', [4, 4], 600, 1080, 2, 3),
  bridge('ca', 'front', 'uk', 5, 'αβγ', [4, 4], 560, 980, 2, 2),
  bridge('ca', 'front', 'de', 5, 'α', [3, 4], 590, 1060, 3, 1),
  bridge('bb', 'front', 'jp', 7, 'αβγδ', [5, 5], 980, 1600, 3, 2),
  bridge('bb', 'front', 'us', 6, 'αβ', [5, 4], 940, 1550, 3, 3),
  bridge('bb', 'front', 'uk', 4, 'αβ', [4, 4], 890, 1480, 2, 1),
  bridge('bb', 'front', 'de', 5, 'α', [5, 5], 1080, 1760, 4, 2),

  bridge('dd', 'rear', 'jp', 5, 'αβγ', [2, 2], 185, 480, 1),
  bridge('dd', 'rear', 'us', 5, 'αβ', [3, 2], 170, 460, 1),
  bridge('dd', 'rear', 'uk', 4, 'α', [3, 2], 205, 520, 1, 2),
  bridge('dd', 'rear', 'de', 4, 'αβ', [3, 2], 215, 550, 2, 1),
  bridge('ca', 'rear', 'jp', 5, 'αβ', [4, 3], 395, 760, 1),
  bridge('ca', 'rear', 'us', 6, 'αβγ', [4, 3], 500, 940, 1, 3),
  bridge('ca', 'rear', 'uk', 5, 'αβ', [3, 3], 465, 880, 2),
  bridge('ca', 'rear', 'de', 5, 'α', [4, 3], 430, 820, 1, 1),
  bridge('bb', 'rear', 'jp', 7, 'αβγ', [4, 5], 650, 1100, 2),
  bridge('bb', 'rear', 'us', 6, 'α', [5, 4], 805, 1340, 2, 3),
  bridge('bb', 'rear', 'uk', 4, 'αβ', [4, 4], 720, 1200, 2, 1),
  bridge('bb', 'rear', 'de', 5, 'α', [5, 4], 850, 1420, 3, 1),
]

export const bridgeSeries: readonly string[] = bridgeModels.map(model => model.partId)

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
