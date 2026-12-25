import { bores, gunSizes, lengths } from './gun-sizes'

// The diameter and length tracks share the first short gun. Each pair unlocks a mount.
const boreCosts = [150, 150, 200, 250, 300, 350, 400, 500, 600, 800, 1000, 1200]
const lengthCosts = [150, 150, 200, 250, 350, 500, 700, 1000, 1500]
const boreId = (index: number) => 'artillery-' + [1, 2, 3, 5][Math.floor(index / 3)] + '.' + (index % 3 + 1)
const lengthId = (index: number) => 'artillery-4.' + index
const boreLevel = (index: number) => boreId(index) + '@bore'
export const firstGun = boreLevel(0)
const lengthLevel = (index: number) => index ? lengthId(index) + '@length' : firstGun

export const gunConditions = new Map<string, { bore: string; length: string }>()
const byLength = lengths.map((): string[] => [])
function mount(key: string, bore: number, length: number) {
  const part = 'part.weapon.weapon.gun.' + key
  gunConditions.set(part, { bore: boreLevel(bore), length: lengthLevel(length) })
  byLength[length]!.push(part)
}

for (const { key, bore, step } of gunSizes()) mount(key, bore, step)
for (const key of ['68lb', '90lb', '110lb']) mount(key, 0, 0)
mount('127mm.ap', 0, 2)
mount('152mm.twin', 2, 5)
mount('203mm', 3, 5)
mount('406mm.twin', 6, 3)
mount('406mm.he', 6, 3)
mount('460mm', 7, 3)
mount('1000mm.hyper', 11, 1)

// Map old unlocks to both tracks, including the preceding steps of each.
export function gunRewards(projectId: string, old: { id: string; legacy: string[]; partIds: string[] }[]) {
  const barrel = projectId === 'artillery-4'
  const steps = barrel ? lengths.slice(1).map((_, i) => i + 1)
    : bores.map((_, i) => i).filter(i => boreId(i).startsWith(projectId + '.'))
  return steps.map(i => {
    const id = barrel ? lengthId(i) : boreId(i)
    const cost = barrel ? lengthCosts[i]! : boreCosts[i]!
    const sizes = bores[i]!
    const name = barrel ? lengths[i] + '口径' :
      [...new Set([sizes[0]!, sizes.at(-1)!])].map(mm => mm / 10).join('〜') + 'cm砲'
    const partIds = barrel ? byLength[i]! : byLength[0]!.filter(part => gunConditions.get(part)!.bore === boreLevel(i))
    const higher = new Set(barrel ? lengths.map((_, n) => lengthLevel(n)).slice(i) : bores.map((_, n) => boreLevel(n)).slice(i))
    const legacy = old.filter(level => level.partIds.some(part => {
      const condition = gunConditions.get(part)!
      return higher.has(barrel ? condition.length : condition.bore)
    })).flatMap(level => [level.id, ...level.legacy])
    // Each diameter family forks at its second step. The third is optional.
    const priorBore = i % 3 === 0 ? i - 2 : i - 1
    const level = {
      id: barrel ? lengthLevel(i) : boreLevel(i), cost, mark: name, partIds,
      requires: barrel ? lengthLevel(i - 1) : i ? boreLevel(priorBore) : null,
      legacy: [...new Set(legacy)],
    }
    return { id, projectId, name, cost, levels: [level], partIds }
  })
}
