import type { hudLayout } from '../rendering/battle-viewport'
import type { CombatState, ShipEntity } from '../simulation/types'
import { commandLayout } from './command-layout'

export type WeaponMode = number

export interface ClickRegion {
  id: string
  x: number
  y: number
  w: number
  h: number
}

export interface HudFrame {
  ctx: CanvasRenderingContext2D
  canvas: ReturnType<typeof hudLayout>
  state: CombatState
  player: ShipEntity
  weaponMode: WeaponMode
  worldSize: number
}

const panelSize = 160
const panelGap = 12

// Drawing and hit testing share the same logical coordinates.
export function chartLayout(canvas: HudFrame['canvas'], hasSensors: boolean) {
  const radarX = canvas.width - panelGap - panelSize
  const chartX = hasSensors ? radarX - panelGap - panelSize : radarX
  const bar = canvas.height - commandLayout(canvas.width).height
  const y = bar - 2 - panelGap - panelSize
  return {
    bar,
    radar: { x: radarX, y, w: panelSize },
    chart: { x: Math.max(panelGap, chartX), y, w: panelSize },
  }
}
