import type { CombatState } from '../simulation/types'
import { stations } from '../simulation/escort-formation'

export function hasEscortControls(state: CombatState) {
  return stations.some(({ id }) => {
    const ship = state.entities.get(id)
    return ship?.kind === 'ship' && !ship.destroyed
  })
}

const COMMAND_BUTTONS = [
  ['speed.up', '増速 W'], ['speed.down', '減速 S'],
  ['turn.left', '左旋回 ←'], ['turn.right', '右旋回 →'],
  ['weapon.next', '兵装切替 Space'], ['pause', '一時停止 P'],
] as const

export function commandLayout(width: number, escorts = false) {
  // Two 116px fleet buttons, their 6px gap and 4px padding on both sides.
  const available = escorts && width >= 1000 ? width - 246 : width
  const columns = Math.max(1, Math.min(COMMAND_BUTTONS.length, Math.floor(available / 90)))
  const height = Math.ceil(COMMAND_BUTTONS.length / columns) * 36 + 2
  const cellWidth = available / columns
  return {
    height,
    buttons: COMMAND_BUTTONS.map(([id, label], index) => ({
      id: `command:${id}`, label,
      x: (index % columns) * cellWidth + 4,
      y: Math.floor(index / columns) * 36 + 4,
      w: cellWidth - 8, h: 30,
    })),
  }
}
