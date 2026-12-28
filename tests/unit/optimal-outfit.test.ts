import { describe, expect, it } from 'vitest'
import { initialProgress } from '../../src/game/campaign/progress'
import { HULL_CATALOG, NATIONAL_HULLS } from '../../src/game/data/hull-catalog'
import { ARMOR_WEIGHT_K, createInitialState } from '../../src/game/data/masterdata'
import { KNOTS_PER_UNIT } from '../../src/game/simulation/movement'
import { isMetricLauncher } from '../../src/game/data/gun-mount-geometry'
import type { ShipEntity } from '../../src/game/simulation/types'
import { neededResearch } from '../../src/designer/equipment-access'
import { equipmentTrees } from '../../src/designer/equipment-catalog'
import { calculateHLGStats, defaultHLGDesign, equipAuxiliary, HLG_PARTS, HLG_PART_BY_ID, hlgDesignToLoadout, hlgGridSpec, type HLGDesign } from '../../src/designer/hlg-system'
import { fastMachinery } from '../../src/designer/fast-machinery'
import { armamentProfile } from '../../src/designer/armament-profile'
import { isTorpedoRack, mountedWeight } from '../../src/designer/hlg-slots'
import { componentRect, machineryRoom } from '../../src/designer/hlg-grid'
import { arrangeOutfit } from '../../src/designer/arrange-outfit'
import { optimalOutfit } from '../../src/designer/optimal-outfit'
import { gunObstructions } from '../../src/designer/gun-obstructions'

function weapons(design: HLGDesign) {
  return design.components.filter(c => c.category === 'weapon').map(c => c.partId).sort()
}

function expectMachinery(hull: typeof HULL_CATALOG[number], design: HLGDesign) {
  const { centerC } = hlgGridSpec(hull)
  const machines = design.components.filter(c => HLG_PART_BY_ID[c.partId]?.engineType || c.category === 'funnel')
  const cells = new Set(machines.map(c => [c.partId, c.cell.r, c.cell.c].join('/')))
  let lastSupply = -Infinity, firstDrive = Infinity
  for (const item of machines) {
    const part = HLG_PART_BY_ID[item.partId]!
    const rect = componentRect(item, part)
    if (part.engineType === 'boiler' || part.engineType === 'nuclear') lastSupply = Math.max(lastSupply, rect.top + rect.h)
    else if (part.engineType) firstDrive = Math.min(firstDrive, rect.top)
    expect(cells.has([item.partId, item.cell.r, 2 * centerC - item.cell.c].join('/')), hull.templateId).toBe(true)
  }
  expect(lastSupply, hull.templateId).toBeLessThanOrEqual(firstDrive)
}

function expectOrganized(hull: typeof HULL_CATALOG[number], design: HLGDesign) {
  expectMachinery(hull, design)
  const flat = { ...design, components: design.components.map(c => ({ ...c, mountHeight: 0 })) }
  const blockedCount = (layout: HLGDesign) => [...gunObstructions(hull, layout).values()].flatMap(g => g.blockers).length
  expect(blockedCount(design)).toBeLessThan(blockedCount(flat))
  if (hull.templateId === 'hull.dd.improved') {
    expect(blockedCount(design)).toBe(0)
    expect(design.components.filter(c => c.partId.includes('.gun.')).sort((a, b) => a.cell.r - b.cell.r)
      .map(c => c.mountHeight)).toEqual([0, 2, 4, 2, 0])
  }
  const { centerC, topR, lengthCells } = hlgGridSpec(hull)
  const bridge = design.components.find(c => c.category === 'bridge')!
  for (const { category, cell, rotation, partId, barrels, mountHeight } of design.components) {
    const type = HLG_PART_BY_ID[partId]!.type
    // Internal machinery may occupy parallel rows. Deck weapons still mirror across the keel.
    if (category === 'boiler' || category === 'turbine') {
      expect(machineryRoom(hull)).toContainEqual(cell)
      continue
    }
    if (category === 'funnel') expect(cell.r).toBeGreaterThan(bridge.cell.r)
    if (category === 'aux' || category === 'armor') continue
    if (type) {
      const aft = cell.r + .5 > topR + (lengthCells - 1) / 2
      const metric = isMetricLauncher(partId.replace('part.weapon.', ''))
      if (type === 'secondary' && Math.abs(cell.c - centerC) > hlgGridSpec(hull).beamCells * .24) {
        expect(rotation).toBe(cell.c < centerC ? 270 : 90)
      } else expect(rotation).toBe(HLG_PART_BY_ID[partId]!.fixedRotation ?? ((metric ? 90 : 0) + (aft ? 180 : 0)))
    }
    if (cell.c === centerC) continue
    expect(['aa', 'secondary', 'torpedo']).toContain(type)
    expect(design.components.some(other => other.partId === partId && other.barrels === barrels &&
      (other.mountHeight ?? 0) === (mountHeight ?? 0) &&
      other.cell.r === cell.r && other.cell.c + cell.c === centerC * 2)).toBe(true)
  }
}

describe('optimal outfit', () => {
  const battleship = HULL_CATALOG.find(h => h.shipType === 'battleship')!
  const destroyer = HULL_CATALOG.find(h => h.shipType === 'destroyer')!

  it('puts the 127 mm battery ahead of both 100 mm mounts on the three-gun destroyer', () => {
    const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes('destroyer') &&
      !neededResearch(p.partId, 'destroyer', initialProgress()))
    const { design } = optimalOutfit(destroyer, defaultHLGDesign(destroyer), parts, 3)!
    const guns = design.components.filter(c => HLG_PART_BY_ID[c.partId]?.type === 'gun').sort((a, b) => a.cell.r - b.cell.r)
    expect(guns.map(c => c.rotation)).toEqual([0, 0, 180])
    expect(guns.map(c => c.partId)).toEqual(['part.weapon.weapon.gun.127mm.l30',
      'part.weapon.weapon.gun.100mm.l30', 'part.weapon.weapon.gun.100mm.l30'])
    expect(gunObstructions(destroyer, design).size).toBe(0)
    expect(calculateHLGStats(destroyer, design).canDeploy).toBe(true)
  })

  it('splits four mixed guns equally and gives both forward stations to 46 cm turrets', () => {
    const base = defaultHLGDesign(battleship)
    const first = base.components.find(c => c.partId.endsWith('460mm.l45'))
    base.components = base.components.filter(c => c !== first)
    const arranged = arrangeOutfit(battleship, base)!
    const guns = arranged.components.filter(c => HLG_PART_BY_ID[c.partId]?.type === 'gun')
    expect(guns).toHaveLength(4)
    expect(guns.filter(c => c.rotation === 0).map(c => c.partId)).toEqual(Array(2).fill('part.weapon.weapon.gun.460mm.l45'))
    expect(guns.filter(c => c.rotation === 180)).toHaveLength(2)
    expect(weapons(arranged)).toEqual(weapons(base))
    expect(calculateHLGStats(battleship, arranged).canDeploy).toBe(true)
    expect(gunObstructions(battleship, arranged).size).toBe(0)
  })

  it.each([
    ['dd.3', 'torpedo'], ['ca.1', 'torpedo'], ['ca.7', 'gun'], ['bb.8', 'gun'],
    ['cv.1', 'aa'], ['bbv.1', 'gun'], ['ss.1', 'torpedo'], ['ssv.1', 'torpedo'],
  ] as const)(
    'prioritizes the class battery and preserves the installed machinery on %s', (id, primary) => {
      const hull = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.' + id)!
      expect(armamentProfile(hull).priority[0]).toBe(primary)
      const progress = initialProgress()
      const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, progress) ||
        (id === 'bb.8' && !!p.engineType))
      let design = fastMachinery(hull, defaultHLGDesign(hull), parts)!
      const stats = calculateHLGStats(hull, design)
      const fitted = design.components.filter(c => c.category === 'weapon')
        .reduce((sum, c) => sum + mountedWeight(HLG_PART_BY_ID[c.partId]!, c.barrels), 0)
      expect(stats.maxWeight - stats.totalWeight + fitted).toBeGreaterThanOrEqual(
        Math.round(stats.maxWeight * armamentProfile(hull).reserve))
      const systems = (d: HLGDesign) => d.components.filter(c => ['bridge', 'boiler', 'turbine', 'funnel'].includes(c.category))
      const installed = structuredClone(systems(design))
      for (const turn of [0, 3]) {
        design = optimalOutfit(hull, design, parts, turn)!.design
        expect(systems(design)).toEqual(installed)
        expect(weapons(design).length).toBeGreaterThan(0)
        expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
        expect(new Set(design.components.map(c => c.instanceId)).size).toBe(design.components.length)
        if (turn !== 0) continue
        const { topR, lengthCells, centerC } = hlgGridSpec(hull)
        const battery = design.components.filter(c => {
          const part = HLG_PART_BY_ID[c.partId]!
          return primary === 'torpedo' ? isTorpedoRack(part) : part.type === primary
        })
        const rows = battery.map(c => (c.cell.r - topR) / lengthCells)
        expect(rows.length).toBeGreaterThanOrEqual(2)
        if (id === 'ca.1') expect(rows.some(r => r > .5)).toBe(true)
        if (id === 'ca.7' || id === 'ss.1') {
          expect(Math.min(...rows)).toBeLessThan(.5)
          expect(Math.max(...rows)).toBeGreaterThan(.5)
        }
        if (id === 'cv.1') expect(battery.every(c => c.cell.c > centerC)).toBe(true)
        if (id === 'bbv.1' || id === 'ssv.1') expect(Math.max(...rows)).toBeLessThan(.6)
      }
    })

  it('fits a full battery before spending the remaining weight on powerful models', () => {
    const hull = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.bb.8')!
    const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes(hull.shipType))
    const powered = fastMachinery(hull, defaultHLGDesign(hull), parts)!
    const systems = (d: HLGDesign) => d.components.filter(c => ['bridge', 'boiler', 'turbine', 'funnel'].includes(c.category))
    const installed = structuredClone(systems(powered))
    const { design } = optimalOutfit(hull, powered, parts)!
    const count = (role: string) => design.components.filter(c => HLG_PART_BY_ID[c.partId]?.type === role).length
    expect(systems(design)).toEqual(installed)
    expect(count('gun')).toBeGreaterThanOrEqual(5)
    expect(count('aa')).toBeGreaterThanOrEqual(20)
    expect(count('secondary')).toBeGreaterThanOrEqual(2)
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
  })

  it('rebuilds a partial battery with single mounts when the starter set is unavailable', () => {
    const hull = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.bb.8')!
    const gun = 'part.weapon.weapon.gun.406mm.l30'
    const parts = HLG_PARTS.filter(p => p.category !== 'weapon' || p.partId === gun)
    const stock = defaultHLGDesign(hull)
    const powered = fastMachinery(hull, { ...stock, components: stock.components.filter(c => c.category !== 'weapon') }, parts)!
    const { design } = optimalOutfit(hull, powered, parts)!
    const battery = design.components.filter(c => c.category === 'weapon')
    expect(battery.length).toBeGreaterThanOrEqual(2)
    expect(battery.every(c => c.partId === gun && c.barrels === 1)).toBe(true)
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
  })

  it('leaves room for a heavy main battery and distributed AA on an unarmed Japanese battleship VIII', () => {
    const hull = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.bb.8')!
    const gun = 'part.weapon.weapon.gun.406mm.l30'
    const progress = initialProgress()
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, progress) ||
      [gun, 'part.nuclear.5', 'part.turbine.7'].includes(p.partId))
    const stock = defaultHLGDesign(hull)
    const bare = { ...stock, components: stock.components.filter(c => c.category !== 'weapon') }
    const powered = fastMachinery(hull, bare, parts)!
    const { maxWeight, totalWeight } = calculateHLGStats(hull, powered)
    expect(totalWeight).toBeLessThanOrEqual(maxWeight * .7)
    const installed = structuredClone(powered.components)
    const { design } = optimalOutfit(hull, powered, parts, 2)!
    expect(design.components).toEqual(expect.arrayContaining(installed))
    expect(design.components.filter(c => c.partId === gun).length).toBeGreaterThanOrEqual(4)
    const aa = design.components.filter(c => HLG_PART_BY_ID[c.partId]?.type === 'aa')
    expect(aa.length).toBeGreaterThanOrEqual(20)
    expect(gunObstructions(hull, design).size).toBe(0)
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
  })

  it('reaches each class speed band with the stock armament and fully researched machinery', () => {
    const bands = new Map<string, [number, number]>([
      ['駆逐艦', [80, 100]], ['軽巡洋艦', [70, 85]], ['重巡洋艦', [60, 75]], ['戦艦', [50, 65]],
      ['空母', [65, 80]], ['潜水艦', [60, 75]], ['潜水空母', [55, 70]], ['航空戦艦', [50, 65]],
    ])
    for (const hull of [...HULL_CATALOG, ...NATIONAL_HULLS]) {
      const family = hull.national?.family ?? (hull.shipType === 'destroyer' ? '駆逐艦'
        : hull.shipType === 'battleship' ? '戦艦' : hull.className === '軽巡洋艦' ? '軽巡洋艦' : '重巡洋艦')
      const band = bands.get(family)
      if (!band) throw new Error(`Missing speed band for ${family}`)
      const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes(hull.shipType))
      const next = fastMachinery(hull, defaultHLGDesign(hull), parts)!
      const stats = calculateHLGStats(hull, next)
      expectMachinery(hull, next)
      expect(stats.canDeploy, hull.templateId).toBe(true)
      expect(stats.speed, hull.templateId).toBeGreaterThanOrEqual(band[0])
      // Symmetric rows fit a seventeenth turbine on the largest submarines.
      if (hull.templateId.endsWith('.ss.mega')) {
        expect(stats.shaftPower).toBe(17 * 270)
        expect(stats.speed).toBeCloseTo(73.37, 2)
      } else expect(stats.speed, hull.templateId).toBeLessThanOrEqual(band[1])
      if (hull.templateId === 'hull.national.jp.bb.8') {
        const machinery = next.components.filter(c => HLG_PART_BY_ID[c.partId]?.engineType)
        const occupied = machinery.reduce((sum, c) => {
          const { w, h } = HLG_PART_BY_ID[c.partId]!.footprint
          return sum + w * h
        }, 0)
        expect(occupied / machineryRoom(hull).length).toBeGreaterThan(.4)
        expect(stats.speed).toBeGreaterThanOrEqual(60)
      }
    }
  }, 30000)

  it('prefers the newest feasible engine in each family, even over a faster installed drive', () => {
    const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes('battleship')).reverse()
    const steamOnly = parts.filter(p => p.engineType !== 'nuclear' && p.engineType !== 'gas')
    const noReactors = parts.filter(p => p.engineType !== 'nuclear')
    const engines = (d: HLGDesign) => [...new Set(d.components
      .filter(c => HLG_PART_BY_ID[c.partId]?.engineType).map(c => c.partId))].sort()
    const steam = fastMachinery(battleship, defaultHLGDesign(battleship), steamOnly)!
    expectMachinery(battleship, steam)
    const boilers = steam.components.filter(c => c.category === 'boiler')
    expect(steam.components.some(c => c.category === 'funnel' && boilers.some(b => b.cell.r === c.cell.r))).toBe(true)
    expect(engines(steam)).toEqual(['part.boiler.7', 'part.turbine.7'])
    const gas = fastMachinery(battleship, steam, noReactors)!
    expectMachinery(battleship, gas)
    expect(engines(gas)).toEqual(['part.gas.5'])
    const first = fastMachinery(battleship, gas, [...noReactors, HLG_PART_BY_ID['part.nuclear.1']!])!
    expect(engines(first)).toEqual(['part.nuclear.1', 'part.turbine.7'])
    expect(calculateHLGStats(battleship, first).speed).toBeLessThan(calculateHLGStats(battleship, gas).speed)
    const latest = fastMachinery(battleship, first, parts)!
    expect(engines(latest)).toEqual(['part.nuclear.5', 'part.turbine.7'])
    const { topR, lengthCells } = hlgGridSpec(battleship)
    const reversed = { ...latest, components: latest.components.map(c => HLG_PART_BY_ID[c.partId]?.engineType
      ? { ...c, cell: { ...c.cell, r: 2 * topR + lengthCells - 2 - c.cell.r } } : c) }
    expect(calculateHLGStats(battleship, reversed).canDeploy).toBe(true)
    const corrected = fastMachinery(battleship, reversed, parts)!
    expectMachinery(battleship, corrected)
    expect(fastMachinery(battleship, corrected, parts)).toBe(corrected)
    const noSteamDrive = parts.filter(p => p.engineType !== 'turbine')
    expect(engines(fastMachinery(battleship, gas, noSteamDrive)!)).toEqual(['part.gas.5'])
    const legacy = { ...latest, components: latest.components.filter(c => c.partId !== 'part.turbine.7') }
    expect(calculateHLGStats(battleship, legacy).canDeploy).toBe(false)
    expect(engines(fastMachinery(battleship, legacy, parts)!)).toEqual(engines(latest))
    expect(latest.components.some(c => c.category === 'funnel')).toBe(false)
    expect(fastMachinery(battleship, latest, parts)).toBe(latest)
  })

  it('tries an older model before switching families when the newest is too heavy', () => {
    const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes('destroyer'))
    const base = defaultHLGDesign(destroyer)
    const heavy = parts.map(p => p.partId === 'part.nuclear.5' ? { ...p, weight: 100000 } : p)
    const fallback = fastMachinery(destroyer, base, heavy)!
    expect(fallback.components.some(c => c.partId === 'part.nuclear.4')).toBe(true)
    const gas = fastMachinery(destroyer, base, heavy.filter(p => p.engineType !== 'nuclear' || p.partId === 'part.nuclear.5'))!
    expect(gas.components.some(c => c.partId === 'part.gas.5')).toBe(true)
  })

  it.each([destroyer, battleship])('speeds up $templateId without moving weapons or bridges', hull => {
    const progress = initialProgress()
    const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes(hull.shipType) && !neededResearch(p.partId, hull.shipType, progress))
    const base = defaultHLGDesign(hull)
    const next = fastMachinery(hull, base, parts)!
    const stats = calculateHLGStats(hull, next)
    expect(stats.warnings).toEqual([])
    expect(stats.speed).toBeGreaterThan(calculateHLGStats(hull, base).speed)
    expect(stats.boilerPowerProvided).toBeGreaterThanOrEqual(stats.turbinePowerRequired + stats.auxPowerRequired)
    const retained = (d: HLGDesign) => d.components.filter(c => !['turbine', 'boiler', 'funnel'].includes(c.category))
    expect(retained(next)).toEqual(retained(base))
    expect(fastMachinery(hull, next, parts)).toBe(next)
  })

  it('fits more than one drive when extra thrust outweighs the additional mass', () => {
    const base = defaultHLGDesign(destroyer)
    const next = fastMachinery(destroyer, base, HLG_PARTS.filter(p => p.allowedShipClasses.includes('destroyer')))!
    const stats = calculateHLGStats(destroyer, next)
    const single = { ...base, components: base.components.filter(c => c.category !== 'boiler').map(c =>
      c.category === 'turbine' ? { ...c, partId: 'part.gas.5' } : c) }
    expect(stats.canDeploy).toBe(true)
    expect(stats.shaftPower).toBeGreaterThan(150)
    expect(stats.speed).toBeGreaterThan(calculateHLGStats(destroyer, single).speed)
    expect(fastMachinery(destroyer, next, HLG_PARTS.filter(p => p.allowedShipClasses.includes('destroyer')))).toBe(next)
  })

  it('refits the Japanese battleship with researched triple guns and a complete plant', () => {
    const hull = NATIONAL_HULLS.find(h => h.templateId === 'hull.national.jp.bb.1')!
    const progress = initialProgress()
    const parts = HLG_PARTS.filter(p => p.allowedShipClasses.includes(hull.shipType) && !neededResearch(p.partId, hull.shipType, progress))
    const stock = optimalOutfit(hull, defaultHLGDesign(hull), parts, 3)!.design
    const gun = 'part.weapon.weapon.gun.410mm.l30'
    expect(weapons(stock)).not.toContain(gun)
    parts.push(HLG_PART_BY_ID[gun]!)
    const { design, mode } = optimalOutfit(hull, stock, parts, 3)!
    expect(mode).toBe('aa')
    expect(design.components.filter(c => c.partId === gun && c.barrels === 3)).toHaveLength(5)
    expect(design.components.some(c => c.partId === 'part.bridge.bb')).toBe(true)
    expect(calculateHLGStats(hull, design)).toMatchObject({ canDeploy: true, defenseScheme: '集中防御' })
    expect(gunObstructions(hull, design).size).toBe(0)
    // Dedicated machinery refits may use off-axis funnels to gain more speed.
    const refit = fastMachinery(hull, design, parts)!
    expect(weapons(refit)).toEqual(weapons(design))
    expect(calculateHLGStats(hull, refit).speed).toBeGreaterThanOrEqual(calculateHLGStats(hull, design).speed)
    expect(fastMachinery(hull, refit, parts)).toBe(refit)
  })

  it('uses the latest available bridge, exhaust and steam models as one deployable set', () => {
    const progress = initialProgress()
    const upgrades = ['part.bridge.dd.front.jp.mkalpha', 'part.funnel.small.7', 'part.boiler.7', 'part.turbine.7']
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, destroyer.shipType, progress) ||
      upgrades.includes(p.partId) || p.partId === 'part.boiler.heavy' || p.partId === 'part.turbine.heavy')
    const design = optimalOutfit(destroyer, defaultHLGDesign(destroyer), parts)!.design
    expect(calculateHLGStats(destroyer, design).canDeploy).toBe(true)
    const systems = design.components.filter(c => c.category !== 'weapon' && c.category !== 'aux').map(c => c.partId)
    expect(new Set(systems)).toEqual(new Set(upgrades))
    expect(systems.filter(id => id === 'part.funnel.small.7')).toHaveLength(2)
    const { design: alternative, mode } = optimalOutfit(destroyer, design, parts)!
    // Turn zero repeats the balanced outfit, so the planner skips to the mine plan.
    expect(mode).toBe('mine')
    expect(weapons(alternative)).not.toEqual(weapons(design))
    expect(alternative.components.map(c => c.partId)).toEqual(expect.arrayContaining(upgrades))
  })

  it.each(['gas', 'nuclear'])('fits the latest researched %s engine with its required machinery', type => {
    const progress = initialProgress()
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, battleship.shipType, progress) || p.engineType === type)
    const design = optimalOutfit(battleship, defaultHLGDesign(battleship), parts)!.design
    expect(calculateHLGStats(battleship, design).canDeploy).toBe(true)
    const engines = design.components.filter(c => HLG_PART_BY_ID[c.partId]?.engineType).map(c => c.partId)
    expect([...new Set(engines)].sort()).toEqual(type === 'gas' ? ['part.gas.5'] : ['part.nuclear.5', 'part.turbine.light'])
    expect(design.components.filter(c => c.category === 'funnel')).toHaveLength(type === 'gas' ? 1 : 0)
  })

  it.each(HULL_CATALOG.filter(h => h.shipType === 'battleship'))('staggers mirrored pulse batteries on $templateId', hull => {
    const progress = initialProgress()
    progress.equipment = ['defense-1', 'defense-2']
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, progress))
    const design = optimalOutfit(hull, defaultHLGDesign(hull), parts)!.design
    const mounts = design.components.filter(c => c.partId.endsWith('.pulse.30mm'))
    const { centerC } = hlgGridSpec(hull)
    expect(mounts.length).toBeGreaterThanOrEqual(4)
    expect(new Set(mounts.map(c => c.cell.r)).size).toBeGreaterThanOrEqual(2)
    expect(new Set(mounts.map(c => Math.abs(c.cell.c - centerC))).size).toBeGreaterThanOrEqual(2)
    expectOrganized(hull, design)
    expect(gunObstructions(hull, design).size).toBe(0)
    expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
    expect(weapons(optimalOutfit(hull, design, parts)!.design)).not.toEqual(weapons(design))
  })

  it.each([destroyer, battleship])('cycles combinations without adding a combined sensor over installed sensors on $templateId', hull => {
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, initialProgress()) ||
      p.seriesId === 'part.aux.sonar')
    const seen = new Set<string>()
    let design = defaultHLGDesign(hull)
    for (let turn = 0; turn < 5; turn++) {
      design = optimalOutfit(hull, design, parts, turn)!.design
      expect(calculateHLGStats(hull, design).canDeploy).toBe(true)
      const aux = design.components.filter(c => c.category === 'aux')
      expect(aux.map(c => c.partId).sort()).toEqual(['part.aux.acoustic', 'part.aux.radar'])
      seen.add(weapons(design).join())
    }
    expect(seen.size).toBe(5)
  })

  it('retains an installed jammer without adding a conflicting auxiliary', () => {
    const jammer = HLG_PART_BY_ID['part.aux.radio-jammer.mk1']!
    const current = equipAuxiliary(destroyer, defaultHLGDesign(destroyer), jammer)
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, destroyer.shipType, initialProgress()) ||
      p === jammer || p.partId === 'part.aux.drain')
    const next = optimalOutfit(destroyer, current, parts)!.design
    const ids = next.components.map(c => c.partId)
    expect(ids).toContain(jammer.partId)
    expect(ids).not.toContain('part.aux.drain')
    expect(calculateHLGStats(destroyer, next).canDeploy).toBe(true)
  })

  it('uses researched weapons and keeps armor and auxiliary equipment', () => {
    const progress = initialProgress()
    progress.equipment = equipmentTrees.flatMap(tree => tree.nodes.map(n => n.id))
    const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, battleship.shipType, progress))
    const current = equipAuxiliary(battleship, defaultHLGDesign(battleship), HLG_PART_BY_ID['part.aux.radar']!)
    current.armorPlan.belt = '10cm'
    const snapshot = structuredClone(current)
    const next = optimalOutfit(battleship, current, parts)!.design
    expectOrganized(battleship, next)
    expect(current).toEqual(snapshot)
    expect(next.armorPlan).toEqual(current.armorPlan)
    expect(next.components).toContainEqual(current.components.at(-1))
    const start = initialProgress()
    expect(next.components.some(c => neededResearch(c.partId, battleship.shipType, start))).toBe(true)
    const stats = calculateHLGStats(battleship, next)
    expect(stats.canDeploy).toBe(true)
    const loadout = hlgDesignToLoadout(battleship, next)
    const mission = createInitialState(battleship.shipType, 1, loadout, battleship.templateId,
      stats.armorDefense, undefined, undefined, stats.speed)
    const ship = mission.entities.get('ship.player') as ShipEntity
    expect(ship.maxSpeed * KNOTS_PER_UNIT).toBeCloseTo(stats.speed)
    expect(ship.weapons.map(w => w.id)).toEqual(loadout.map(w => w.id))
    const legacy = createInitialState(battleship.shipType, 1, loadout, battleship.templateId, stats.armorDefense)
    const legacyShip = legacy.entities.get('ship.player') as ShipEntity
    expect(legacyShip.maxSpeed).toBeCloseTo(battleship.maxSpeed / (1 + stats.armorDefense * ARMOR_WEIGHT_K))
  })

  it('leaves the original intact when retained equipment is unavailable', () => {
    const radar = HLG_PART_BY_ID['part.aux.radar']!
    const current = equipAuxiliary(battleship, defaultHLGDesign(battleship), radar)
    const snapshot = structuredClone(current)
    expect(optimalOutfit(battleship, current, HLG_PARTS.filter(p => p !== radar))).toBeNull()
    expect(current).toEqual(snapshot)
  })

  for (const hull of [...HULL_CATALOG, ...NATIONAL_HULLS.filter(h => /\.jp\.dd\.(2|twin)$/.test(h.templateId))]) {
    it(hull.templateId, () => {
      const progress = initialProgress()
      const parts = HLG_PARTS.filter(p => !neededResearch(p.partId, hull.shipType, progress))
      const standard = defaultHLGDesign(hull, 'starter')
      const before = calculateHLGStats(hull, standard)
      const empty = { ...standard, components: [] }
      const design = optimalOutfit(hull, empty, parts)!.design
      expectOrganized(hull, design)
      expect(empty.components).toEqual([])
      expect(design.hullTemplateId).toBe(hull.templateId)
      const after = calculateHLGStats(hull, design)
      expect(after.speed).toBeGreaterThan(before.speed)
      expect(after.warnings).toEqual([])
      expect(after.boilerPowerProvided).toBeGreaterThanOrEqual(after.turbinePowerRequired + after.auxPowerRequired)
      expect(after.totalFirepower).toBeGreaterThan(before.totalFirepower)
      expect(after.totalAntiAir).toBeGreaterThan(before.totalAntiAir)
      expect(design.components.every(c => parts.some(p => p.partId === c.partId))).toBe(true)
      expect(hlgDesignToLoadout(hull, design).flatMap(w => w.mounts)).toHaveLength(
        design.components.filter(c => c.category === 'weapon').length)
      expect(weapons(optimalOutfit(hull, design, parts)!.design)).not.toEqual(weapons(design))
    })
  }
})
