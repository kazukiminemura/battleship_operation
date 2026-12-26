import {
  audioSettingsKey, campaignKey, battleGuideKey, portGuideKey, DESIGN_SAVE_SLOTS, legacyDesignKey,
  oldLayoutKey, previousDesignKey, storageKeyForSlot,
} from './save-keys'

// Include the fallback keys so a reset cannot silently restore an older design.
const resetKeys = [
  ...DESIGN_SAVE_SLOTS.map(storageKeyForSlot),
  previousDesignKey, oldLayoutKey, legacyDesignKey,
  audioSettingsKey, campaignKey, battleGuideKey, portGuideKey,
]

export function resetGameData(storage: Pick<Storage, 'removeItem'>): void {
  for (const key of resetKeys) storage.removeItem(key)
}
