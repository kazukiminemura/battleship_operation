import { expect, it } from 'vitest'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { enemyClasses, enemyFormation, enemyGrade, enemyLabel } from '../../src/game/data/enemy-formation'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import { isShip } from '../../src/game/simulation/types'

it('deploys all 14 classes at their debut and rotates every grade without adding patrol slots', () => {
  const seen = new Map<string, Set<string>>()
  expect(enemyClasses).toHaveLength(14)
  expect(STATIC_DATA.stages).toHaveLength(60)
  for (const stage of STATIC_DATA.stages) {
    const n = stage.stage
    const state = createInitialState('destroyer', n)
    const enemies = [...state.entities.values()].filter(isShip).filter(s => s.team === 'enemy')
    expect(state.entities.has(FLAGSHIP_ID)).toBe(Boolean(stage.boss))
    const patrols = enemies.filter(s => s.id !== FLAGSHIP_ID)
    expect(patrols).toHaveLength([0, 5, 3, 5][n] ?? stage.destroyers + stage.cruisers)
    for (const { templateId, count } of enemyFormation(stage)) {
      expect(patrols.filter(s => s.templateId === templateId)).toHaveLength(count)
    }
    for (const { templateId, debut, label, template } of enemyClasses) {
      const ship = patrols.find(s => s.templateId === templateId)
      if (n === debut) expect(ship, label).toBeDefined()
      if (!ship) continue
      expect(n).toBeGreaterThanOrEqual(debut)
      expect(ship.weapons.some(w => w.ammo > 0)).toBe(true)
      const grade = enemyGrade(n, templateId)
      expect(enemyLabel(n, templateId)).toBe(`${label} ${grade}`)
      const tier = ['原型', 'II型', 'III型'].indexOf(grade)
      expect(ship.armor).toBe(template.armor + tier * 2)
      expect(ship.detectionRange).toBe(Math.round(template.detectionRange * (1 + tier * .05)))
      const grades = seen.get(templateId) ?? new Set<string>()
      grades.add(grade)
      seen.set(templateId, grades)
    }
  }
  expect(seen.size).toBe(14)
  for (const [id, grades] of seen) expect([...grades], id).toEqual(['原型', 'II型', 'III型'])
})

it('keeps the grade after campaign refits, including the missile cruiser radar upgrade', () => {
  for (const [stage, grade, range] of [[11, 'II型', 3360], [31, 'III型', 3520]] as const) {
    const state = outfitFleet(createInitialState('destroyer', stage), { ...initialProgress(), stage, unlocked: stage })
    const cruiser = state.entities.get('ship.enemy.cruiser.01')
    if (cruiser?.kind !== 'ship') throw new Error('missing cruiser')
    expect(enemyGrade(stage, cruiser.templateId)).toBe(grade)
    expect(cruiser.detectionRange).toBe(range)
  }
})
