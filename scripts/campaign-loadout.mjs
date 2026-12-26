// Refit existing positions only. Spend in priority order, carrying incomplete
// research into the next sortie just as the technology screen does.
const upgrades = [
  [8, 'gun.203mm.l35'],
  [10, 'aa.cruiser'],
  [14, 'gun.280mm.l40'],
  [17, 'torpedo.610mm.dd'],
  [20, 'aa.heavy'],
  [24, 'part.bridge.dd.front.jp'],
  [25, 'part.aux.sonar.mk3'],
  [26, 'part.funnel.small.5'],
  [26, 'part.boiler.4'],
  [26, 'part.turbine.4'],
  [28, 'gun.406mm.l45'],
  [32, 'part.aux.autoload.mk3'],
  [35, 'aa.sam.cl'],
  [38, 'part.funnel.small.7'],
  [38, 'part.boiler.6'],
  [38, 'part.turbine.6'],
  [39, 'gun.460mm.l50'],
  [43, 'part.aux.sonar.mk6'],
  [47, 'part.aux.autoload.mk6'],
  [51, 'gun.460mm.l60'],
  [55, 'part.aux.sonar.mkgamma'],
  [58, 'part.aux.autoload.gamma'],
]

export async function makeLoadout(load) {
  const { developEquipment, equipmentProjects, hasLevel } = await load('game/campaign/equipment')
  const { gunConditions } = await load('game/data/gun-research')
  const { neededResearch } = await load('designer/equipment-access')
  const { defaultHLGDesign, HLG_PART_BY_ID, equipAuxiliary, calculateHLGStats } = await load('designer/hlg-system')
  const levels = equipmentProjects.flatMap(project => project.rewards.flatMap(reward => reward.levels))
  const byId = new Map(levels.map(level => [level.id, level]))

  function buy(progress, id) {
    if (!id || hasLevel(progress.equipment, id)) return progress
    const level = byId.get(id)
    if (!level) throw Error(`Unknown research prerequisite: ${id}`)
    return developEquipment(buy(progress, level.requires), id)
  }

  return (progress, hull, stage) => {
    let design = defaultHLGDesign(hull)
    if (hull.shipType !== 'battleship') return { progress, design }
    for (const [from, key] of upgrades) {
      if (stage < from) break
      const id = key.startsWith('part.') ? key : `part.weapon.weapon.${key}`
      const part = HLG_PART_BY_ID[id]
      const gun = gunConditions.get(id)
      progress = gun ? buy(buy(progress, gun.bore), gun.length) : buy(progress, id)
      if (neededResearch(id, hull.shipType, progress)) break
      if (part.category === 'aux') {
        design = equipAuxiliary(hull, design, part)
      } else if (['funnel', 'boiler', 'turbine'].includes(part.category)) {
        design.components = design.components.map(c => HLG_PART_BY_ID[c.partId].category === part.category
          ? { ...c, partId: id } : c)
      } else if (part.type) {
        design.components = design.components.map(c => HLG_PART_BY_ID[c.partId].type === part.type
          ? { ...c, partId: id, barrels: gun ? c.barrels : part.barrels } : c)
      }
    }
    const stats = calculateHLGStats(hull, design)
    if (!stats.canDeploy || design.components.some(c => neededResearch(c.partId, hull.shipType, progress))) {
      throw Error(`Invalid campaign loadout at stage ${stage}: ${stats.warnings.join(', ')}`)
    }
    return { progress, design }
  }
}
