import { initialProgress, MAX_LEVEL, relics, specialties, specialtyLevel, type CampaignProgress } from './progress'
import { restoreHullLevels, restoreNationalHulls } from './hull-research'
import { escortProjects } from '../simulation/escorts'
import { activeRefits, restoreEquipment } from './equipment'
import { campaignKey } from '../storage/save-keys'
import { WEAPON_SHOP } from '../data/weapon-shop'
import { enemies, type Career } from './career'

export { campaignKey }

function integer(value: unknown, max = Number.MAX_SAFE_INTEGER) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? Math.min(value, max) : 0
}

function restoreCareer(data: Career, p: CampaignProgress): Career {
  const seen = new Set<string>()
  const records: Career['records'] = []
  for (const row of Array.isArray(data.records) ? data.records : []) {
    if (typeof row?.hull !== 'string' || !/^[\w.-]{1,128}$/.test(row.hull) || typeof row.key !== 'string' || seen.has(row.key)) continue
    if (row.key !== row.hull && !(row.key.startsWith(row.hull + '#') && /^[0-9a-f]{8}$/.test(row.key.slice(row.hull.length + 1)))) continue
    const sorties = integer(row.sorties)
    const victories = integer(row.victories, sorties)
    const kills = integer(row.kills)
    records.push({ key: row.key, hull: row.hull, sorties, victories, kills,
      bosses: integer(row.bosses, Math.min(kills, sorties)), escapes: integer(row.escapes, victories) })
    seen.add(row.key)
  }
  const weapons = new Set(Array.isArray(data.weapons) ? data.weapons : [])
  return {
    records, victories: integer(data.victories), scrap: integer(data.scrap), plans: integer(data.plans),
    difficulty: data.difficulty === 'elite' || (data.difficulty === 'night' && p.laps > 0) ? data.difficulty : 'normal',
    nightWins: p.laps > 0 && Array.isArray(data.nightWins)
      ? [...new Set(data.nightWins.filter(n => Number.isInteger(n) && n > 0 && n <= p.unlocked))] : [],
    enemies: Array.isArray(data.enemies) ? [...new Set(data.enemies.filter(id => enemies.some(e => e.id === id)))] : [],
    weapons: WEAPON_SHOP.filter(w => weapons.has(w.id)).map(w => w.id),
  }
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
    if (data.career && typeof data.career === 'object') p.career = restoreCareer(data.career, p)
    p.owned = Array.isArray(data.owned) ? [...new Set(data.owned.filter(id => relics.some(r => r.id === id)))] : []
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
