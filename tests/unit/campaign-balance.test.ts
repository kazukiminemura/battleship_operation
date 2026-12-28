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
  const boat = 'ship.enemy.boat.01'
  const base = createInitialState()
  const p = initialProgress()
  const standard = ship(base, boat)
  const first = ship(outfitFleet(base, p), boat)
  const second = ship(outfitFleet(createInitialState('destroyer', 2), { ...p, stage: 2, unlocked: 2 }), destroyer)
  expect(first.hp).toBeLessThan(second.hp)
  expect(second.hp).toBeLessThan(ship(createInitialState('destroyer', 2), destroyer).hp)
  expect(first.weapons[0]!.reloadRate).toBeLessThan(second.weapons[0]!.reloadRate!)
  expect(standard.weapons[0]!.reloadRate).toBeUndefined()
  expect(ship(outfitFleet(base, { ...p, laps: 1 }), boat).hp).toBe(Math.round(standard.hp * 1.2))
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
      for (const [slot, w] of e.weapons.entries()) {
        const heavy = w.id === 'weapon.gun.203mm.patrol'
        const shell = heavy && stage >= 21 ? (stage >= 41 ? 1.7 : stage >= 31 ? 1.5 : 1.2) : 1
        const equipment = ship(base, e.id).weapons[slot]!.damageRate ?? 1
        expect(w.damageRate).toBeCloseTo(equipment * 1.25 * shell)
      }
      if (e.templateId === 'hull.cruiser.basic') {
        expect(e.weapons[0]!.id).toBe(stage >= 11 && stage !== 20 ? 'weapon.gun.203mm.patrol' : 'weapon.gun.152mm.twin')
      }
    }
  }
})

it('keeps the return voyage patrols stronger without a simultaneous reload and hull spike', () => {
  for (const [stage, hp, reload] of [[10, 1.1, 1.05], [30, 1.25, 1.25], [31, 1.35, 1.4],
    [50, 1.45, 1.55], [60, 1.55, 1.7]] as const) {
    const start = createInitialState('battleship', stage)
    const fleet = outfitFleet(start, { ...initialProgress(), stage, unlocked: stage })
    const enemy = ship(fleet, destroyer)
    expect(enemy.maxHp).toBe(Math.round(ship(start, destroyer).maxHp * hp))
    const equipment = ship(start, destroyer).weapons[0]!.reloadRate ?? 1
    expect(enemy.weapons[0]?.reloadRate).toBeCloseTo(equipment * reload)
  }
})

it.each([[10, 2660], [20, 3230], [30, 3610], [40, 3990], [50, 4370], [60, 4750]] as const)(
  'triples only the superweapon HP on stage %i before applying lap bonuses', (stage, previousHp) => {
    const base = createInitialState('battleship', stage)
    const regular = ship(createInitialState('battleship', 21), FLAGSHIP_ID)
    expect(regular.maxHp).toBe(3800)
    expect(ship(base, FLAGSHIP_ID).maxHp).toBe(regular.maxHp * 3)
    for (const laps of [0, 1]) {
      const fleet = outfitFleet(base, { ...initialProgress(), stage, unlocked: stage, laps })
      const hp = Math.round(previousHp * 3 * (1 + laps * .2))
      expect(ship(fleet, FLAGSHIP_ID)).toMatchObject({ hp, maxHp: hp })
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
