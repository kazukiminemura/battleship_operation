export const FIRST_AIR_STAGE = 31
export const COASTAL_BATTERY = 'building.battery'

export function coastalBatteries(stage: number, port: { x: number; y: number }): [string, number, number, number, number, string][] {
  if (stage >= FIRST_AIR_STAGE) return []
  // The open apron between the command bunker and the central pier.
  return [[`building.stage${stage}.battery`, port.x, port.y + 90, 100, 34, COASTAL_BATTERY]]
}
