export const railgun = { id: 'weapon.gun.railgun', name: '電磁レールガン' }
export const laser = { id: 'weapon.gun.laser', name: 'パルスレーザー' }
export const debugBatteries = [railgun, laser] as const

export function isDebugBattery(id?: string) {
  return id === railgun.id || id === laser.id
}
