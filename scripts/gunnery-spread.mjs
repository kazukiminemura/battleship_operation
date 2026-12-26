// node scripts/gunnery-spread.mjs [salvos per case] [project root for a baseline snapshot]
import { createServer } from 'vite'

const salvos = Number(process.argv[2] ?? 1000)
if (!Number.isSafeInteger(salvos) || salvos < 1) throw new Error('Expected a positive integer salvo count')
const vite = await createServer({
  root: process.argv[3] ?? process.cwd(),
  configFile: false,
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
const load = path => vite.ssrLoadModule(`/src/game/${path}.ts`)
try {
  const { createDebugState } = await load('data/masterdata')
  const { systemRatings } = await load('data/system-ratings')
  const { createRngStreams } = await load('simulation/random')
  const { fireWeaponAtSlot } = await load('simulation/weapons')
  const { stepProjectiles } = await load('simulation/projectiles')
  const base = createDebugState('destroyer')
  const player = base.entities.get('ship.player')
  const enemy = [...base.entities.values()].find(e => e.kind === 'ship' && e.team === 'enemy')
  const stationary = { speed: 0, targetSpeed: 0, vel: { x: 0, y: 0, z: 0 } }

  function measure(id, barrels, range, systems) {
    // Zero offsets make range the exact distance from the middle muzzle to the target.
    const gun = { id, type: 'gun', barrels, ammo: 100, cooldownTick: 0, mount: { x: 0, y: 0 },
      muzzle: { extensionM: 0, heightM: 0 } }
    const ship = { ...player, ...stationary, weapons: [gun], systems, traverse: undefined }
    const target = { ...enemy, ...stationary, hp: 100000, maxHp: 100000,
      pos: { ...player.pos, y: player.pos.y - range } }
    const initial = { ...base, entities: new Map([[ship.id, ship], [target.id, target]]), mapObstacles: [] }
    let hits = 0
    for (let seed = 1; seed <= salvos; seed++) {
      const rng = createRngStreams(seed).combat
      let state = fireWeaponAtSlot(initial, ship.id, 0, target.pos, rng)
      const shells = [...state.entities.values()].filter(e => e.kind === 'projectile')
      if (shells.length !== barrels) throw new Error(`Expected ${barrels} shells from ${id} at ${range}m`)
      const ticks = Math.max(...shells.map(shell => shell.lifetime))
      for (let i = 0; i < ticks; i++) {
        state = stepProjectiles({ ...state, tick: state.tick + 1, eventLog: [] }, rng)
        hits += state.eventLog.filter(e => e.type === 'weapon.hit' && e.targetId === target.id).length
        if (shells.every(shell => state.entities.get(shell.id)?.destroyed)) break
      }
    }
    return hits
  }

  console.log('gun,barrels,range_m,fire_delay_gamma,concentration,dispersion_area,shells,hits,hit_percent')
  for (const [gun, counts, ranges] of [
    ['weapon.gun.100mm.l30', [1], [300, 900]],
    ['weapon.gun.406mm.twin', [1, 3], [300, 900, 1500, 2000]],
  ]) {
    for (const barrels of counts) {
      for (const range of ranges) {
        for (const gamma of [false, true]) {
          const systems = systemRatings(gamma ? [{ partId: 'part.aux.fire-delay' }] : [])
          const hits = measure(gun, barrels, range, systems)
          const shots = salvos * barrels
          console.log([gun, barrels, range, gamma, systems.concentration ?? 0, systems.dispersionArea ?? 0,
            shots, hits, (hits * 100 / shots).toFixed(2)].join(','))
        }
      }
    }
  }
} finally {
  await vite.close()
}
