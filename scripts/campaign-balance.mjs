import { createServer } from 'vite'

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: { port: 0 }, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
const load = path => vite.ssrLoadModule('/src/' + path + '.ts')
try {
  const { initialProgress, outfitFleet } = await load('game/campaign/progress')
  const { HULL_CATALOG } = await load('game/data/hull-catalog')
  const { defaultHLGDesign, calculateHLGStats, designLayoutFromHLG } = await load('designer/hlg-system')
  const { designToLoadout, designTowerMount } = await load('designer/data')
  const { createInitialState, STATIC_DATA } = await load('game/data/masterdata')
  const { withTurretGeometry } = await load('game/rendering/turret-geometry')
  const { createRngStreams } = await load('game/simulation/random')
  const { combatStep } = await load('game/simulation/combat')
  const { TICKS_PER_SECOND } = await load('game/simulation/ticker')
  const [first = 1, last = STATIC_DATA.stages.length, trials = 3] = process.argv.slice(2).map(Number)
  if (![first, last, trials].every(Number.isSafeInteger) || first < 1 || last > STATIC_DATA.stages.length ||
    first > last || trials < 1) throw new Error('Expected first stage, last stage and trial count (e.g. 1 30 3)')
  const fleet = ['guard', 'aa', 'torpedo']
  console.log('stage,profile,seed,result,seconds,hp,kills,left,escorts')
  for (let stage = first; stage <= last; stage++) {
    for (const profile of ['line', 'solo']) {
      const type = profile === 'solo' || stage <= 2 ? 'destroyer' : stage <= 6 ? 'cruiser' : 'battleship'
      const hull = HULL_CATALOG.find(h => h.shipType === type)
      const design = defaultHLGDesign(hull)
      const stats = calculateHLGStats(hull, design)
      if (!stats.canDeploy) throw new Error(hull.name + stats.warnings)
      const level = profile === 'solo' ? 0 : Math.min(5, Math.floor((stage - 1) / 6))
      const progress = { ...initialProgress(), stage, unlocked: stage, shipClass: type,
        levels: { guns: level, hull: level, reload: level },
        escorts: profile === 'solo' ? [] : fleet.slice(0, Math.floor(stage / 3)) }
      const mission = createInitialState(type, stage, designToLoadout(design, hull), hull.templateId,
        stats.armorDefense, designTowerMount(hull, design), designLayoutFromHLG(hull, design), stats.speed)
      const start = withTurretGeometry(outfitFleet(mission, progress, design, stats))
      for (let i = 0; i < trials; i++) {
        const seed = 12345 + stage * 1009 + i * 9973
        const rng = createRngStreams(seed)
        let s = structuredClone(start)
        while (s.missionResult === 'none' && s.tick < (s.extraction
          ? s.extraction.startedTick + 150 * TICKS_PER_SECOND
          : 180 * TICKS_PER_SECOND)) s = combatStep(s, [], rng, STATIC_DATA)
        const p = s.entities.get('ship.player')
        const alive = [...s.entities.values()].filter(e => e.kind === 'ship' && !e.destroyed)
        console.log([stage, profile, seed, s.missionResult, Math.round(s.tick / TICKS_PER_SECOND),
          Math.round(100 * p.hp / p.maxHp), s.metrics.enemiesDestroyed, alive.filter(e => e.team === 'enemy').length,
          alive.filter(e => e.id.startsWith('ship.escort.')).length].join(','))
      }
    }
  }
} finally {
  await vite.close()
}
