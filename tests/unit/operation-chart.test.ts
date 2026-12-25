import { expect, it } from 'vitest'
import { campaignStages } from '../../src/game/data/campaign-stages'
import type { Approach } from '../../src/game/data/approach'
import { OperationChart } from '../../src/game/ui/operation-chart'

it('refreshes the same sea after switching entry lanes and projects range at the rendezvous', () => {
  const chart = new OperationChart()
  const sea = campaignStages[0]!
  const station = sea.deployment
  function draw(approachRoute: Approach, offset: number) {
    const deployment = { ...station, x: station.x + offset, y: station.y + 500 }
    const positions: number[][] = []
    const circles: number[][] = []
    const labels: string[] = []
    const target = {
      canvas: { width: 1200, height: 800 },
      translate: (x: number, y: number) => positions.push([x, y]),
      arc: (x: number, y: number) => circles.push([x, y]),
      fillText: (label: string) => labels.push(label),
    }
    const ctx = new Proxy(target, { get: (obj, key) => obj[key as keyof typeof obj] ?? (() => {}) })
    chart.renderExpanded(ctx as unknown as CanvasRenderingContext2D, {
      ...sea, approachRoute, deployment, entryPath: [station],
    }, [])
    return { own: positions[0]!, range: circles[0]!, labels }
  }
  const left = draw('flank', -300)
  const right = draw('direct', 300)
  expect(left.labels).toContain('矢印は進入経路　迂回（易）')
  expect(right.labels).toContain('矢印は進入経路　正面（難）')
  expect(left.own[0]).toBeLessThan(left.range[0]!)
  expect(right.own[0]).toBeGreaterThan(right.range[0]!)
})
