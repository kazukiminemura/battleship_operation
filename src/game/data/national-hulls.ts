import rows from './national-hulls.json'
import type { HullCatalogEntry } from './hull-catalog'
import type { PlayerShipType } from './masterdata'

const nations = {
  jp: { country: '日本型', speed: 1.08, armor: 0, hp: 1, turn: 1 },
  us: { country: '米国型', speed: 1, armor: 0, hp: 1.1, turn: 1 },
  uk: { country: '英国型', speed: 1, armor: 0, hp: 1, turn: 1.12 },
  de: { country: 'ドイツ型', speed: 1, armor: 5, hp: 1, turn: 1 },
}
const classes: Record<string, PlayerShipType> = {
  駆逐艦: 'destroyer', 巡洋艦: 'cruiser', 戦艦: 'battleship', 航空戦艦: 'battleship',
  空母: 'cruiser', 潜水艦: 'cruiser', 潜水空母: 'cruiser',
}
const priceBase = { destroyer: 200, cruiser: 350, battleship: 600 }
const idFor = (id: string) => 'hull.national.' + id
const round = (n: number, scale: number) => Math.round(n * scale) / scale

export function nationalHulls(standard: HullCatalogEntry[]) {
  return rows.map(row => {
    const shipType = classes[row.family]!
    const base = standard.find(h => h.shipType === shipType)!
    const nation = nations[row.id.slice(0, 2) as keyof typeof nations]
    // Keep even the largest hull below a final research tier while preserving price differences.
    const cost = 50 * Math.round((priceBase[shipType] + Math.cbrt(row.price) * 11 + row.hp * .2) / 50)
    const speed = row.family.includes('潜水') ? .91 : row.family.includes('空母') ? .95 : 1
    const protection = row.family.includes('潜水') ? .64 : row.family.includes('空母') ? .78 : 1
    return {
      ...base, name: row.name, className: nation.country + '・' + row.family,
      templateId: idFor(row.id), minStage: Infinity,
      hp: Math.round((base.hp * .65 + row.hp * .55) * nation.hp),
      armor: Math.round(base.armor * protection + nation.armor + row.weight / 2500),
      maxSpeed: round(base.maxSpeed * nation.speed * speed * (1.15 - row.weight / 175000), 100),
      turnRate: round(base.turnRate * nation.turn * (1.35 - row.turn * .07), 10000),
      national: { country: nation.country, family: row.family, cost,
        requires: row.requires ? idFor(row.requires) : null },
    }
  })
}

// Keep enough room for the class's standard batteries on the smallest designs.
export function nationalSizes(bases: Record<string, { lengthM: number; beamM: number; maxWeight: number }>) {
  const baseIds = { destroyer: 'hull.destroyer.basic', cruiser: 'hull.cruiser.player', battleship: 'hull.battleship.basic' }
  const reference = { destroyer: 110, cruiser: 126, battleship: 144 }
  return Object.fromEntries(rows.map(row => {
    const type = classes[row.family]!
    const base = bases[baseIds[type]]!
    const lengthRatio = Math.max(0, row.length / reference[type] - 1)
    const size = Math.min(.35, lengthRatio * .65 + row.weight / 390000)
    const wide = row.name.includes('双胴') ? .16 : row.family.includes('空母') ? .08 : 0
    return [idFor(row.id), {
      lengthM: Math.round(base.lengthM * (1 + size)),
      beamM: round(base.beamM * (1 + size * .7 + wide), 10),
      maxWeight: Math.round((base.maxWeight * .88 + row.weight * .56) / 50) * 50,
    }]
  }))
}
