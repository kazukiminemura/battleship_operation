import type { CombatState, ShipEntity, WeaponState } from './types'

export function selectedWeapon(state: CombatState, weaponSlot: number): WeaponState | undefined {
  const player = state.entities.get('ship.player')
  return player?.kind === 'ship' ? player.weapons[weaponSlot] : undefined
}

function updatePlayer(state: CombatState, update: (ship: ShipEntity) => ShipEntity): CombatState {
  const player = state.entities.get('ship.player')
  if (player?.kind !== 'ship') return state
  const entities = new Map(state.entities)
  entities.set('ship.player', update(player))
  return { ...state, entities }
}

export function toggleWeaponAutoFire(state: CombatState, weaponSlot: number): CombatState {
  return updatePlayer(state, ship => ({
    ...ship,
    weapons: ship.weapons.map((w, i) => i === weaponSlot ? { ...w, autoFire: !w.autoFire } : w),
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
