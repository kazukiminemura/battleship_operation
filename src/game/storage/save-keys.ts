export const campaignKey = 'battleship-campaign-v1'
export const portGuideKey = 'battleship-port-guide-v1'
export const battleGuideKey = 'battleship-battle-guide-v1'
export const audioSettingsKey = 'battleship.audio-settings.v1'

export const designKey = 'battleship-freeform-designer-v1'
export const previousDesignKey = 'battleship-freeform-designer-legacy-v1'
export const oldLayoutKey = 'battleship-hlg-designer-v1'
export const legacyDesignKey = 'battleship-designer-v1'
export const DESIGN_SAVE_SLOTS = [1, 2, 3, 4] as const
export type DesignSaveSlot = typeof DESIGN_SAVE_SLOTS[number]

export function storageKeyForSlot(slot: DesignSaveSlot): string {
  return slot === 1 ? designKey : `${designKey}:slot-${slot}`
}
