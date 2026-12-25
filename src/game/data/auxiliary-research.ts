import { equipmentSeries } from './equipment-series'

// Each column has its own first model and then advances one mark at a time.
export const auxiliaryGroups = [
  { name: '探知・射撃', branches: ['radio-sight', 'sonar', 'fire-delay', 'convergence', 'autoload.gamma'] },
  { name: '応急・防御', branches: ['damage-control', 'flood-control', 'radio-jammer', 'em-barrier'] },
  { name: '給弾・装填', branches: ['ammo-magazine', 'burst-control', 'auto-loader', 'infinite-loader'] },
  { name: '索敵・照準', branches: ['fantasy-radar', 'satellite-vision', 'perfect-aim', 'gravity-stabilizer'] },
  { name: '操艦・特殊', branches: ['steering', 'thruster', 'optical-camo', 'aegis'] },
]

const gates = new Map<string, string>()
for (const [group, gate] of [[0, 'systems-1.2@1'], [1, 'systems-1.3@1']] as const) {
  for (const key of auxiliaryGroups[group]!.branches) gates.set(key, gate)
}
for (const [key, parent] of Object.entries({
  'ammo-magazine': 'autoload.gamma', 'burst-control': 'fire-delay',
  'auto-loader': 'ammo-magazine', 'infinite-loader': 'auto-loader',
  'fantasy-radar': 'sonar', 'satellite-vision': 'fantasy-radar',
  'perfect-aim': 'radio-sight', 'gravity-stabilizer': 'convergence',
  steering: 'damage-control', thruster: 'flood-control',
  'optical-camo': 'radio-jammer', aegis: 'em-barrier',
})) {
  const id = 'part.aux.' + parent
  gates.set(key, equipmentSeries(id)[0]?.id ?? id)
}

export function auxiliaryRequirement(base: string) {
  const gate = gates.get(base.slice('part.aux.'.length))
  if (!gate) throw new Error('Missing auxiliary prerequisite for ' + base)
  return gate
}
