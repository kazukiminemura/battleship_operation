import type { CombatState, ShipEntity, WeaponState } from './types'

// Designer slots may have gaps. Combat keeps a dense array for mount and damage indices.
export function weaponSlot(weapon: WeaponState, index: number): number {
  return weapon.instanceId?.startsWith('slot.') ? Number(weapon.instanceId.slice(5)) : index
}

export function weaponIndexForSlot(ship: ShipEntity, slot: number): number {
  return ship.weapons.findIndex((weapon, index) => weaponSlot(weapon, index) === slot)
}

export function playerWeaponIndex(state: CombatState, slot: number): number {
  const player = state.entities.get('ship.player')
  return player?.kind === 'ship' ? weaponIndexForSlot(player, slot) : -1
}

export function selectedWeapon(state: CombatState, weaponSlot: number): WeaponState | undefined {
  const player = state.entities.get('ship.player')
  return player?.kind === 'ship' ? player.weapons[weaponIndexForSlot(player, weaponSlot)] : undefined
}

function updatePlayer(state: CombatState, update: (ship: ShipEntity) => ShipEntity): CombatState {
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship') return state
  const entities = new Map(state.entities)
  entities.set('ship.player', update(player))
  return { ...state, entities }
}

export function toggleWeaponAutoFire(state: CombatState, weaponSlot: number): CombatState {
  const index = playerWeaponIndex(state, weaponSlot)
  if (index < 0) return state
  return updatePlayer(state, ship => ({
    ...ship,
    weapons: ship.weapons.map((w, i) => i === index ? { ...w, autoFire: !w.autoFire } : w),
  }))
}

export function toggleAutoPilot(state: CombatState): CombatState {
  return updatePlayer(state, ship => ({ ...ship, autoPilot: !ship.autoPilot }))
}

export function toggleAllAutoFire(state: CombatState): CombatState {
  return updatePlayer(state, ship => {
    const autoFire = !ship.weapons.every(w => w.autoFire)
    return { ...ship, weapons: ship.weapons.map(w => ({ ...w, autoFire })) }
  })
}
