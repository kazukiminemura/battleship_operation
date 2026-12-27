import lanes from './approach-lanes.json'
import { chartPoint } from './sea-scale'
import type { StageDefinition } from './masterdata'

export type Approach = 'flank' | 'standard' | 'direct'
export const approachFirepower = { flank: .8, standard: 1, direct: 1.2 }

// Each chart has three water routes, ordered standard/direct/flank. The final
// row belongs to the night reef channel. The original station stays fixed.
const index = { standard: 0, direct: 1, flank: 2 }
const cache = new WeakMap<StageDefinition, Partial<Record<Approach, StageDefinition>>>()

export function approachStage(stage: StageDefinition, route: Approach): StageDefinition {
  const charts = cache.get(stage) ?? {}
  if (charts[route]) return charts[route]!
  const row = stage.stage === 1 && stage.weather === 'night' ? lanes.length - 1 : stage.stage - 1
  const points = lanes[row]![index[route]]!.map(([x, y]) => chartPoint(stage.origin, x!, y!))
  const origin = points.shift()!
  points.push({ x: stage.deployment.x, y: stage.deployment.y })
  const angle = Math.atan2(points[0]!.y - origin.y, points[0]!.x - origin.x)
  const chart = { ...stage, deployment: { ...origin, angle }, approachRoute: route, entryPath: points }
  charts[route] = chart
  cache.set(stage, charts)
  return chart
}
