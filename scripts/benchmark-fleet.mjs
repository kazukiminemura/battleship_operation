import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'

// Time the real fixed ticker and HUD on a fresh 300-unit exercise. Capture
// the ticker only in this Playwright page. No debug API ships in the game.
const name = process.argv[2] || 'latest'
const presets = ['chase', 'chart', 'wide']
const cameras = process.argv.length > 3 ? process.argv.slice(3) : presets
const allowed = [...presets, 'bridge', 'all']
if (!/^[a-zA-Z0-9_-]+$/.test(name) || cameras.some(camera => !allowed.includes(camera))) {
  throw new Error('Usage: node scripts/benchmark-fleet.mjs [run-name] [chase bridge chart wide all]')
}
const seconds = Number(process.env.SECONDS_TO_MEASURE ?? 30)
const width = Number(process.env.WIDTH ?? 1280)
const height = Number(process.env.HEIGHT ?? 720)
const frozenTick = Number(process.env.FREEZE_TICK ?? 0)
const speed = Number(process.env.BATTLE_SPEED ?? 2)
if (!Number.isFinite(seconds) || seconds < 1 || ![width, height].every(n => Number.isSafeInteger(n) && n > 0) ||
    !Number.isSafeInteger(frozenTick) || frozenTick < 0 || ![1, 2, 4].includes(speed)) {
  throw new Error('Use at least 1 second, positive integer dimensions, a non-negative FREEZE_TICK and BATTLE_SPEED 1, 2 or 4')
}
const out = '.vite/fleet-bench/' + name
mkdirSync(out, { recursive: true })
const server = await createServer({
  mode: 'e2e', cacheDir: 'node_modules/.vite-fleet-bench',
  server: { host: '127.0.0.1', port: 4417, watch: null, hmr: false },
})
await server.listen()
const args = process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : ['--enable-gpu']
let browser
try {
  browser = await chromium.launch({ channel: 'chromium', args })
  for (const camera of cameras) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    await page.route('**/src/main.ts*', async route => {
      const response = await route.fetch()
      const source = await response.text()
      if (!source.includes('ticker.start()')) throw new Error('Missing game loop')
      await route.fulfill({ response, body: source.replace('ticker.start()', 'window.bench = { ticker, renderer, state: () => state }') })
    })
    await page.goto(server.resolvedUrls.local[0] + '?debug=map&units=300')
    await page.waitForFunction(() => window.bench)
    const data = await page.evaluate(async ({ camera, seconds, frozenTick, speed }) => {
      const { ticker, renderer, state } = window.bench
      const { onTick, onRender } = ticker.options
      const initialShips = [...state().entities.values()].filter(e => e.kind === 'ship' && !e.destroyed).length
      if (initialShips !== 300 || ticker.options.getSpeed() !== 2) throw new Error('Expected 300 ships at 2x speed')
      for (let clicks = 0; clicks < 2 && ticker.options.getSpeed() !== speed; clicks++) {
        document.querySelector('#combat-speed').click()
      }
      if (ticker.options.getSpeed() !== speed) throw new Error('Could not select speed')
      if (camera === 'bridge') document.querySelector('#bridge-view').click()
      if (camera === 'chase') document.querySelector('#camera-toggle').click()
      if (camera === 'wide') {
        renderer.setZoom(.3)
        renderer.followPlayer = () => renderer.setCamera(10000, 10000)
      }
      if (camera === 'all') {
        // Rendering stress test only. Reveal every hull in a copy of the
        // display snapshot; leave detection, aiming and AI untouched.
        const ids = [...state().entities.values()].filter(e => e.kind === 'ship').map(e => e.id)
        const render = renderer.render.bind(renderer)
        renderer.render = (frame, ...rest) => render({
          ...frame, detectedByPlayer: new Set([...frame.detectedByPlayer, ...ids]),
        }, ...rest)
        renderer.setZoom(.2)
        renderer.followPlayer = () => renderer.setCamera(10900, 10000)
      }
      const frames = []
      let tickMs = 0, steps = 0, start, last
      const startTick = frozenTick || 90
      let frozenAt
      ticker.options.onTick = n => {
        // Keep recording every intermediate hit even when a frame spans multiple ticks.
        if (frozenTick && state().tick >= frozenTick) return
        const t = performance.now()
        onTick(n)
        tickMs += performance.now() - t
        steps++
      }
      return new Promise((resolve, reject) => {
        const watchdog = setTimeout(() => {
          ticker.stop()
          reject(new Error('The game did not finish the benchmark interval'))
        }, 60000 + seconds * 3000 + frozenTick * 100)
        ticker.options.onRender = alpha => {
          const t = performance.now()
          onRender(alpha)
          const end = performance.now()
          const current = state()
          if (frozenTick && current.tick === frozenTick) {
            // Exclude the transition frame and the first second of texture uploads.
            frozenAt ??= t
            if (t - frozenAt < 1000) {
              steps = tickMs = 0
              return
            }
          }
          if (current.tick >= startTick) {
            const three = renderer.threeRenderer
            const info = three.renderer.info
            if (start === undefined) start = t
            if (last !== undefined) {
              let ships = 0, projectiles = 0
              for (const e of current.entities.values()) {
                if (e.kind === 'ship' && !e.destroyed) ships++
                if (e.kind === 'projectile' && !e.destroyed) projectiles++
              }
              frames.push({ elapsed: t - start, delta: t - last, tick: current.tick, steps, tickMs, drawMs: end - t,
                drawn: three.shipVisuals.size, ships, projectiles, calls: info.render.calls, triangles: info.render.triangles,
                geometries: info.memory.geometries, textures: info.memory.textures })
            }
            last = t
            if (t - start >= seconds * 1000 || current.missionResult !== 'none') {
              const gl = three.renderer.getContext()
              const ext = gl.getExtension('WEBGL_debug_renderer_info')
              ticker.stop()
              clearTimeout(watchdog)
              resolve({ initialShips, frozenTick, outcome: current.missionResult, gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), camera, chase: renderer.isChaseCamera(), bridge: renderer.isBridgeCamera(), speed: ticker.options.getSpeed(), frames })
            }
          }
          tickMs = 0
          steps = 0
        }
        ticker.start()
      })
    }, { camera, seconds, frozenTick, speed })
    const { frames, ...metadata } = data
    if (errors.length) throw new Error(errors.join('\n'))
    if (!frames.length || ['chase', 'bridge'].includes(camera) !== data.chase ||
        (camera === 'bridge') !== data.bridge || frames.at(-1).elapsed < seconds * 1000) {
      throw new Error(`Invalid or incomplete ${camera} run after ${frames.at(-1)?.elapsed ?? 0} ms. Battle result ${data.outcome} at tick ${frames.at(-1)?.tick}`)
    }
    if (camera === 'all' && frames.some(f => f.drawn < f.ships)) {
      throw new Error('Some live hulls are outside the overview. Use a 16:9 viewport.')
    }
    const steps = frames.reduce((s, frame) => s + frame.steps, 0)
    if (frozenTick ? steps || frames.some(f => f.tick !== frozenTick) : !steps) throw new Error('Unexpected tick sequence')
    metadata.browser = browser.version()
    metadata.simulationMsPerTick = steps ? +(frames.reduce((s, f) => s + f.tickMs, 0) / steps).toFixed(2) : null
    writeFileSync(out + '/' + camera + '.json', JSON.stringify({ width, height, ...metadata, frames }))
    const values = key => frames.map(f => f[key]).sort((a, b) => a - b)
    const pct = (key, p) => +values(key)[Math.floor((frames.length - 1) * p)].toFixed(2)
    const mean = key => +(frames.reduce((s, f) => s + f[key], 0) / frames.length).toFixed(2)
    const range = key => [pct(key, 0), pct(key, 1)]
    const minFrames = Math.min(...Array.from({ length: Math.floor(seconds) }, (_, i) => frames.filter(f => Math.floor(f.elapsed / 1000) === i).length))
    console.log(JSON.stringify({ ...metadata, width, height, seconds, fps: +(1000 / mean('delta')).toFixed(1), minFrames,
      p95: pct('delta', .95), max: pct('delta', 1), over33: frames.filter(f => f.delta > 34).length,
      ticks: range('tick'), avgTicksMs: mean('tickMs'), p95TicksMs: pct('tickMs', .95), drawMs: mean('drawMs'), p95DrawMs: pct('drawMs', .95),
      ships: range('ships'), drawn: range('drawn'), shots: range('projectiles'), calls: mean('calls'), triangles: mean('triangles'), geo: range('geometries') }))
    await page.screenshot({ path: out + '/' + camera + '.jpg', quality: 95 })
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
