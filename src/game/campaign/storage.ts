import { initialProgress, MAX_LEVEL, relics, specialties, specialtyLevel, type CampaignProgress } from './progress'
import { restoreHullLevels, restoreNationalHulls } from './hull-research'
import { escortProjects } from '../simulation/escorts'
import { activeRefits, restoreEquipment } from './equipment'
import { campaignKey } from '../storage/save-keys'

export { campaignKey }

function integer(value: unknown, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, max) : 0
}

export function loadProgress(): CampaignProgress {
  const p = initialProgress()
  try {
    const data = JSON.parse(localStorage.getItem(campaignKey) ?? 'null') as Partial<CampaignProgress> | null
    if (!data) return p
    p.unlocked = Math.max(1, integer(data.unlocked, p.bestScores.length))
    p.stage = Math.max(1, integer(data.stage, p.unlocked))
    p.credits = integer(data.credits)
    p.laps = integer(data.laps)
    p.equipment = restoreEquipment(data.equipment)
    p.refits = activeRefits(p.equipment, data.refits)
    if (Array.isArray(data.escorts)) {
      p.escorts = data.escorts.filter(role => role === 'guard' || role === 'aa' || role === 'torpedo' ||
        (escortProjects.some(item => item.id === role) && p.equipment.includes(role))).slice(0, 3)
    }
    for (const id of ['guns', 'hull', 'reload'] as const) p.levels[id] = integer(data.levels?.[id], MAX_LEVEL)
    if (data.shipClass === 'cruiser' || data.shipClass === 'battleship') p.shipClass = data.shipClass
    if (Array.isArray(data.specialties)) {
      const unlocked = specialties.filter(item => p.levels[item.track] >= specialtyLevel)
      p.specialties = [...new Set(data.specialties.filter(id => unlocked.some(item => item.id === id)))]
    }
    p.owned = relics.filter(r => Array.isArray(data.owned) && data.owned.includes(r.id)).map(r => r.id)
    p.equipped = data.equipped && p.owned.includes(data.equipped) ? data.equipped : null
    // The old finale reset the selected stage, but both laps and the core record victory.
    // Best scores alone aren't proof of a win: defeats also earn points.
    if (p.unlocked === 10 && (p.laps > 0 || p.owned.includes('core'))) {
      p.unlocked = Math.min(11, p.bestScores.length)
    }
    restoreHullLevels(p, data.hullLevels)
    p.nationalHulls = restoreNationalHulls(p, data.nationalHulls)
    p.bestScores = p.bestScores.map((_, i) => integer(data.bestScores?.[i]))
    return p
  } catch {
    return initialProgress()
  }
}

export function saveProgress(progress: CampaignProgress) {
  try {
    localStorage.setItem(campaignKey, JSON.stringify(progress))
    return true
  } catch {
    return false
  }
}
