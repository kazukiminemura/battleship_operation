import { expect, it } from 'vitest'
import { newCareer } from '../../src/game/campaign/career'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { createInitialState, STATIC_DATA } from '../../src/game/data/masterdata'
import { FLAGSHIP_ID } from '../../src/game/simulation/mission'
import type { CombatState } from '../../src/game/simulation/types'

function ship(s: CombatState, id: string) {
  const entity = s.entities.get(id)
  if (entity?.kind !== 'ship') throw new Error(id)
  return entity
}

const destroyer = 'ship.enemy.destroyer.01'
it('eases the opening patrol without changing the shared template or second lap', () => {
  const base = createInitialState()
  const p = initialProgress()
  const standard = ship(base, destroyer)
  const first = ship(outfitFleet(base, p), destroyer)
  const second = ship(outfitFleet(createInitialState('destroyer', 2), { ...p, stage: 2, unlocked: 2 }), destroyer)
  expect(first.hp).toBeLessThan(second.hp)
  expect(second.hp).toBeLessThan(standard.hp)
  expect(first.weapons[0]!.reloadRate).toBeLessThan(second.weapons[0]!.reloadRate!)
  expect(standard.weapons[0]!.reloadRate).toBeUndefined()
  expect(ship(outfitFleet(base, { ...p, laps: 1 }), destroyer).hp).toBe(Math.round(standard.hp * 1.2))
})

it('arms the heavy patrols, preserves escorts and stacks elite firepower', () => {
  for (const { stage } of STATIC_DATA.stages) {
    const base = createInitialState('cruiser', stage)
    const fleet = outfitFleet(base, { ...initialProgress(), stage, unlocked: stage, escorts: ['guard'],
      career: { ...newCareer(), difficulty: 'elite' } })
    expect(ship(fleet, 'ship.escort.1').weapons[0]!.damageRate).toBeUndefined()
    for (const e of fleet.entities.values()) {
      if (e.kind !== 'ship' || e.team !== 'enemy') continue
      expect(e.hp).toBe(e.maxHp)
      for (const w of e.weapons) {
        const heavy = w.id === 'weapon.gun.203mm.patrol'
        const shell = heavy && stage >= 21 ? (stage >= 31 ? 1.7 : 1.45) : 1
        expect(w.damageRate).toBeCloseTo(1.25 * shell)
      }
      if (e.templateId === 'hull.cruiser.basic') {
        expect(e.weapons[0]!.id).toBe(stage >= 11 && stage !== 20 ? 'weapon.gun.203mm.patrol' : 'weapon.gun.152mm.twin')
      }
    }
  }
})

it('ramps up the nine flagships and keeps the six superweapon encounters distinct', () => {
  function hp(stage: number) {
    const fleet = outfitFleet(createInitialState('battleship', stage), { ...initialProgress(), stage, unlocked: stage })
    return ship(fleet, FLAGSHIP_ID).maxHp
  }
  expect(hp(10)).toBeLessThan(hp(20))
  expect(hp(20)).toBeLessThan(hp(30))
  for (const stage of [40, 50, 60]) expect(hp(stage)).toBeGreaterThan(hp(stage - 10))
  for (let i = 21; i < 30; i++) expect(hp(i)).toBeLessThan(hp(i + 1))
})
