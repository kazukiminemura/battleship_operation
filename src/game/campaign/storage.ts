import { eligibleEscorts, initialProgress, MAX_LEVEL, relics, specialties, specialtyLevel, type CampaignProgress } from './progress'
import { restoreHullLevels, restoreNationalHulls } from './hull-research'
import { activeRefits, restoreEquipment } from './equipment'
import { campaignKey } from '../storage/save-keys'
import { currentGunPart, currentWeaponId } from '../data/weapon-catalog'
import { WEAPON_SHOP } from '../data/weapon-shop'
import { escortShop } from '../data/escort-projects'
import { stations } from '../simulation/escort-formation'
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
    // Records begin at the first sortie. A broken row must not shadow a valid crew.
    if (!sorties) continue
    const victories = integer(row.victories, sorties)
    const kills = integer(row.kills)
    records.push({ key: row.key, hull: row.hull, sorties, victories, kills,
      bosses: integer(row.bosses, Math.min(kills, sorties)), escapes: integer(row.escapes, victories) })
    seen.add(row.key)
  }
  const weapons = new Set(Array.isArray(data.weapons) ? data.weapons.map(currentWeaponId) : [])
  return {
    records, victories: integer(data.victories), scrap: integer(data.scrap), plans: integer(data.plans),
    difficulty: data.difficulty === 'solo' || data.difficulty === 'elite' || (data.difficulty === 'night' && p.laps > 0) ? data.difficulty : 'normal',
    nightWins: p.laps > 0 && Array.isArray(data.nightWins)
      ? [...new Set(data.nightWins.filter(n => Number.isInteger(n) && n > 0 && n <= p.unlocked))] : [],
    enemies: Array.isArray(data.enemies) ? [...new Set(data.enemies.filter(id => enemies.some(e => e.id === id)))] : [],
    weapons: WEAPON_SHOP.filter(w => weapons.has(w.id)).map(w => w.id),
  }
}

export function loadProgress(): CampaignProgress {
  const p = initialProgress()
  try {
    const data = JSON.parse(localStorage.getItem(campaignKey) ?? 'null') as (Partial<CampaignProgress> & { huntReturnStage?: number; bossDrops?: boolean }) | null
    if (!data) return p
    p.unlocked = Math.max(1, integer(data.unlocked, p.bestScores.length))
    p.stage = Math.max(1, integer(data.stage, p.unlocked))
    if (data.gameLevel === 'easy' || data.gameLevel === 'threat') p.gameLevel = data.gameLevel
    p.credits = integer(data.credits)
    if (data.armaments && typeof data.armaments === 'object') {
      const stock: Record<string, number> = {}
      for (const [key, value] of Object.entries(data.armaments)) {
        const count = integer(value)
        const match = /^(part\.(?:weapon|aux)\.[\w.-]{1,128})(:tube)?$/.exec(key)
        if (!match || !count) continue
        const id = currentGunPart(match[1]!) + (match[2] ?? '')
        stock[id] = Math.min(Number.MAX_SAFE_INTEGER, (stock[id] ?? 0) + count)
      }
      if (Object.keys(stock).length) p.armaments = stock
    }
    if (data.approach === 'flank' || data.approach === 'direct' || data.approach === 'standard') {
      p.approach = data.approach
    }
    p.laps = integer(data.laps)
    p.equipment = restoreEquipment(data.equipment)
    p.refits = activeRefits(p.equipment, data.refits)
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
    if (!data.bossDrops && p.unlocked === 10 && (p.laps > 0 || p.owned.includes('core'))) {
      p.unlocked = Math.min(11, p.bestScores.length)
    }
    // Defeat scores do not unlock the return voyage. Retain the selected replay and night mode.
    if (!data.bossDrops && p.unlocked === 30 && p.owned.includes('flagship-control')) p.unlocked = 31
    // Pre-split cruiser saves already own the 20.3 cm prototype.
    if (p.shipClass === 'cruiser' && data.lightCruiserOnly === true) p.lightCruiserOnly = true
    restoreHullLevels(p, data.hullLevels)
    p.nationalHulls = restoreNationalHulls(p, data.nationalHulls)
    p.bestScores = p.bestScores.map((_, i) => integer(data.bestScores?.[i]))
    // Older saves only retained one best per area. Use that lower bound once.
    const bestTotal = p.bestScores.reduce((sum, score) => Math.min(Number.MAX_SAFE_INTEGER, sum + score), 0)
    p.totalScore = Math.max(bestTotal, integer(data.totalScore))
    for (const { id } of escortShop) {
      const owned = integer(data.escortStock?.[id], stations.length)
      if (owned) (p.escortStock ??= {})[id] = owned
    }
    if (Array.isArray(data.escorts)) p.escorts = eligibleEscorts(p, data.escorts)
    if (integer(data.huntBest)) p.huntBest = integer(data.huntBest)
    const resume = integer(data.huntReturnStage, p.unlocked)
    // Older saves stored the optional hunt on chart 2. Resume the original campaign.
    if (resume && p.stage === 2) p.stage = resume
    return p
  } catch {
    return initialProgress()
  }
}

export function saveProgress(progress: CampaignProgress) {
  try {
    localStorage.setItem(campaignKey, JSON.stringify({ ...progress, bossDrops: true }))
    return true
  } catch {
    return false
  }
}
