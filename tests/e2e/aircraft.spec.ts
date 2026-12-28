import { test, expect } from '@playwright/test'

test('detected strike aircraft appear over the battlefield and disappear after impact', async ({ page }) => {
  await page.goto('/')
  const counts = await page.evaluate(async () => {
    const { CanvasRenderer } = await import('/src/game/rendering/canvas.ts')
    const { createInitialState } = await import('/src/game/data/masterdata.ts')
    const { stepAircraft } = await import('/src/game/simulation/aircraft.ts')
    const { stepSuperweapon } = await import('/src/game/simulation/superweapon.ts')
    const canvas = document.createElement('canvas')
    document.body.replaceChildren(canvas)
    const renderer = new CanvasRenderer(canvas)
    const ctx = canvas.getContext('2d')!
    const results: Record<string, number> = {}
    const base = createInitialState('destroyer', 31)
    for (const state of [
      stepAircraft({ ...base, tick: 90 }),
      stepAircraft({ ...base, tick: 630 }),
      stepAircraft({ ...createInitialState('destroyer', 32), tick: 90 }),
      stepAircraft({ ...createInitialState('destroyer', 32), tick: 630 }),
      stepAircraft({ ...createInitialState('destroyer', 40), tick: 90 }),
      stepAircraft({ ...createInitialState('destroyer', 40), tick: 630 }),
      stepAircraft({ ...createInitialState('destroyer', 40), tick: 1170 }),
      stepAircraft({ ...base, tick: 150, engagementTick: 0, entryPath: [] }),
      stepAircraft({ ...createInitialState('destroyer', 37), tick: 150, engagementTick: 0, entryPath: [] }),
      stepSuperweapon({ ...createInitialState('destroyer', 50), tick: 90 }),
    ]) {
      for (const plane of state.entities.values()) {
        if (plane.kind !== 'aircraft') continue
        if (!plane.airframe) throw new Error(`Aircraft ${plane.id} has no airframe`)
        renderer.setCamera(plane.pos.x, plane.pos.y)
        const [x, y] = renderer.w2s(plane.pos.x, plane.pos.y)
        state.detectedByPlayer.add(plane.id)
        const pixels = () => {
          renderer.render(state)
          return ctx.getImageData(x - 40, y - 40, 80, 80).data
        }
        const live = pixels()
        state.entities.set(plane.id, { ...plane, phase: 'crashed', destroyed: true, impactTick: state.tick - 60 })
        const gone = pixels()
        results[plane.airframe] = live.reduce((n, v, i) => {
          const after = gone[i]
          if (after === undefined) throw new Error('Incomplete post-impact frame')
          return n + Number(Math.abs(v - after) > 20)
        }, 0)
      }
    }
    return results
  })
  expect(Object.keys(counts).sort()).toEqual(['attacker', 'bomber', 'dive', 'fighter', 'flying-wing', 'gull', 'heavy',
    'naval-jet', 'rocket', 'strike-jet', 'torpedo', 'twin'])
  for (const count of Object.values(counts)) expect(count).toBeGreaterThan(80)
})
