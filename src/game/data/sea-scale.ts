// Original 24 km chart coordinates to metres in the playable theatre.
export const CHART_SCALE = 4
export const WORLD_SIZE = 24_000 * CHART_SCALE
export const WORLD_DIAGONAL = Math.ceil(WORLD_SIZE * Math.SQRT2)

export type ChartOrigin = { x: number; y: number }

export function chartPoint(origin: ChartOrigin, x: number, y: number) {
  return { x: origin.x + x * CHART_SCALE, y: origin.y + y * CHART_SCALE }
}

export function chartPatrols(origin: ChartOrigin, stations: [number, number][]): [number, number][] {
  return stations.map(([x, y]) => {
    const point = chartPoint(origin, x, y)
    return [point.x, point.y]
  })
}
