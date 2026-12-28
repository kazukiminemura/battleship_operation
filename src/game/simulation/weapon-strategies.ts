import { specialWeaponStats } from '../data/special-weapon-stats'
import { weaponRange } from '../data/weapon-range'
import { standardTorpedoReloadSeconds as torpedoReload } from '../data/default-armament'
import { galleryGuns } from '../data/yamato-aa'
import { gunReloadSeconds, machineGunSpeed, muzzleSpeedMps } from '../data/gun-sizes'
import { extendedWeapons, gunFlight, projectileFlight, reloadTicks, shotConfig, specifications, traceFor, WAVE_CANNON_ID } from '../data/extended-weapons'
import { mainGunRange } from '../data/main-gun-range'
import { addGunMountAliases, ballisticProfile } from './gun-profiles'
import { triple500 } from '../data/debug-batteries'
import { canAttackSubmarine, isSubmerged } from './anti-submarine'
import { isSeabedBase } from './depth-charge'
import type { BuildingEntity, CombatState, ShipEntity, WeaponType } from './types'
import { TICKS_PER_SECOND } from './ticker'

export interface WeaponConfig {
  muzzleMps?: number // unscaled design value for naval rounds
  speed: number // horizontal metres per simulation tick
  damageMin: number
  damageMax: number
  lifetime: number
  cooldown: number
  hitRadius: number
  maxRange: number
  maxHeight: number
}

export function projectileSpeedMps(id: string, config: WeaponConfig): number | null {
  return traceFor(id) === 'beam' ? null : Math.round(config.speed * TICKS_PER_SECOND)
}

export function projectileFlightTicks(distance: number, config: WeaponConfig): number {
  return Math.max(1, Math.ceil(distance / config.speed))
}

type WeaponConfigOverride = Partial<WeaponConfig>

export interface WeaponStrategy {
  readonly type: WeaponType
  readonly config: WeaponConfig
  canTargetBuilding(building: BuildingEntity): boolean
  canDamageShip(ship: ShipEntity, weaponId: string | undefined, state: CombatState): boolean
  buildingHitRadius(building: BuildingEntity): number
}

function strategy(type: WeaponType, config: WeaponConfig): WeaponStrategy {
  return {
    type,
    config,
    canTargetBuilding: building => type !== 'torpedo' && !isSeabedBase(building.templateId),
    canDamageShip: (ship, weaponId, state) => !isSubmerged(ship, state) || canAttackSubmarine(weaponId),
    buildingHitRadius: building => Math.max(config.hitRadius, building.radius),
  }
}

export const WEAPON_CONFIGS: Record<WeaponType, WeaponConfig> = {
  gun: {
    ...gunFlight(muzzleSpeedMps(), 1200), damageMin: 30, damageMax: 50, cooldown: reloadTicks(1.8), hitRadius: 18, maxHeight: 220,
  },
  secondary: {
    ...gunFlight(muzzleSpeedMps(), 900), damageMin: 20, damageMax: 32, cooldown: reloadTicks(.9), hitRadius: 18, maxHeight: 180,
  },
  torpedo: {
    ...projectileFlight(8, 1200), damageMin: 80, damageMax: 120, cooldown: reloadTicks(75), hitRadius: 30, maxHeight: 0,
  },
  aa: {
    ...projectileFlight(25, 1000), damageMin: 15, damageMax: 25, cooldown: reloadTicks(0.8), hitRadius: 15, maxHeight: 130,
  },
  missile: {
    ...projectileFlight(12, 2400), damageMin: 60, damageMax: 90, cooldown: reloadTicks(25), hitRadius: 25, maxHeight: 450,
  },
}

const WEAPON_STRATEGIES = Object.fromEntries(
  (Object.keys(WEAPON_CONFIGS) as WeaponType[]).map(type => [type, strategy(type, WEAPON_CONFIGS[type])])
) as Record<WeaponType, WeaponStrategy>

// Aim-error radii per weapon type. Centralised here so ai.ts doesn't maintain
// a parallel copy that can drift when weapon types change.
export const WEAPON_AIM_ERRORS: Record<WeaponType, number> = {
  gun: 90,
  secondary: 75,
  torpedo: 80,
  aa: 55,
  missile: 130,
}

const waveRange = weaponRange(WAVE_CANNON_ID)!
const WEAPON_CONFIG_OVERRIDES: Record<string, WeaponConfigOverride> = {
  [WAVE_CANNON_ID]: {
    ...projectileFlight(waveRange, waveRange), maxHeight: 0, hitRadius: 24,
  },
  'weapon.torpedo.533mm.basic': { cooldown: reloadTicks(torpedoReload.basic533) },
  'weapon.missile.rocket.20cm': { speed: 12, cooldown: reloadTicks(12) },
  'weapon.missile.dimension': { cooldown: reloadTicks(18) },
  'weapon.missile.vls.multiwarhead': { cooldown: reloadTicks(15) },
  'weapon.missile.vls.special': { cooldown: reloadTicks(20) },
  'weapon.missile.large': { cooldown: reloadTicks(20) },
  [galleryGuns.triple.id]: { speed: galleryGuns.triple.speed },
  [galleryGuns.twin.id]: { speed: galleryGuns.twin.speed },
  'weapon.secondary.pulse.30mm': { speed: machineGunSpeed(30) },
  'weapon.gun.coastal': { speed: 20 },
  'weapon.gun.hayate.forward': {
    damageMin: 27, damageMax: 39, cooldown: reloadTicks(.7),
  },
  'weapon.gun.40mm.boat': {
    damageMin: 9, damageMax: 15, cooldown: reloadTicks(1.6),
  },
  'weapon.gun.76mm.patrol': {
    damageMin: 16, damageMax: 24, cooldown: reloadTicks(1.8),
  },
  'weapon.missile.hayate': {
    speed: 26, damageMin: 50, damageMax: 75, cooldown: reloadTicks(8),
  },
  'weapon.secondary.hayate.aft': {
    damageMin: 13, damageMax: 21, cooldown: reloadTicks(.4),
  },
  ...Object.fromEntries(extendedWeapons.map(w => [w.id, w.config])),
  'weapon.gun.508mm.long': { damageMin: 139, damageMax: 187 },
  [triple500.id]: { damageMin: 136, damageMax: 184 },
  'weapon.gun.610mm.long': { damageMin: 166, damageMax: 224 },
  'weapon.gun.800mm.super': { damageMin: 218, damageMax: 294 },
  // ── 雪村 専用武器 ────────────────────────────────────────────────────
  'weapon.torpedo.yukimura.yukidaru': {
    speed: 5.5, damageMin: 75, damageMax: 115, cooldown: reloadTicks(60), hitRadius: 34, maxHeight: 0,
  },
  // ── 駆逐艦 追加武器 ──────────────────────────────────────────────────
  'weapon.gun.127mm.ap': {
    damageMin: 45, damageMax: 72, hitRadius: 20, maxHeight: 230,
  },
  'weapon.torpedo.610mm.dd': {
    speed: 7, damageMin: 130, damageMax: 190, cooldown: reloadTicks(torpedoReload.destroyer610), hitRadius: 33, maxHeight: 0,
  },
  'weapon.aa.20mm.dd': {
    speed: machineGunSpeed(20), damageMin: 7, damageMax: 13, cooldown: reloadTicks(0.4), hitRadius: 12, maxHeight: 95,
  },
  'weapon.missile.antiship.dd': {
    speed: 11, damageMin: 50, damageMax: 80, cooldown: reloadTicks(8), hitRadius: 33, maxHeight: 380,
  },
  'weapon.missile.sam.dd': {
    speed: 19, damageMin: 30, damageMax: 50, cooldown: reloadTicks(5), hitRadius: 30, maxHeight: 520,
  },
  // ── 巡洋艦 追加武器 ──────────────────────────────────────────────────
  'weapon.secondary.127mm.twin': { cooldown: reloadTicks(3) },
  'weapon.secondary.100mm.cl': {
    damageMin: 18, damageMax: 28, cooldown: reloadTicks(4), hitRadius: 17, maxHeight: 200,
  },
  'weapon.torpedo.610mm.cl': {
    speed: 7, damageMin: 130, damageMax: 190, cooldown: reloadTicks(torpedoReload.cruiser610), hitRadius: 33, maxHeight: 0,
  },
  'weapon.aa.sam.cl': {
    speed: 20, damageMin: 45, damageMax: 70, cooldown: reloadTicks(5), hitRadius: 42, maxHeight: 620,
  },
  'weapon.missile.cruise.cl': {
    speed: 10, damageMin: 90, damageMax: 140, cooldown: reloadTicks(18), hitRadius: 48, maxHeight: 600,
  },
  // ── 戦艦 追加武器 ─────────────────────────────────────────────────────
  'weapon.torpedo.610mm.bb': {
    speed: 7, damageMin: 130, damageMax: 190, cooldown: reloadTicks(torpedoReload.battleship610), hitRadius: 33, maxHeight: 0,
  },
  'weapon.aa.ciws.bb': {
    speed: machineGunSpeed(20), damageMin: 10, damageMax: 18, cooldown: reloadTicks(0.2), hitRadius: 14, maxHeight: 160,
  },
  'weapon.missile.antiship.bb': {
    speed: 12, damageMin: 65, damageMax: 95, cooldown: reloadTicks(12), hitRadius: 42, maxHeight: 480,
  },
  // Canonical IDs (position-agnostic) — used by player weapons from the prep screen
  'weapon.gun.152mm.twin': {
    damageMin: 50, damageMax: 80, hitRadius: 22, maxHeight: 300,
  },
  'weapon.gun.203mm.patrol': {
    damageMin: 80, damageMax: 115, hitRadius: 32, maxHeight: 450,
  },
  'weapon.gun.203mm': {
    damageMin: 60, damageMax: 95, hitRadius: 24, maxHeight: 380,
  },
  'weapon.gun.406mm.twin': {
    damageMin: 85, damageMax: 130, hitRadius: 27, maxHeight: 430,
  },
  'weapon.gun.406mm.he': {
    damageMin: 65, damageMax: 100, hitRadius: 30, maxHeight: 400,
  },
  'weapon.gun.460mm': {
    damageMin: 130, damageMax: 195, hitRadius: 36, maxHeight: 580,
  },
  'weapon.secondary.152mm.twin': {
    damageMin: 28, damageMax: 45, cooldown: reloadTicks(8), hitRadius: 21, maxHeight: 240,
  },
  'weapon.secondary.127mm.bb': {
    damageMin: 22, damageMax: 35, cooldown: reloadTicks(5), hitRadius: 18, maxHeight: 190,
  },
  'weapon.missile.cruiser.standard': {
    speed: 13, damageMin: 55, damageMax: 85, cooldown: reloadTicks(10), hitRadius: 36, maxHeight: 420,
  },
  'weapon.missile.battleship.longrange': {
    speed: 14, damageMin: 80, damageMax: 120, cooldown: reloadTicks(15), hitRadius: 45, maxHeight: 560,
  },
  'weapon.boss.460mm.twin.forward': {
    damageMin: 110, damageMax: 165, hitRadius: 22, maxHeight: 520,
  },
}

addGunMountAliases(WEAPON_CONFIG_OVERRIDES)

export function getWeaponStrategy(type: WeaponType): WeaponStrategy {
  return WEAPON_STRATEGIES[type]
}

// Catalogue ballistics are fixed for a weapon ID and class. A bounded
// cache also handles compatible imported loadouts with custom IDs.
const flightData = new Map<string, Partial<Record<WeaponType, WeaponConfig>>>()

export function weaponBallistics(weaponId: string, type: WeaponType): Readonly<WeaponConfig> {
  const cached = flightData.get(weaponId)
  const config = cached?.[type]
  if (config) return config
  const result = Object.freeze(resolveConfig(weaponId, type))
  if (flightData.size >= 1024) flightData.clear()
  flightData.set(weaponId, { ...cached, [type]: result })
  return result
}

export function getWeaponConfig(weaponId: string, type: WeaponType): WeaponConfig {
  return { ...weaponBallistics(weaponId, type) }
}

function resolveConfig(weaponId: string, type: WeaponType): WeaponConfig {
  const override = WEAPON_CONFIG_OVERRIDES[weaponId]
  const config = { ...WEAPON_CONFIGS[type], muzzleMps: undefined, ...override }
  // Legacy special weapons keep their flight profile but use research damage and reload.
  const special = specialWeaponStats.get(weaponId)
  if (special && !specifications.has(weaponId)) Object.assign(config, shotConfig(special))
  if (override?.maxRange !== undefined) return config
  const range = weaponRange(weaponId)
  if ((type === 'gun' || type === 'secondary') && override?.speed === undefined) {
    const profile = ballisticProfile(weaponId)
    const metres = range ?? (profile ? mainGunRange(profile.caliber, profile.barrelLength, profile.shellType) : config.maxRange)
    const cooldown = type === 'gun' && profile && !special ? reloadTicks(gunReloadSeconds(profile.caliber)) : config.cooldown
    return { ...config, cooldown, ...gunFlight(muzzleSpeedMps(profile?.caliber, profile?.barrelLength), metres) }
  }
  if (range === undefined) return config
  return { ...config, ...projectileFlight(config.speed, range) }
}
