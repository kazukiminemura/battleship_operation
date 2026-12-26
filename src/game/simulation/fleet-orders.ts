import type { CombatState } from './types'
import { stations } from './escort-formation'

const orders = ['follow', 'screen', 'guard', 'hold', 'focus', 'column'] as const
export type FleetOrder = typeof orders[number]
const labels: Record<FleetOrder, string> = { follow: '追従', screen: '前衛', guard: '護衛', hold: '待機', focus: '集中', column: '縦陣' }

export function selectedEscort(state: CombatState) {
  const id = state.selectedEscort
  const ship = id && state.entities.get(id)
  return ship && ship.kind === 'ship' && !ship.destroyed ? id : undefined
}

export function cycleEscort(state: CombatState): CombatState {
  const alive = stations.filter(({ id }) => {
    const ship = state.entities.get(id)
    return ship?.kind === 'ship' && !ship.destroyed
  })
  const index = alive.findIndex(({ id }) => id === state.selectedEscort)
  return { ...state, selectedEscort: alive[index + 1]?.id }
}

function activeOrder(state: CombatState) {
  const id = selectedEscort(state)
  return (id && state.escortOrders?.[id]) || state.fleetOrder || 'follow'
}

export function fleetOrderLabel(state: CombatState): string {
  if (!selectedEscort(state) && state.escortOrders) return '個別'
  return labels[activeOrder(state)]
}

export function cycleFleetOrder(state: CombatState): CombatState {
  const id = selectedEscort(state)
  const next = orders[(orders.indexOf(activeOrder(state)) + 1) % orders.length]!
  if (id) return { ...state, escortOrders: { ...state.escortOrders, [id]: next } }
  return { ...state, fleetOrder: next, escortOrders: undefined }
}
