import { afterEach, describe, expect, it, vi } from 'vitest'
import { crewLevel, designKey, medals, newCareer } from '../../src/game/campaign/career'
import { initialProgress, outfitFleet, relics, settleMission, type CampaignProgress } from '../../src/game/campaign/progress'
import { loadProgress } from '../../src/game/campaign/storage'
import { enemyClasses } from '../../src/game/data/enemy-formation'
import { createInitialState } from '../../src/game/data/masterdata'
import type { CombatState, ShipEntity } from '../../src/game/simulation/types'
import type { HLGDesign } from '../../src/designer/hlg-system'

const player = (s: CombatState) => s.entities.get('ship.player') as ShipEntity
function battle(stage = 1) {
  const s = createInitialState('destroyer', stage)
  s.missionResult = 'completed'
  for (const e of s.entities.values()) if (e.kind === 'ship' && e.team === 'enemy') e.destroyed = true
  player(s).hp = 1
  return s
}
const design: HLGDesign = {
  hullTemplateId: 'hull.destroyer.basic', gridVersion: 1, shipClass: 'destroyer',
  components: [{ partId: 'gun', cell: { r: 1, c: 2 }, category: 'weapon', rotation: 0, instanceId: 'A' }],
  armorPlan: { belt: 0, deck: 0, bulkhead: 0 },
}
afterEach(() => { vi.unstubAllGlobals() })

describe('campaign career', () => {
  it('tracks a crew by exact layout and applies its training only to the same design', () => {
    let p = initialProgress()
    for (let i = 0; i < 3; i++) p = settleMission({ ...p, stage: 1 }, battle(), design)!.progress
    const record = p.career!.records[0]!
    expect(record).toMatchObject({ sorties: 3, victories: 3, kills: 15, escapes: 3 })
    expect(medals(record)).toBe('不沈艦')
    expect(crewLevel(record)).toBe(2)
    const same = { ...design, components: [{ ...design.components[0]!, instanceId: 'B' }] }
    expect(designKey(same, record.hull)).toBe(record.key)
    const modified = { ...same, armorPlan: { belt: 1, deck: 0, bulkhead: 0 } }
    const s = createInitialState('destroyer', 2)
    expect(player(outfitFleet(s, p, same)).weapons[0]?.reloadRate).toBeCloseTo(1.02)
    expect(player(outfitFleet(s, p, modified)).weapons[0]?.reloadRate).toBe(1)
    expect(p.career!.weapons.length).toBeGreaterThan(0)
    expect(p.career!.enemies).toEqual(['hull.enemy.boat', 'hull.enemy.patrol'])
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(p) })
    expect(loadProgress()).toEqual(p)
  })
  it('records new hulls at their debut and retains their discoveries after loading', () => {
    let p = initialProgress()
    for (const { templateId, debut } of enemyClasses) {
      const result = settleMission({ ...p, stage: debut, unlocked: debut }, battle(debut))
      if (!result) throw new Error('No mission result')
      p = result.progress
      expect(p.career?.enemies).toContain(templateId)
    }
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(p) })
    expect(loadProgress().career?.enemies).toEqual(p.career?.enemies)
  })
  it('never rewards ordinary wrecks or victory with a surviving boss', () => {
    for (const stage of [1, 3, 5, 7, 10]) {
      const s = battle(stage)
      const boss = s.entities.get('ship.enemy.boss.dreadnought')
      if (boss?.kind === 'ship') boss.destroyed = false
      const result = settleMission({ ...initialProgress(), stage, unlocked: stage }, s)!
      expect(result.progress.owned).toEqual([])
      expect(result.reward.drop).toBeUndefined()
    }
  })
  it.each([10, 21])('awards one reproducible new item for each boss sunk on stage %i', stage => {
    let p: CampaignProgress = { ...initialProgress(), stage, unlocked: stage }
    const state = battle(stage)
    expect(settleMission(p, state, design, 42)).toEqual(settleMission(p, state, design, 42))
    for (let i = 0; i < relics.length; i++) {
      const { progress, reward } = settleMission(p, state, design, 42)!
      expect(progress.owned).toHaveLength(i + 1)
      expect(reward.drop).toBe(relics.find(item => item.id === progress.owned[i])!.name)
      p = { ...progress, stage }
    }
    expect(new Set(p.owned)).toEqual(new Set(relics.map(item => item.id)))
    expect(settleMission(p, state)!.reward.drop).toBeUndefined()
    expect(settleMission(p, state)!.progress.owned).toEqual(p.owned)
    expect(p.career!.records[0]!.bosses).toBe(stage === 10 ? relics.length : 0)
  })
  it('keeps boss loot on defeat without granting victory or changing equipped items', () => {
    const p = { ...initialProgress(), stage: 10, unlocked: 10, owned: ['prototype'], equipped: 'prototype' }
    const { progress, reward } = settleMission(p, { ...battle(10), missionResult: 'failed' })!
    expect(progress).toMatchObject({ stage: 10, unlocked: 10, equipped: 'prototype', career: { victories: 0 } })
    expect(progress.owned).toHaveLength(2)
    expect(reward.drop).toBeTruthy()
    const base = createInitialState('destroyer', p.stage)
    const ship = player(outfitFleet(base, progress))
    expect(ship.weapons.find(w => w.type === 'gun')!.damageRate).toBe(1.45)
    const radar = player(outfitFleet(base, { ...p, owned: ['relay-array'], equipped: 'relay-array' }))
    expect(radar.detectionRange).toBeCloseTo(player(base).detectionRange * 1.7)
    const boost = player(outfitFleet(base, { ...p, owned: ['boost'], equipped: 'boost' }))
    expect(boost.turnRate).toBeCloseTo(player(base).turnRate * 1.25)
  })
  it('keeps the roster on solo sorties and changes side orders only on subsequent laps', () => {
    const p: CampaignProgress = { ...initialProgress(), escorts: ['guard'], career: { ...newCareer(), difficulty: 'solo' } }
    const s = outfitFleet(createInitialState(), p)
    expect(s.entities.has('ship.escort.1')).toBe(false)
    expect(s.bonusSeed).toBeUndefined()
    const next = settleMission(p, battle())!
    expect(next.progress.escorts).toEqual(['guard'])
    expect(next.reward.credits).toBeGreaterThan(settleMission(initialProgress(), battle())!.reward.credits)
    const replay = { ...next.progress, stage: 1, laps: 1 }
    expect(outfitFleet(createInitialState(), replay).bonusSeed).toBe(1010)
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(replay) })
    expect(loadProgress().career?.difficulty).toBe('solo')
  })
  it('gates night operations by lap and records distinct victories without granting equipment', () => {
    let p: CampaignProgress = { ...initialProgress(), career: { ...newCareer(), difficulty: 'night' } }
    const s = createInitialState()
    expect(outfitFleet(s, p).weather).toBe(s.weather)
    p = { ...p, laps: 1 }
    const night = outfitFleet(s, p)
    expect(night.weather).toBe('night')
    expect((night.entities.get('ship.enemy.boat.01') as ShipEntity).weapons[0]?.damageRate).toBe(1.4)
    for (const stage of [1, 1, 2]) p = settleMission({ ...p, stage }, battle(stage))!.progress
    expect(p.owned).not.toContain('night-sight')
    expect(settleMission(p, battle(3))!.progress).toMatchObject({ owned: [], career: { nightWins: [1, 2, 3] } })
  })
  it('skips a broken duplicate before restoring a trained crew for the same design', () => {
    const hull = design.hullTemplateId
    const key = designKey(design, hull)
    const trained = { key, hull, sorties: 3, victories: 3, kills: 15, bosses: 0, escapes: 0 }
    const records = [{ key, hull }, trained, trained]
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ career: { records, victories: 3 } }) })
    const restored = loadProgress()
    expect(restored.career?.records).toEqual([trained])
    const ship = player(outfitFleet(createInitialState(), restored, design))
    expect(ship.weapons[0]?.reloadRate).toBeCloseTo(1.02)
  })
  it('discards broken records without losing the previous campaign', () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({
      credits: 723, career: { records: [null, {}, { key: 'x', hull: 'z' }], difficulty: 'night', plans: -1, enemies: ['fake'] },
    }) })
    expect(loadProgress()).toMatchObject({ credits: 723, career: newCareer() })
  })
})
