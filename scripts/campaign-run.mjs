import { makeLoadout } from './campaign-loadout.mjs'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: { port: 0 }, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
// A repeatable bridge response using only player-visible contacts and cooldowns.
function bridgeOrders(state, second) {
  if (state.engagementTick == null || (state.tick - state.engagementTick) % second) return []
  const ship = state.entities.get('ship.player')
  const orders = []
  if (state.rush?.charge === 100 && !state.rush.armed) orders.push('rush')
  if (!ship.damageControl?.cooldown && [...state.detectedByPlayer].some(id => {
    const e = state.entities.get(id)
    return e?.kind === 'ship' && !e.destroyed && Math.hypot(ship.pos.x - e.pos.x, ship.pos.y - e.pos.y) <= 2500
  })) orders.push('smoke')
  return orders.map(type => ({ type, actorId: ship.id, tick: state.tick + 1 }))
}

const load = path => vite.ssrLoadModule('/src/' + path + '.ts')
try {
  const { initialProgress, outfitFleet, invest, investSpecialty, settleMission } = await load('game/campaign/progress')
  const { HULL_CATALOG } = await load('game/data/hull-catalog')
  const prepare = await makeLoadout(load)
  const { stepDetection } = await load('game/simulation/detection')
  const { calculateHLGStats, designLayoutFromHLG } = await load('designer/hlg-system')
  const { designToLoadout, designTowerMount } = await load('designer/data')
  const { createInitialState, STATIC_DATA } = await load('game/data/masterdata')
  const { withTurretGeometry } = await load('game/rendering/turret-geometry')
  const { createRngStreams } = await load('game/simulation/random')
  const { combatStep } = await load('game/simulation/combat')
  const { TICKS_PER_SECOND } = await load('game/simulation/ticker')
  const { developShip } = await load('game/campaign/ship-research')
  const { developEquipment, toggleRefit } = await load('game/campaign/equipment')
  const { sortieStage } = await load('game/campaign/career')
  const [trial = 0, last = STATIC_DATA.stages.length] = process.argv.slice(2).map(Number)
  if (![trial, last].every(Number.isSafeInteger) || trial < 0 || last < 1 || last > STATIC_DATA.stages.length)
    throw Error('Expected seed index and optional last stage')
  const approach = process.argv[4] ?? 'standard'
  if (!['standard','direct','flank'].includes(approach)) throw Error('Unknown approach')
  let p = { ...initialProgress(), approach }
  console.log('stage,seed,ship,levels,part,spent,earned,credits,result,seconds,hp,kills,escorts,operation,route,entrySeconds,orders,equipmentSpent,exitSeconds')
  for (let stage = 1, attempt = 0; stage <= last;) {
    if (stage !== p.stage || stage !== p.unlocked) throw Error('Progress mismatch at ' + stage)
    // Retry with bridge orders first, then change route and screen.
    const options = [approach, ...['flank','standard','direct'].filter(a => a !== approach)]
    p.approach = options[Math.max(0, attempt - 1) % options.length]
    const cash = p.credits
    if (stage >= 3) p = developShip(p, 'cruiser')
    if (stage >= 7) p = developShip(p, 'battleship')
    for (const key of ['guns', 'reload', 'hull']) {
      while (p.levels[key] < [6, 10, 17, 29, 48].filter(from => stage >= from).length) {
        const next = invest(p, key)
        if (next === p) break
        p = next
      }
    }
    if (stage >= 15) p = investSpecialty(p, 'main-shell')
    if (stage >= 20) p = investSpecialty(p, 'bulkheads')
    for (const [at, id] of [[11,'escort-1'],[14,'escort-2'],[17,'escort-3'],[21,'escort-4'],[24,'escort-5'],
      [26,'frame-1'],[28,'frame-2'],[31,'frame-4'],[34,'forward-1'],[37,'forward-3'],[40,'forward-5'],
      [60,'support-1'],[60,'support-2'],[60,'support-4']]) {
      if (stage < at || p.equipment.includes(id)) continue
      p = developEquipment(p, id)
      if (!id.startsWith('escort')) p = toggleRefit(p, id)
    }
    const fleet = [['escort-4','escort-1','guard'],['escort-3','aa'],['escort-5','escort-2','torpedo']]
    p.escorts = fleet.slice(0, stage >= 3 ? 3 : 0).map(ids => ids.find(id => !id.startsWith('escort') || p.equipment.includes(id)))
    const parts = ['storm-radar','flagship-control','core','sight','loader']
    if (attempt > options.length) {
      p.escorts.reverse()
      parts.shift() // Trade radar for the previous flagship's armour and firepower.
    }
    p.equipped = parts.find(id => p.owned.includes(id)) ?? null
    const type = p.shipClass
    const hull = HULL_CATALOG.find(h => h.shipType === type)
    const loadout = prepare(p, hull, stage)
    const { design } = loadout
    const equipmentSpent = p.credits - loadout.progress.credits
    p = loadout.progress
    const stats = calculateHLGStats(hull, design)
    if (!stats.canDeploy || p.credits < 0) throw Error(hull.name + stats.warnings)
    const mission = createInitialState(type, sortieStage(p, stage), designToLoadout(design, hull), hull.templateId,
      stats.armorDefense, designTowerMount(hull, design), designLayoutFromHLG(hull, design), stats.speed)
    let s = stepDetection(withTurretGeometry(outfitFleet(mission, p, design, stats)))
    const seed = 12345 + stage * 1009 + trial * 9973
    const rng = createRngStreams(seed)
    while (s.missionResult === 'none') {
      const deadline = s.extraction ? s.extraction.startedTick + 150 * TICKS_PER_SECOND
        : (s.engagementTick ?? 120 * TICKS_PER_SECOND) + 210 * TICKS_PER_SECOND
      if (s.tick >= deadline) break
      s = combatStep(s, attempt ? bridgeOrders(s, TICKS_PER_SECOND) : [], rng, STATIC_DATA)
    }
    const ship = s.entities.get('ship.player')
    const escorts = [...s.entities.values()].filter(e => e.id.startsWith('ship.escort.') && !e.destroyed)
    const next = settleMission(p, s, design, rng.loot.nextInt(0, 0x7fffffff))
    console.log([stage,seed,type,Object.values(p.levels).join(''),p.equipped,cash-p.credits,next?.reward.credits ?? 0,
      next?.progress.credits ?? p.credits,s.missionResult,Math.round(s.tick/TICKS_PER_SECOND),
      Math.round(100*ship.hp/ship.maxHp),s.metrics.enemiesDestroyed,escorts.length,s.operation?.kind,p.approach,Math.round((s.engagementTick ?? s.tick)/TICKS_PER_SECOND),attempt ? 'FX' : 'auto',equipmentSpent,
      s.extraction ? Math.round((s.tick - s.extraction.startedTick) / TICKS_PER_SECOND) : ''].join(','))
    if (s.missionResult !== 'completed') {
      if (++attempt > options.length * 2) {
        process.exitCode = 1
        break
      }
      // A timeout is an abandoned sortie. Only terminal results have a payout.
      if (next) p = next.progress
      continue
    }
    attempt = 0
    p = next.progress
    if (stage === STATIC_DATA.stages.length && (p.laps !== 1 || p.stage !== 1)) throw Error('Lap not awarded')
    stage++
  }
} finally {
  await vite.close()
}
