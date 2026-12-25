import { CONTACT_PERSIST_TICKS } from '../simulation/detection'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { isShip, type CombatState } from '../simulation/types'

/** Presentation-only director: no hidden contacts and no simulation mutations. */
export class CombatMusicDirector {
  private engagedUntil = -1
  private bossContact: { id: string, until: number, firstTick: number, fighting: boolean } | null = null

  reset(): void { this.engagedUntil = -1; this.bossContact = null }

  update(state: CombatState): 'cruise' | 'normal' | 'boss' | 'bossBattle' {
    const player = state.entities.get('ship.player')
    if (!player || !isShip(player) || player.destroyed) return 'cruise'
    let engaged = false
    for (const id of state.detectedByPlayer) {
      const enemy = state.entities.get(id)
      if (enemy?.kind === 'aircraft' && enemy.team === 'enemy' && !enemy.destroyed &&
          enemy.phase === 'attack') engaged = true
      if (!enemy || !isShip(enemy) || enemy.team !== 'enemy' || enemy.destroyed) continue
      if (enemy.templateId === 'hull.enemy.boss.dreadnought') {
        if (this.bossContact?.id !== id || this.bossContact.until < state.tick) {
          this.bossContact = { id, until: state.tick, firstTick: state.tick, fighting: false }
        }
        this.bossContact.until = state.tick + CONTACT_PERSIST_TICKS
        this.bossContact.fighting ||= Math.hypot(enemy.pos.x - player.pos.x, enemy.pos.y - player.pos.y) < 4500 ||
          state.eventLog.some(e => (e.type === 'weapon.fired' && e.sourceId === id) ||
            (e.type === 'weapon.hit' && (e.sourceId === id || e.targetId === id)))
        this.engagedUntil = state.tick + 360
      }
      if (Math.hypot(enemy.pos.x - player.pos.x, enemy.pos.y - player.pos.y) < 4500) engaged = true
    }
    const contact = this.bossContact
    const boss = contact && state.entities.get(contact.id)
    if (contact && boss && isShip(boss) && !boss.destroyed && state.tick <= contact.until) {
      // Let the discovery cue play even when the boss is already in range.
      return contact.fighting && state.tick - contact.firstTick >= 4 * TICKS_PER_SECOND ? 'bossBattle' : 'boss'
    }
    this.bossContact = null
    // Hold the combat track through reloads; do not restart it on every salvo.
    if (engaged || state.eventLog.some(event =>
      (event.type === 'weapon.fired' && event.sourceId === player.id) ||
      (event.type === 'weapon.hit' && event.targetId === player.id),
    )) this.engagedUntil = state.tick + 360
    return state.tick <= this.engagedUntil ? 'normal' : 'cruise'
  }
}
