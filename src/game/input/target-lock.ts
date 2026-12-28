import type { CombatState, ShipEntity } from '../simulation/types'
import { selectedWeapon } from '../simulation/player-commands'
import { predictLeadPosition } from '../simulation/player-auto-commands'
import { weaponBallistics } from '../simulation/weapon-strategies'
import { WAVE_CANNON_ID, WAVE_CHARGE_TICKS } from '../data/extended-weapons'

function contact(state: CombatState, id: string) {
  const ship = state.entities.get(id)
  if (ship?.kind === 'ship' && ship.team === 'enemy' && !ship.destroyed && state.detectedByPlayer.has(id)) return ship
}

// Keep only the identity between ticks. Never follow stale radar contacts.
export class TargetLock {
  private id?: string
  private candidate?: string
  private since = 0
  private ignored?: string
  progress = 0

  clear(manual = false) {
    this.ignored = manual ? this.id : undefined
    this.id = this.candidate = undefined
    this.progress = 0
  }

  current(state: CombatState) {
    if (!this.id) return
    const player = state.entities.get('ship.player')
    const target = player?.kind === 'ship' && !player.destroyed ? contact(state, this.id) : undefined
    if (!target) this.clear()
    return target
  }

  // Real pointer dwell is independent of battle speed. Only the resulting
  // aim commands enter the fixed-step simulation.
  update(state: CombatState, now: number, score?: (ship: ShipEntity) => number) {
    const locked = this.current(state)
    if (locked) return locked
    let nearest: ShipEntity | undefined
    let best = Infinity
    if (score) for (const id of state.detectedByPlayer) {
      const ship = contact(state, id)
      if (!ship) continue
      const distance = score(ship)
      if (distance < best) {
        best = distance
        nearest = ship
      }
    }
    if (nearest?.id !== this.ignored) this.ignored = undefined
    if (!nearest || this.ignored) {
      this.candidate = undefined
      this.progress = 0
      return
    }
    if (nearest.id !== this.candidate) {
      this.candidate = nearest.id
      this.since = now
    }
    this.progress = Math.min(1, (now - this.since) / 600)
    if (this.progress === 1) this.id = nearest.id
    return nearest
  }

  aim(state: CombatState, slot: number) {
    const target = this.current(state)
    if (!target) return
    const player = state.entities.get('ship.player')
    const weapon = selectedWeapon(state, slot)
    if (player?.kind !== 'ship' || !weapon) return
    const { speed } = weaponBallistics(weapon.id, weapon.type)
    return predictLeadPosition(player.pos, target, speed, weapon.id === WAVE_CANNON_ID ? WAVE_CHARGE_TICKS : 0)
  }
}
