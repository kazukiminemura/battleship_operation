import type { HullCatalogEntry } from './hull-catalog'

// Fixed test platform, deliberately outside the campaign and its saved designs.
export const TEST_SHIP_ID = 'hull.battleship.test'
export const TEST_SHIP_SIZE = { length: 380, beam: 58, draft: 13, freeboard: .028 }
export const TEST_SHIP: HullCatalogEntry = {
  templateId: TEST_SHIP_ID, shipType: 'battleship', name: '特殊大型試験艦', className: '特殊大型艦',
  minStage: 1, hp: 1400, armor: 65, maxSpeed: 2.6, turnRate: .02, slots: [],
}

export const railgun = { id: 'weapon.gun.railgun', name: '電磁レールガン' }
export const laser = { id: 'weapon.gun.laser', name: 'パルスレーザー' }
export const triple500 = { id: 'weapon.gun.500mm.debug', name: '50cm三連装砲' }
export const debugBatteries = [railgun, laser, triple500] as const

export function isDebugBattery(id?: string) {
  return debugBatteries.some(battery => battery.id === id)
}
