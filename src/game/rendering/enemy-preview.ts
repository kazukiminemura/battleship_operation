import { enemyCatalog, flagshipTemplateId } from '../data/enemy-classes'
import { makeShipFromTemplate } from '../data/masterdata'
import { buildCombatModel } from './combat-ship-visual'

// Keep model creation lazy. The archive stores the hull or superweapon ID only.
export const enemyCards = enemyCatalog.map(enemy => ({
  ...enemy, kind: 'hull' as const,
  build() {
    const { superweapon } = enemy
    const templateId = superweapon ? flagshipTemplateId : enemy.id
    const ship = makeShipFromTemplate({ id: enemy.id, templateId, x: 0, y: 0, angle: 0, team: 'enemy' })
    ship.superweapon = superweapon
    return buildCombatModel(ship)
  },
}))
