import { equipmentSeries, starterSensors } from './equipment-series'

// Each column has its own first model and then advances one mark at a time.
export const auxiliaryGroups = [
  { name: '探知・射撃', branches: ['acoustic', 'radar', 'radio-sight', 'sonar', 'fire-delay'] },
  { name: '応急・防御', branches: ['damage-control', 'flood-control', 'radio-jammer', 'em-barrier', 'gravity-field'] },
  { name: '火力強化', branches: ['autoload.gamma', 'convergence', 'aegis-basic'] },
  { name: '給弾・装填', branches: ['ammo-magazine', 'burst-control', 'explosive', 'infinite-loader'] },
  { name: '索敵・照準', branches: ['satellite-vision', 'fire-director', 'optical-camo', 'aegis'] },
  { name: '操艦・特殊', branches: ['steering', 'thruster', 'acceleration', 'charm', 'surprise'] },
  { name: '謎の装置', branches: ['mystery', 'mystery-drive', 'bargain'] },
  { name: '特殊効果', branches: ['fake-results', 'drain', 'fantasy-radar', 'perfect-aim', 'gravity-stabilizer', 'auto-loader'] },
]

export function auxiliaryDifficulty(key: string, mark: string) {
  if (key === 'em-barrier') return [8, 9, 10, 9, 9, 10][Number(mark) - 1] ?? 10
  if (['acoustic', 'radar', 'radio-sight', 'fire-delay', 'autoload.gamma', 'radio-jammer', 'damage-control', 'flood-control'].includes(key)) {
    return mark === 'γ' ? 10 : Number(mark) || 6
  }
  return 10
}

// Preserve the original branch structure for prices and purchases made under the old rules.
const gates = new Map<string, string>()
for (const key of ['radio-sight', 'sonar', 'fire-delay', 'convergence', 'autoload.gamma']) gates.set(key, 'systems-1.2@1')
for (const key of ['damage-control', 'flood-control', 'radio-jammer', 'em-barrier']) gates.set(key, 'systems-1.3@1')
for (const [key, parent] of Object.entries({
  'gravity-field': 'em-barrier', 'aegis-basic': 'radar', 'fire-director': 'radio-sight',
  mystery: 'gravity-field', 'mystery-drive': 'mystery', bargain: 'mystery',
  charm: 'damage-control', surprise: 'charm', 'fake-results': 'bargain', drain: 'radio-jammer',
  acceleration: 'steering', explosive: 'fire-delay',
  'ammo-magazine': 'autoload.gamma', 'burst-control': 'fire-delay',
  'auto-loader': 'ammo-magazine', 'infinite-loader': 'auto-loader',
  'fantasy-radar': 'sonar', 'satellite-vision': 'fantasy-radar',
  'perfect-aim': 'radio-sight', 'gravity-stabilizer': 'convergence',
  steering: 'damage-control', thruster: 'flood-control',
  'optical-camo': 'radio-jammer', aegis: 'em-barrier',
})) {
  const id = 'part.aux.' + parent
  gates.set(key, id)
}

function parentBranch(base: string) {
  if (starterSensors.includes(base)) return null
  const gate = gates.get(base.slice('part.aux.'.length))
  if (!gate) throw new Error('Missing auxiliary prerequisite for ' + base)
  return gate
}

// The last model can have an unsuffixed ID (e.g. fire-delay is already γ).
const finalModel = (key: string) => equipmentSeries('part.aux.' + key).at(-1)!.id
export const auxiliaryMilestones: ReadonlyMap<string, readonly string[]> = new Map([
  ['part.aux.sonar', starterSensors.map(id => equipmentSeries(id).find(m => m.mark === '5')!.id)],
  ['part.aux.aegis-basic', [finalModel('radar')]],
  ['part.aux.fire-director', [finalModel('radio-sight')]],
  ['part.aux.perfect-aim', [finalModel('radio-sight')]],
  ['part.aux.burst-control', [finalModel('fire-delay')]],
  ['part.aux.explosive', [finalModel('fire-delay')]],
  ['part.aux.fantasy-radar', [finalModel('sonar')]],
])

// Price each generation independently of the part ID used for its first model.
export function auxiliaryEntry(base: string): { gate: string | null; cost: number } {
  const parent = parentBranch(base)
  if (!parent) return { gate: null, cost: 0 }
  if (parent.startsWith('systems-')) return { gate: parent, cost: parent === 'systems-1.2@1' ? 80 : 100 }
  const previous = parentBranch(parent)
  return {
    gate: equipmentSeries(parent)[0]?.id ?? parent,
    cost: !previous || previous.startsWith('systems-') ? 160 : auxiliaryEntry(parent).cost + 80,
  }
}
