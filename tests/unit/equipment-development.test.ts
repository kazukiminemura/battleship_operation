import { auxiliaryDifficulty, auxiliaryGroups } from '../../src/game/data/auxiliary-research'
import { describe, expect, it, vi } from 'vitest'
import { developEquipment, equipmentPrerequisites, equipmentProjects, fleetProjects, hasLevel, restoreEquipment } from '../../src/game/campaign/equipment'
import { equipmentSeries } from '../../src/game/data/equipment-series'
import { researchRewards } from '../../src/game/data/research-rewards'
import { initialProgress } from '../../src/game/campaign/progress'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'
import { neededResearch } from '../../src/designer/equipment-access'
import { equipmentTrees, isStarterPart } from '../../src/designer/equipment-catalog'
import { saveDesign, STORAGE_KEY } from '../../src/designer/data'
import { defaultHLGDesign } from '../../src/designer/hlg-system'
import { HULL_CATALOG } from '../../src/game/data/hull-catalog'

const rewards = equipmentProjects.flatMap(p => p.rewards)
const levels = rewards.flatMap(r => r.levels)

describe('equipment development', () => {
  it.each(['escort', 'frame'])('charges the final %s branch only after saving its full price', tree => {
    const p = { ...initialProgress(), credits: 2199, equipment: [tree + '-1', tree + '-2'] }
    const id = tree + '-4'
    expect(developEquipment(p, id)).toBe(p)
    expect(developEquipment({ ...p, credits: 2200 }, id)).toMatchObject({ credits: 0, equipment: [...p.equipment, id] })
  })

  it('starts with small guns, machine guns and forward bridges, rejecting obsolete IDs, skips and duplicate purchases', () => {
    const start = { ...initialProgress(), credits: 100000 }
    for (const id of ['invalid', 'artillery-1', 'artillery-1.1', 'artillery-1.4@1', 'artillery-1.1@0']) {
      expect(developEquipment(start, id)).toBe(start)
    }
    const available = levels.filter(level => developEquipment(start, level.id) !== start)
    expect(hasLevel(start.equipment, 'artillery-1.1@bore')).toBe(true)
    expect(developEquipment(start, 'artillery-1.1@bore')).toBe(start)
    // Both launchers are supplied, opening heavy charges, ASW torpedoes and rockets.
    // The Aegis system now needs the final radar model.
    expect(available).toHaveLength(38)
    expect(available.filter(l => l.id.includes('.machinegun.')).map(l => l.id)).toEqual([20, 25, 30].map(mm => 'part.weapon.weapon.aa.machinegun.' + mm + 'mm.2'))
    expect(available.filter(l => l.requires === 'artillery-1.1@bore')).toHaveLength(5)
    expect(available.filter(l => /^part[.]bridge[.](dd|ca|bb)[.]front[.](jp|us|uk|de)$/.test(l.id))).toHaveLength(12)
    for (const level of available) {
      const short = { ...start, credits: level.cost - 1 }
      expect(developEquipment(short, level.id)).toBe(short)
      const owned = developEquipment({ ...start, credits: level.cost }, level.id)
      expect(owned).toMatchObject({ credits: 0, equipment: [level.id] })
      const funded = { ...owned, credits: level.cost }
      expect(developEquipment(funded, level.id)).toBe(funded)
    }
  })

  it('grants contact mines on new and existing saves and preserves paid successors', () => {
    const contact = 'part.weapon.weapon.torpedo.mine.contact'
    const field = 'part.weapon.weapon.torpedo.mine.field'
    const timer = 'part.weapon.weapon.torpedo.mine.timer'
    const start = { ...initialProgress(), credits: 1000 }
    for (const p of [start, { ...start, equipment: restoreEquipment(['escort-1']) }]) {
      expect(hasLevel(p.equipment, contact)).toBe(true)
      expect(developEquipment(p, contact)).toBe(p)
      for (const ship of ['destroyer', 'cruiser', 'battleship'] as const) {
        expect(isStarterPart(contact, ship)).toBe(true)
        expect(neededResearch(contact, ship, p)).toBeUndefined()
      }
      expect(neededResearch(field, 'destroyer', p)).toContain('機雷')
      expect(developEquipment(p, timer)).toBe(p)
      const next = developEquipment(p, field)
      expect(next.credits).toBeLessThan(p.credits)
      expect(restoreEquipment(next.equipment)).toContain(field)
      expect(neededResearch(field, 'destroyer', next)).toBeUndefined()
      expect(developEquipment(next, timer).equipment).toContain(timer)
    }
  })

  it('charges for rocket depth charges while preserving previous ASW rocket purchases', () => {
    const launcher = 'part.weapon.weapon.torpedo.asw.depth'
    const rocket = 'part.weapon.weapon.missile.asw.rocket'
    const start = { ...initialProgress(), credits: 1000 }
    expect(neededResearch('part.weapon.weapon.torpedo.depth', 'destroyer', start)).toBeUndefined()
    expect(neededResearch(launcher, 'destroyer', start)).toContain('対潜')
    expect(developEquipment(start, rocket)).toBe(start)
    const purchased = developEquipment(start, launcher)
    expect(purchased.credits).toBe(920)
    expect(neededResearch(launcher, 'destroyer', purchased)).toBeUndefined()
    expect(developEquipment(purchased, rocket).equipment).toContain(rocket)
    expect(restoreEquipment([rocket])).toEqual(expect.arrayContaining([launcher, rocket]))
  })

  it('opens the next category and its branches after the first model of the required reward', () => {
    const requires = new Map(levels.map(level => [level.id, level.requires]))
    expect(requires.get('part.aux.radio-sight.mk1')).toBe('systems-1.2@1')
    expect(requires.get('part.bridge.ca.rear.uk')).toBe('part.bridge.ca.front.uk')
    expect(requires.get('part.weapon.weapon.gun.laser')).toBe('artillery-3.1@bore')
    expect(requires.get('part.weapon.weapon.gun.coil.small')).toBe('artillery-3.1@bore')
    for (const [next, parent] of Object.entries({
      'artillery-2': 'artillery-1.2', 'artillery-3': 'artillery-2.2',
      'artillery-5': 'artillery-3.2',
    })) {
      expect(requires.get(next + '.1@bore')).toBe(parent + '@bore')
    }
    expect(restoreEquipment(['defense-1.1@1', 'artillery-1.1@2', 'artillery-1.2@1'])).toEqual(['defense-1.1@1'])
    expect(restoreEquipment(['defense-1.1@1', 'artillery-1.1@1', 'artillery-1.1@1']).sort())
      .toEqual(['artillery-1.1@1', 'defense-1.1@1'])
  })

  it('unlocks both AA variants through the two weapon lines without a new purchase', () => {
    const start = { ...initialProgress(), credits: 410 }
    const guns = ['secondary.100mm.cl', 'secondary.127mm.twin', 'secondary.127mm.dual']
    const mgs = ['aa.machinegun.25mm.2', 'aa.machinegun.25mm.3']
    const buy = (keys: string[]) => keys.reduce((p, key) => developEquipment(p, 'part.weapon.weapon.' + key), start)
    const complete = buy([...guns, ...mgs])
    expect(complete.credits).toBe(0)
    const saved = restoreEquipment([...complete.equipment].reverse())
    for (const id of ['part.bridge.bb.aa', 'part.funnel.large.aa']) {
      expect(developEquipment(start, id)).toBe(start)
      expect(hasLevel(buy(guns).equipment, id)).toBe(false)
      expect(hasLevel(buy(mgs).equipment, id)).toBe(false)
      expect(hasLevel(saved, id)).toBe(true)
      expect(neededResearch(id, 'battleship', start)).toContain('副砲・防空 → 12.7cm 両用砲 ＋ 機銃 → 25mm 三連装機銃')
    }
    expect(neededResearch('part.funnel.large.aa', 'battleship', complete)).toBeUndefined()
    expect(neededResearch('part.funnel.large.aa', 'battleship',
      { ...complete, equipment: [...saved, 'part.funnel.large'] })).toBeUndefined()
    for (const base of ['part.bridge.ca.front.jp', 'part.bridge.bb.front.uk', 'part.funnel.large.us']) {
      expect(neededResearch(base + '.aa', 'cruiser', complete)).toEqual(neededResearch(base, 'cruiser', complete))
      expect(neededResearch(base + '.aa', 'cruiser', { ...complete, equipment: [...saved, base] })).toBeUndefined()
    }
  })

  it.each([
    ['part.bridge.bb.front.jp', 'part.bridge.bb.aa'],
    ['part.funnel.large', 'part.funnel.large.aa'],
  ] as const)('preserves an old purchase based on %s without unlocking the other variant', (base, id) => {
    expect(restoreEquipment([id])).toEqual([])
    const restored = restoreEquipment([id, base])
    expect(restored).toEqual([base, id])
    expect(hasLevel(restored, id)).toBe(true)
    expect(hasLevel(restored, id === 'part.bridge.bb.aa' ? 'part.funnel.large.aa' : 'part.bridge.bb.aa')).toBe(false)
  })

  it('keeps each national bridge chain separate and shares only the auxiliary gates', () => {
    const start = { ...initialProgress(), credits: 5000 }
    const front = 'part.bridge.dd.front.de'
    const rear = 'part.bridge.dd.rear.de'
    const first = developEquipment(start, front)
    expect(first.credits).toBe(4950)
    for (const id of [front, 'part.bridge.bb.rear.de', 'part.bridge.dd.rear.uk', front + '.mk3', rear + '.mk2', 'part.aux.damage-control.mk1']) {
      expect(developEquipment(first, id)).toBe(first)
    }
    expect(developEquipment(first, 'part.aux.radio-sight.mk1').credits).toBe(4870)
    expect(developEquipment(first, 'part.aux.sonar')).toBe(first)
    const second = developEquipment(first, rear)
    expect(developEquipment(second, 'part.aux.damage-control.mk1').credits).toBe(4780)
    expect(restoreEquipment([rear, front + '.mk2', front, rear + '.mk3']).sort()).toEqual([front, front + '.mk2', rear].sort())
    expect(restoreEquipment([rear, front + '.mk2'])).toEqual([])
    const saved = restoreEquipment(['systems-1.2@2', 'systems-1.2@1', 'systems-1.3@1', 'systems-1.3@2'])
    expect(hasLevel(saved, 'part.bridge.dd.front.jp.mk2')).toBe(true)
    expect(hasLevel(saved, 'part.bridge.dd.rear.us.mk2')).toBe(true)
    expect(hasLevel(saved, 'part.bridge.dd.front.jp.mk3')).toBe(false)
    expect(hasLevel(saved, front)).toBe(false)
    const old = restoreEquipment(['systems-1.2@1', ...Array.from({ length: 7 }, (_, i) => 'systems-1.3@' + (i + 1))])
    expect(hasLevel(old, 'part.bridge.dd.rear.us.mkalpha')).toBe(true)
    expect(hasLevel(old, 'part.bridge.dd.rear.us.mkbeta')).toBe(false)
    expect(hasLevel(old, 'part.bridge.bb.rear.uk.mkbeta')).toBe(true)
  })

  it('supplies two sensors and keeps subsequent marks independent of legacy research', () => {
    for (const hull of HULL_CATALOG) {
      const sensors = defaultHLGDesign(hull).components.filter(c => c.category === 'aux')
      expect(sensors.map(c => [c.auxSlot, c.partId])).toEqual([[0, 'part.aux.acoustic'], [1, 'part.aux.radar']])
    }
    const old = restoreEquipment(['systems-1.1@1', 'part.bridge.dd.front.jp'])
    for (const id of ['part.aux.acoustic', 'part.aux.radar']) {
      expect(hasLevel([], id)).toBe(true)
      expect(hasLevel(old, id + '.mk2')).toBe(false)
      const bought = developEquipment({ ...initialProgress(), credits: 60 }, id + '.mk2')
      expect(bought.credits).toBe(0)
      expect(restoreEquipment(bought.equipment)).toContain(id + '.mk2')
    }
  })

  it('requires both sensor V models without a bridge and restores the purchase in any order', () => {
    const start = { ...initialProgress(), credits: 5000 }
    const sonar = 'part.aux.sonar'
    const sensors = ['part.aux.acoustic', 'part.aux.radar']
    expect(equipmentPrerequisites(sonar)).toEqual(sensors.map(id => id + '.mk5'))
    for (const [first, second] of [sensors, [...sensors].reverse()] as const) {
      const marks = (id: string) => equipmentSeries(id).slice(1, 5).map(m => m.id)
      const one = marks(first!).reduce(developEquipment, start)
      expect(developEquipment(one, sonar)).toBe(one)
      const short = marks(second!).slice(0, 3).reduce(developEquipment, one)
      expect(developEquipment(short, sonar)).toBe(short)
      expect(restoreEquipment([...short.equipment, sonar])).not.toContain(sonar)
      const both = developEquipment(short, second + '.mk5')
      const bought = developEquipment(both, sonar)
      expect(bought.credits).toBe(both.credits - 80)
      expect(restoreEquipment([...bought.equipment].reverse())).toContain(sonar)
    }
  })

  it.each([
    ['radar', 'aegis-basic'], ['radio-sight', 'fire-director'], ['radio-sight', 'perfect-aim'],
    ['fire-delay', 'burst-control'], ['fire-delay', 'explosive'], ['sonar', 'fantasy-radar'],
  ])('requires the final %s model for %s while preserving previously purchased models', (key, branch) => {
    const series = equipmentSeries('part.aux.' + key).map(m => m.id)
    const id = 'part.aux.' + branch
    const start = { ...initialProgress(), credits: 5000, equipment: ['part.bridge.dd.front.jp'] }
    const legacy = restoreEquipment([...start.equipment, series[0]!, id])
    expect(hasLevel(legacy, id)).toBe(true)
    expect(hasLevel(legacy, series.at(-1)!)).toBe(false)
    const before = { ...start, equipment: [...start.equipment, ...series.slice(0, -1)] }
    expect(developEquipment(before, id)).toBe(before)
    const complete = developEquipment(before, series.at(-1)!)
    expect(developEquipment(complete, id).equipment).toContain(id)
  })

  it('keeps the four original upgrades under special effects and restores their research', () => {
    const original = ['fantasy-radar', 'perfect-aim', 'gravity-stabilizer', 'auto-loader']
    expect(auxiliaryGroups.map(group => group.name)).not.toContain('従来装備')
    expect(auxiliaryGroups.find(group => group.name === '特殊効果')?.branches)
      .toEqual(['fake-results', 'drain', ...original])
    const saved = restoreEquipment(['part.bridge.dd.front.jp', 'part.aux.sonar', 'part.aux.fantasy-radar'])
    expect(hasLevel(saved, 'part.aux.fantasy-radar')).toBe(true)
    expect(hasLevel(saved, 'part.aux.perfect-aim')).toBe(false)
    expect(hasLevel(saved, 'part.aux.fake-results')).toBe(false)
  })

  it('shows all 134 models with independent difficulty and Roman or Greek marks', () => {
    const keys = new Set(auxiliaryGroups.flatMap(group => group.branches))
    const models = equipmentTrees.flatMap(tree => tree.nodes.flatMap(node => node.parts))
      .filter(part => keys.has((part.seriesId ?? part.partId).slice('part.aux.'.length)))
    expect(new Set(models.map(part => part.name)).size).toBe(134)
    expect(models.every(part => !/[0-9０-９]/.test(part.name))).toBe(true)
    expect(models.map(part => part.name)).toEqual(expect.arrayContaining(['電波探信儀I', '音波探信儀VI', '謎の装置ζ', '防御重力場γ']))
    expect([...'123456αβ'].map(mark => auxiliaryDifficulty('em-barrier', mark))).toEqual([8, 9, 10, 9, 9, 10, 10, 10])
    expect([...'123456αβγ'].map(mark => auxiliaryDifficulty('radio-sight', mark))).toEqual([1, 2, 3, 4, 5, 6, 6, 6, 10])
  })

  it('separates auxiliary models, keeps bundled saves and covers all equipment in the comparison', () => {
    const aux = levels.filter(l => l.id.startsWith('part.aux.'))
    const keys = auxiliaryGroups.flatMap(group => group.branches.map(key => 'part.aux.' + key))
    const parts = equipmentTrees.flatMap(tree => tree.nodes.flatMap(n => n.parts)).filter(p => p.category === 'aux')
    expect(keys).toHaveLength(35)
    expect(new Set(keys)).toEqual(new Set(parts.map(p => p.seriesId ?? p.partId)))
    expect(aux).toHaveLength(134)
    const bridge = 'part.bridge.dd.front.jp'
    const sonar = 'part.aux.sonar'
    const sight = 'part.aux.radio-sight.mk1'
    const start = { ...initialProgress(), credits: 4000, equipment: ['part.aux.acoustic.mk5', 'part.aux.radar.mk5'] }
    const one = developEquipment(start, sonar)
    expect(one.credits).toBe(3920)
    expect(developEquipment(one, 'part.aux.radio-sight.mk2')).toBe(one)
    expect(developEquipment(one, 'part.aux.perfect-aim')).toBe(one)
    expect(developEquipment(one, 'part.aux.fantasy-radar')).toBe(one)
    expect(neededResearch(sight, 'destroyer', one)).toContain('補助兵装')
    expect(neededResearch(sonar, 'destroyer', one)).toBeUndefined()
    const old = restoreEquipment(['systems-1.1@2', 'systems-1.1@1', bridge, 'systems-2.1@1'])
    for (const part of [sonar, sonar + '.mk2', sight, 'part.aux.radio-sight.mk2', 'part.aux.fire-delay.mk1', 'part.aux.convergence.mk1']) {
      expect(hasLevel(old, part), part).toBe(true)
    }
    expect(hasLevel(old, sonar + '.mk3')).toBe(false)
    expect(restoreEquipment(['systems-1.1@2', 'systems-2.1@1'])).toEqual([])
    expect(restoreEquipment([sonar + '.mk3', ...old])).toContain(sonar + '.mk3')
  })

  it('combines independently researched gun diameters and lengths in either order', () => {
    const start = { ...initialProgress(), credits: 50000 }
    const bore = levels.filter(l => l.id.endsWith('@bore')).map(l => l.id)
    const length = levels.filter(l => l.id.endsWith('@length')).map(l => l.id)
    const missing = (equipment: string[], gun: string) =>
      neededResearch('part.weapon.weapon.gun.' + gun, 'battleship', { ...start, equipment })
    expect(length).toHaveLength(8)
    expect(bore).toHaveLength(12)
    const direct = bore.filter((_, i) => i % 3 !== 2)
    const forked = direct.reduce(developEquipment, start)
    expect(forked.equipment).toEqual(direct.slice(1))
    expect(restoreEquipment([...direct].reverse())).toEqual(direct)
    expect(missing(direct, '460mm.l30')).toBeUndefined()
    expect(missing(direct, '460mm.l65')).toContain('長砲身化')
    expect(missing(direct, '155mm.l30')).toContain('小口径砲')
    expect(developEquipment(forked, bore[2]!).equipment).toContain(bore[2])
    const large = bore.slice(0, 8)
    const long = [bore[0]!, ...length.slice(0, 7)]
    expect(missing(large, '460mm.l30')).toBeUndefined()
    expect(missing(large, '460mm.l65')).toContain('長砲身化')
    expect(missing(long, '127mm.l65')).toBeUndefined()
    expect(missing(long, '460mm.l65')).toContain('大口径砲')
    expect(missing(long, '127mm.l70')).toContain('70口径')
    expect(missing(bore, '508mm.long')).toContain('65口径')
    expect(restoreEquipment([bore[0], length[6], bore[7]])).toEqual([bore[0]])
    for (const ids of [[...large, ...long.slice(1)], [...long, ...large.slice(1)]]) {
      const p = ids.reduce(developEquipment, start)
      expect(p.equipment).toEqual(ids.slice(1))
      expect(missing(restoreEquipment([...ids].reverse()), '460mm.l65')).toBeUndefined()
    }
    const old = ['artillery-1.1@1', 'artillery-1.2@1', 'artillery-1.3@1']
    expect(missing(restoreEquipment([...old].reverse()), '155mm.l65')).toBeUndefined()
    expect(missing(restoreEquipment(old), '155mm.l70')).toContain('70口径')
  })

  it('restores partial and legacy progress in dependency order without double counting', () => {
    expect(restoreEquipment(['missile-5', 'missile-3', 'missile-1', 'missile-4', 'missile-3', 'unknown']))
      .toEqual(['missile-1', 'missile-3', 'missile-5'])
    expect(restoreEquipment('missile-1')).toEqual([])
    expect(restoreEquipment(['missile-1.1', 'missile-1.1', 'missile-1.4', 'missile-3.1'])).toEqual(['missile-1.1'])
    expect(restoreEquipment(['missile-3.1', 'missile-1.2', 'missile-1', 'frame-1', 'escort-2']))
      .toEqual(['missile-1', 'missile-3.1', 'frame-1'])
    const legacy = equipmentProjects.filter(p => p.tree !== 'machinegun' && p.tree !== 'engine').map(p => p.id)
    expect(restoreEquipment(legacy)).toEqual(legacy)
    expect(restoreEquipment(['defense-1.1@1', 'artillery-1.1']).sort()).toEqual(['artillery-1.1', 'defense-1.1@1'])
    expect(restoreEquipment(['missile-3.1', 'missile-1.2', 'missile-1.3']))
      .toEqual(['missile-1.2', 'missile-1.3', 'missile-3.1'])
  })

  it('keeps series pricing independent of new cross-series milestones and preserves the catalogue total', () => {
    expect(fleetProjects.reduce((sum, project) => sum + project.cost, 0)).toBe(31000)
    // Includes the expanded auxiliary tree with two free sensor roots.
    expect(equipmentProjects.reduce((sum, project) => sum + project.cost, 0)).toBe(120210)
    const items = [...levels, ...fleetProjects]
    const prices = new Map(items.map(item => [item.id, item.cost]))
    for (const item of items) {
      expect(item.cost === 0, item.id).toBe(hasLevel([], item.id))
      const previous = item.requires && prices.get(item.requires)
      if (typeof previous !== 'number') continue
      if (item.id === 'part.aux.sonar') expect(item.cost).toBe(80)
      else if (['aegis-basic', 'fire-director', 'perfect-aim', 'burst-control', 'explosive', 'fantasy-radar']
        .some(key => item.id === 'part.aux.' + key)) expect(item.cost).toBe(160)
      else expect(item.cost, item.id).toBeGreaterThan(previous)
    }
  })

  it('can buy every model, charges each price once and restores in any order', () => {
    expect(rewards).toHaveLength(110)
    const paid = levels.filter(l => !hasLevel([], l.id))
    const total = paid.reduce((sum, level) => sum + level.cost, 0)
    let all = { ...initialProgress(), credits: total }
    const remaining = new Set(paid)
    while (remaining.size) {
      const before = remaining.size
      for (const level of remaining) {
        if (equipmentPrerequisites(level.id).some(id => !hasLevel(all.equipment, id))) {
          expect(developEquipment(all, level.id), level.id).toBe(all)
          continue
        }
        const next = developEquipment(all, level.id)
        expect(next.credits, level.id).toBe(all.credits - level.cost)
        expect(next.equipment).toContain(level.id)
        all = next
        remaining.delete(level)
      }
      expect(remaining.size, 'Unreachable research levels').toBeLessThan(before)
    }
    expect(all.credits).toBe(0)
    expect(all.equipment).toHaveLength(paid.length)
    const restored = restoreEquipment([...all.equipment].reverse())
    expect(restored.sort()).toEqual(paid.map(level => level.id).sort())
    const loaded = { ...all, equipment: restored }
    for (const tree of equipmentTrees) for (const node of tree.nodes) for (const part of node.parts) {
      for (const ship of part.allowedShipClasses) {
        expect(neededResearch(part.partId, ship, loaded), part.partId).toBeUndefined()
      }
    }
    expect(neededResearch('part.weapon.weapon.gun.research.flash', 'battleship', all)).toContain('砲撃 Lv.5')
  })

  it('retains every legacy part and earlier model without granting later upgrades', () => {
    const start = { ...initialProgress(), credits: 100000 }
    for (const tree of equipmentTrees) for (const node of tree.nodes) {
      if (tree.id === 'artillery') {
        for (const [index, [, keys]] of researchRewards[node.id]!.entries()) {
          for (const key of keys.split(' ')) for (const id of [node.id, node.id + '.' + (index + 1)]) {
            expect(neededResearch('part.weapon.weapon.' + key, 'battleship', { ...start, equipment: [id] }), key).toBeUndefined()
          }
        }
        continue
      }
      if (tree.id === 'machinegun' || tree.id === 'engine') {
        for (const part of node.parts) expect(hasLevel([node.id, 'defense-1'], part.partId)).toBe(hasLevel([], part.partId))
        continue
      }
      for (const reward of node.rewards) {
        const project = { ...start, equipment: [reward.projectId] }
        const index = Number(reward.id.split('.')[1]) - 1
        const keys = researchRewards[reward.projectId]![index]![1].split(' ')
        const originals = keys.map(key => key.startsWith('part.') ? key : 'part.weapon.weapon.' + key)
        const owned = { ...start, equipment: [reward.id] }
        if (reward.id === 'systems-1.2' || reward.id === 'systems-1.3') {
          for (const part of reward.parts) {
            for (const saved of [owned, project]) {
              expect(neededResearch(part.partId, part.allowedShipClasses[0]!, saved) === undefined).toBe(originals.includes(part.partId))
            }
          }
          continue
        }
        if (tree.id === 'systems') {
          const marks = ['標準', ...'123456αβγ']
          const lastOld = Math.max(...reward.levels.filter(l => originals.includes(l.id)).map(l => marks.indexOf(l.mark)))
          for (const level of reward.levels) {
            const base = level.parts[0]!.seriesId ?? level.id
            const legacy = level.cost === 0 || (originals.includes(base) && (level.mark === '標準' || marks.indexOf(level.mark) <= lastOld))
            for (const saved of [owned, project]) expect(hasLevel(saved.equipment, level.id), level.id).toBe(legacy)
          }
          continue
        }
        const last = Math.max(...originals.map(id => {
          const position = reward.levels.findIndex(level => level.partIds.includes(id))
          expect(position, id).toBeGreaterThanOrEqual(0)
          return position
        }))
        const partial = { ...start, equipment: [reward.levels[0]!.id] }
        for (const [i, level] of reward.levels.entries()) {
          if (i <= last) expect(developEquipment(owned, level.id)).toBe(owned)
          for (const part of reward.parts.filter(p => level.partIds.includes(p.partId))) {
            for (const ship of part.allowedShipClasses) {
              if (isStarterPart(part.partId, ship)) {
                expect(neededResearch(part.partId, ship, start)).toBeUndefined()
                continue
              }
              const path = tree.name + ' → '
              expect(neededResearch(part.partId, ship, start)).toContain(path)
              expect(neededResearch(part.partId, ship, partial) === undefined, part.partId).toBe(i === 0)
              expect(neededResearch(part.partId, ship, owned) === undefined, part.partId).toBe(i <= last)
              expect(neededResearch(part.partId, ship, project) === undefined, part.partId).toBe(i <= last)
            }
          }
        }
      }
    }
  })

  it('persists funds and projects without overwriting a locked design on sortie', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key), setItem: (k: string, v: string) => store.set(k, v) })
    try {
      const first = levels.find(level => level.id === 'artillery-1.1@bore')!
      const defense = levels.find(level => level.id === 'part.weapon.weapon.secondary.100mm.cl')!
      const start = { ...initialProgress(), credits: defense.cost + 20 }
      const p = developEquipment(developEquipment(start, first.id), defense.id)
      expect(p.credits).toBe(20)
      expect(p.equipment).toEqual([defense.id])
      expect(saveProgress(p)).toBe(true)
      expect(loadProgress()).toEqual(p)
      const hull = HULL_CATALOG.find(h => h.shipType === 'battleship' && h.minStage === 1)!
      const clean = defaultHLGDesign(hull)
      const old = defaultHLGDesign(hull)
      old.components[0]!.partId = 'part.weapon.weapon.gun.laser'
      expect(saveDesign(old)).toBe(true)
      expect(saveDesign(clean, 1, 1, saved => !saved.components.some(c => neededResearch(c.partId, saved.shipClass, p)))).toBe(false)
      expect(store.get(STORAGE_KEY)).toContain('weapon.gun.laser')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

it('separates defense types while keeping old bundles', () => {
  const models = equipmentProjects.filter(p => p.tree === 'defense').flatMap(p => p.rewards.flatMap(r => r.levels))
  expect(models).toHaveLength(57)
  expect(models.filter(l => l.mark === 'Ⅰ')).toHaveLength(12)
  expect(models.filter(l => l.requires === 'artillery-1.1@bore')).toHaveLength(3)
  const start = { ...initialProgress(), equipment: ['artillery-1.1@bore'], credits: 500 }
  const first = 'part.weapon.weapon.secondary.100mm.cl'
  const second = 'part.weapon.weapon.secondary.127mm.twin'
  expect(developEquipment(start, second)).toBe(start)
  const bought = developEquipment(start, first)
  expect(hasLevel(bought.equipment, second)).toBe(false)
  expect(restoreEquipment(developEquipment(bought, second).equipment)).toContain(second)
  const old = restoreEquipment([...start.equipment, 'defense-1.1@1'])
  expect(models.filter(l => hasLevel(old, l.id))).toHaveLength(5)
})

it('opens separate oxygen and guided torpedoes and restores old torpedo bundles', () => {
  const models = equipmentProjects.filter(p => p.tree === 'torpedo').flatMap(p => p.rewards.flatMap(r => r.levels))
  expect(models).toHaveLength(36)
  expect(models.filter(l => l.mark === 'Ⅰ')).toHaveLength(5)
  const start = { ...initialProgress(), credits: 5000, equipment: ['artillery-1.1@bore', 'artillery-1.2@bore'] }
  const prefix = 'part.weapon.weapon.torpedo.'
  const base = developEquipment(start, prefix + '560mm.standard')
  for (const kind of ['oxygen', 'guided']) {
    let p = base
    for (const size of [324, 450, 483, 533, 560, 610, 680, 740, 800, 1000]) {
      const id = prefix + size + 'mm.' + kind
      p = developEquipment(p, id)
      expect(p.equipment).toContain(id)
    }
    expect(restoreEquipment(p.equipment).sort()).toEqual([...p.equipment].sort())
  }
  const old = restoreEquipment([...start.equipment, 'torpedo-1.1@1', 'torpedo-1.2@1'])
  expect(models.filter(l => hasLevel(old, l.id))).toHaveLength(8)
  expect(restoreEquipment([...start.equipment, prefix + '1000mm.guided'])).toEqual(start.equipment)
})

it('branches missile development by mission and keeps legacy variants separate', () => {
  const models = equipmentProjects.filter(p => p.tree === 'missile').flatMap(p => p.rewards.flatMap(r => r.levels))
  expect(models).toHaveLength(31)
  expect(models.filter(l => l.mark === 'Ⅰ')).toHaveLength(9)
  const equipment = ['artillery-1.1@bore', 'artillery-1.2@bore', 'artillery-1.3@bore', 'artillery-2.1@bore']
  const start = { ...initialProgress(), credits: 5000, equipment }
  const id = (key: string) => 'part.weapon.weapon.missile.' + key
  const rocket = developEquipment(start, id('rocket.12cm'))
  expect(rocket.equipment).toContain(id('rocket.12cm'))
  const ship = developEquipment(rocket, id('antiship.dd'))
  expect(developEquipment(ship, id('vls.ship'))).toBe(ship)
  const cruiser = developEquipment(ship, id('cruiser.standard'))
  const vls = developEquipment(cruiser, id('vls.ship'))
  expect(vls.equipment).toContain(id('vls.ship'))
  expect(developEquipment(vls, id('asw.vls'))).toBe(vls)
  expect(restoreEquipment(vls.equipment)).toEqual(vls.equipment)
  const legacy = restoreEquipment([...equipment, 'missile-1.1@1', 'missile-1.2@1', 'missile-1.3@1'])
  expect(hasLevel(legacy, id('balloon'))).toBe(true)
  expect(hasLevel(legacy, id('balloon.ii'))).toBe(false)
  expect(developEquipment({ ...start, equipment: legacy }, id('balloon.ii')).equipment).toContain(id('balloon.ii'))
})

it('keeps optical and railgun progress independent and migrates old laser bands', () => {
  const models = equipmentProjects.filter(p => p.tree === 'special').flatMap(p => p.rewards.flatMap(r => r.levels))
  expect(models).toHaveLength(39)
  expect(models.filter(l => l.mark === 'Ⅰ')).toHaveLength(11)
  const equipment = ['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '3.1'].map(i => 'artillery-' + i + '@bore')
  const start = { ...initialProgress(), credits: 10000, equipment }
  const gun = (name: string) => 'part.weapon.weapon.gun.' + name
  const rail = developEquipment(start, gun('coil.small'))
  expect(developEquipment(rail, gun('railgun')).equipment).toContain(gun('railgun'))
  expect(developEquipment(rail, gun('laser.krypton'))).toBe(rail)
  const old = restoreEquipment([...equipment, 'special-1.1@1', 'special-1.2@1', 'special-1.3@1',
    'special-2.1@1', 'special-2.2@1', 'special-2.3@1', 'special-2.3@2'])
  expect(hasLevel(old, gun('laser.band1'))).toBe(true)
  expect(hasLevel(old, gun('laser.band2'))).toBe(false)
  const next = developEquipment({ ...start, equipment: old }, gun('laser.band2'))
  expect(restoreEquipment(next.equipment)).toContain(gun('laser.band2'))
})

it('opens machine guns independently of artillery and restores each calibre in order', () => {
  const start = { ...initialProgress(), credits: 1080 }
  const id = (mm: number, barrels: number) => `part.weapon.weapon.aa.machinegun.${mm}mm.${barrels}`
  let p = start
  for (const mm of [20, 25, 30]) {
    expect(developEquipment(p, id(mm, 3))).toBe(p)
    for (const count of [2, 3, 4]) {
      const part = id(mm, count)
      expect(neededResearch(part, 'destroyer', p)).toContain('機銃 →')
      p = developEquipment(p, part)
      expect(neededResearch(part, 'destroyer', p)).toBeUndefined()
    }
  }
  expect(p.credits).toBe(0)
  expect(restoreEquipment([...p.equipment].reverse()).sort()).toEqual([...p.equipment].sort())
  expect(restoreEquipment([id(20, 2), id(25, 3), id(20, 4)])).toEqual([id(20, 2)])
})

it('requires research for every former standard missile and heavy torpedo', () => {
  for (const [ship, missile, suffix] of [
    ['destroyer', 'antiship.dd', 'dd'], ['cruiser', 'cruiser.standard', 'cl'], ['battleship', 'battleship.longrange', 'bb'],
  ] as const) {
    expect(neededResearch('part.weapon.weapon.missile.' + missile, ship, initialProgress())).toContain('ミサイル →')
    expect(neededResearch('part.weapon.weapon.torpedo.610mm.' + suffix, ship, initialProgress())).toContain('魚雷 →')
  }
})

it('develops the four propulsion and eight exhaust lines independently without skipping ranks', () => {
  const branches = equipmentProjects.filter(p => p.tree === 'engine').flatMap(p => p.rewards)
  expect(branches.map(r => r.levels.length)).toEqual([7, 7, 5, 5, ...Array(8).fill(7)])
  const start = { ...initialProgress(), credits: 30320 }
  const supplied = ['part.boiler.light', 'part.turbine.light', 'part.funnel.small', 'part.funnel.large']
  for (const { levels: models } of branches) {
    let progress = start
    for (const [i, level] of models.entries()) {
      expect(level.requires).toBe(models[i - 1]?.id ?? null)
      if (supplied.includes(level.id)) {
        expect(hasLevel([], level.id)).toBe(true)
        expect(developEquipment(start, level.id)).toBe(start)
        continue
      }
      expect(neededResearch(level.id, 'battleship', progress)).toContain(level.id.startsWith('part.funnel.') ? '艦船設備 → 煙突' : '艦船設備 → 機関')
      if (models[i + 1]) expect(developEquipment(progress, models[i + 1]!.id)).toBe(progress)
      const next = developEquipment(progress, level.id)
      expect(next.credits).toBe(progress.credits - level.cost)
      progress = { ...next, equipment: restoreEquipment([...next.equipment].reverse()) }
      expect(neededResearch(level.id, 'battleship', progress)).toBeUndefined()
    }
    expect(restoreEquipment([models.at(-1)!.id])).toEqual([])
  }
  expect(branches.flatMap(r => r.levels).reduce((sum, l) => sum + l.cost, 0)).toBe(start.credits)
})
