import type { Vec3 } from '../simulation/types'
import type { ChaseCamera } from './chase-camera'

// Both Blender atlases use 13 views, looking at the tail through to the nose.
export function flightColumn(aspect: number) {
  return Math.round(Math.acos(Math.min(1, Math.max(-1, aspect))) * 12 / Math.PI)
}

export type FlightPath = (tick: number) => Vec3

export function flightPose(ctx: CanvasRenderingContext2D, chase: ChaseCamera, age: number, at: FlightPath) {
  const head = at(age)
  if (chase.forwardDistance(head.x, head.y) <= 0) return
  const [x, y] = chase.project(head.x, head.y, head.z)
  if (x < -80 || x > ctx.canvas.width + 80 || y < -80 || y > ctx.canvas.height + 80) return
  const prev = at(Math.max(0, age - 1))
  const next = at(age + 1)
  const eye = chase.camera.position
  const dx = head.x - eye.x, dy = head.y + eye.y, dz = head.z - eye.z
  const vx = next.x - prev.x, vy = next.y - prev.y, vz = next.z - prev.z
  const aspect = (dx * vx + dy * vy + dz * vz) / (Math.hypot(dx, dy, dz) * Math.hypot(vx, vy, vz) || 1)
  const scale = chase.scaleAt(head.x, head.y, head.z)
  const [px, py] = chase.project(prev.x, prev.y, prev.z)
  const [nx, ny] = chase.project(next.x, next.y, next.z)
  return { x, y, scale, aspect, angle: Math.atan2(ny - py, nx - px), speed: Math.hypot(x - px, y - py) }
}
