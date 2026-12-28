import type { CombatEvent, ProjectileEntity, Vec3 } from '../simulation/types'
import type { ChaseCamera } from './chase-camera'

export interface BattleLayer {
  ctx: CanvasRenderingContext2D
  chase?: ChaseCamera
  night?: boolean
  detailedSites?: ReadonlySet<string>
  modelledShells?: ReadonlySet<ProjectileEntity>
  volumetric?: ReadonlySet<CombatEvent>
  iso: { scale: number; tiltFactor: number }
  project: (x: number, y: number) => [number, number]
}

export function elevatedPoint(project: BattleLayer['project'], point: Vec3, scale: number): [number, number] {
  const [x, y] = project(point.x, point.y)
  return [x, y - point.z * scale]
}

export function surfaceScale(view: BattleLayer, { x, y }: { x: number; y: number }): number {
  return view.chase?.scaleAt(x, y) ?? view.iso.scale
}

export function signedNoise(x: number, y: number, salt: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453
  return (n - Math.floor(n)) * 2 - 1
}

export function renderTargetLabel(ctx: CanvasRenderingContext2D, name: string, cx: number, barY: number, color = '#ffda91') {
  ctx.save()
  ctx.font = 'bold 12px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.lineWidth = 3
  ctx.strokeStyle = '#12191e'
  ctx.strokeText(name, cx, barY - 4)
  ctx.fillStyle = color
  ctx.fillText(name, cx, barY - 4)
  ctx.restore()
}
