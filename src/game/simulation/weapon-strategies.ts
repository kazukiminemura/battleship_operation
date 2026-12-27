import { weaponRange } from '../data/weapon-range'
import { standardTorpedoReloadSeconds as torpedoReload } from '../data/default-armament'
import { extendedWeapons, gunFlight, missileFlight, missileSpeed, muzzleSpeedMps, traceFor } from '../data/extended-weapons'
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

const cooldownSeconds = (seconds: number): number => Math.max(1, Math.round(seconds * TICKS_PER_SECOND))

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

// Reloads are compressed for maneuver-and-salvo combat; they are not historical timings.
export const WEAPON_CONFIGS: Record<WeaponType, WeaponConfig> = {
  gun: {
    ...gunFlight(muzzleSpeedMps(), 1200), damageMin: 30, damageMax: 50, cooldown: cooldownSeconds(1.8), hitRadius: 18, maxHeight: 220,
  },
  secondary: {
    ...gunFlight(muzzleSpeedMps(), 900), damageMin: 20, damageMax: 32, cooldown: cooldownSeconds(.9), hitRadius: 18, maxHeight: 180,
  },
  torpedo: {
    speed: 8, damageMin: 80, damageMax: 120, lifetime: 150, cooldown: cooldownSeconds(75), hitRadius: 30, maxRange: 1200, maxHeight: 0,
  },
  aa: {
    speed: 25, damageMin: 15, damageMax: 25, lifetime: 40, cooldown: cooldownSeconds(0.8), hitRadius: 15, maxRange: 1000, maxHeight: 130,
  },
  missile: {
    ...missileFlight(12, 2400), damageMin: 60, damageMax: 90, cooldown: cooldownSeconds(25), hitRadius: 25, maxHeight: 450,
  },
}

export const WEAPON_STRATEGIES = Object.fromEntries(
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

const WEAPON_CONFIG_OVERRIDES: Record<string, WeaponConfigOverride> = {
  'weapon.torpedo.533mm.basic': { cooldown: cooldownSeconds(torpedoReload.basic533) },
  'weapon.missile.rocket.20cm': { speed: 12, cooldown: cooldownSeconds(12) },
  'weapon.missile.dimension': { cooldown: cooldownSeconds(18) },
  'weapon.missile.vls.multiwarhead': { cooldown: cooldownSeconds(15) },
  'weapon.missile.vls.special': { cooldown: cooldownSeconds(20) },
  'weapon.missile.large': { cooldown: cooldownSeconds(20) },
  'weapon.gun.coastal': { speed: 20 },
  'weapon.gun.hayate.forward': {
    damageMin: 27, damageMax: 39, cooldown: cooldownSeconds(.7),
  },
  'weapon.gun.40mm.boat': {
    damageMin: 9, damageMax: 15, cooldown: cooldownSeconds(1.6),
  },
  'weapon.gun.76mm.patrol': {
    damageMin: 16, damageMax: 24, cooldown: cooldownSeconds(1.8),
  },
  'weapon.missile.hayate': {
    speed: missileSpeed(26), damageMin: 50, damageMax: 75, cooldown: cooldownSeconds(8),
  },
  'weapon.secondary.hayate.aft': {
    damageMin: 13, damageMax: 21, cooldown: cooldownSeconds(.4),
  },
  ...Object.fromEntries(extendedWeapons.map(w => [w.id, w.config])),
  'weapon.gun.508mm.long': { damageMin: 139, damageMax: 187, cooldown: cooldownSeconds(5.08) },
  [triple500.id]: { damageMin: 136, damageMax: 184, cooldown: cooldownSeconds(5) },
  'weapon.gun.610mm.long': { damageMin: 166, damageMax: 224, cooldown: cooldownSeconds(6.1) },
  'weapon.gun.800mm.super': { damageMin: 218, damageMax: 294, cooldown: cooldownSeconds(8) },
  // ── 雪村 専用武器 ────────────────────────────────────────────────────
  'weapon.torpedo.yukimura.yukidaru': {
    speed: 5.5, damageMin: 75, damageMax: 115, cooldown: cooldownSeconds(60), hitRadius: 34, maxHeight: 0,
  },
  // ── 駆逐艦 追加武器 ──────────────────────────────────────────────────
  'weapon.gun.127mm.ap': {
    damageMin: 45, damageMax: 72, cooldown: cooldownSeconds(1.5), hitRadius: 20, maxHeight: 230,
  },
  'weapon.torpedo.610mm.dd': {
    speed: 7, damageMin: 130, damageMax: 190, cooldown: cooldownSeconds(torpedoReload.destroyer610), hitRadius: 33, maxHeight: 0,
  },
  'weapon.aa.20mm.dd': {
    speed: 30, damageMin: 7, damageMax: 13, cooldown: cooldownSeconds(0.4), hitRadius: 12, maxHeight: 95,
  },
  'weapon.missile.antiship.dd': {
    speed: missileSpeed(11), damageMin: 50, damageMax: 80, cooldown: cooldownSeconds(8), hitRadius: 33, maxHeight: 380,
  },
  'weapon.missile.sam.dd': {
    speed: missileSpeed(19), damageMin: 30, damageMax: 50, cooldown: cooldownSeconds(5), hitRadius: 30, maxHeight: 520,
  },
  // ── 巡洋艦 追加武器 ──────────────────────────────────────────────────
  'weapon.secondary.100mm.cl': {
    damageMin: 18, damageMax: 28, cooldown: cooldownSeconds(0.8), hitRadius: 17, maxHeight: 200,
  },
  'weapon.torpedo.610mm.cl': {
    speed: 7, damageMin: 130, damageMax: 190, cooldown: cooldownSeconds(torpedoReload.cruiser610), hitRadius: 33, maxHeight: 0,
  },
  'weapon.aa.sam.cl': {
    speed: missileSpeed(20), damageMin: 45, damageMax: 70, cooldown: cooldownSeconds(5), hitRadius: 42, maxHeight: 620,
  },
  'weapon.missile.cruise.cl': {
    speed: missileSpeed(10), damageMin: 90, damageMax: 140, cooldown: cooldownSeconds(18), hitRadius: 48, maxHeight: 600,
  },
  // ── 戦艦 追加武器 ─────────────────────────────────────────────────────
  'weapon.torpedo.610mm.bb': {
    speed: 7, damageMin: 130, damageMax: 190, cooldown: cooldownSeconds(torpedoReload.battleship610), hitRadius: 33, maxHeight: 0,
  },
  'weapon.aa.ciws.bb': {
    speed: 36, damageMin: 10, damageMax: 18, cooldown: cooldownSeconds(0.2), hitRadius: 14, maxHeight: 160,
  },
  'weapon.missile.antiship.bb': {
    speed: missileSpeed(12), damageMin: 65, damageMax: 95, cooldown: cooldownSeconds(12), hitRadius: 42, maxHeight: 480,
  },
  // Canonical IDs (position-agnostic) — used by player weapons from the prep screen
  'weapon.gun.152mm.twin': {
    damageMin: 50, damageMax: 80, cooldown: cooldownSeconds(1.8), hitRadius: 22, maxHeight: 300,
  },
  'weapon.gun.203mm.patrol': {
    damageMin: 80, damageMax: 115, cooldown: cooldownSeconds(4), hitRadius: 32, maxHeight: 450,
  },
  'weapon.gun.203mm': {
    damageMin: 60, damageMax: 95, cooldown: cooldownSeconds(2.4), hitRadius: 24, maxHeight: 380,
  },
  'weapon.gun.406mm.twin': {
    damageMin: 85, damageMax: 130, cooldown: cooldownSeconds(3.6), hitRadius: 27, maxHeight: 430,
  },
  'weapon.gun.406mm.he': {
    damageMin: 65, damageMax: 100, cooldown: cooldownSeconds(3.2), hitRadius: 30, maxHeight: 400,
  },
  'weapon.gun.460mm': {
    damageMin: 130, damageMax: 195, cooldown: cooldownSeconds(4.5), hitRadius: 36, maxHeight: 580,
  },
  'weapon.secondary.152mm.twin': {
    damageMin: 28, damageMax: 45, cooldown: cooldownSeconds(1.2), hitRadius: 21, maxHeight: 240,
  },
  'weapon.secondary.127mm.bb': {
    damageMin: 22, damageMax: 35, cooldown: cooldownSeconds(0.9), hitRadius: 18, maxHeight: 190,
  },
  'weapon.missile.cruiser.standard': {
    speed: missileSpeed(13), damageMin: 55, damageMax: 85, cooldown: cooldownSeconds(10), hitRadius: 36, maxHeight: 420,
  },
  'weapon.missile.battleship.longrange': {
    speed: missileSpeed(14), damageMin: 80, damageMax: 120, cooldown: cooldownSeconds(15), hitRadius: 45, maxHeight: 560,
  },
  'weapon.boss.460mm.twin.forward': {
    damageMin: 110, damageMax: 165, cooldown: cooldownSeconds(5), hitRadius: 22, maxHeight: 520,
  },
}

addGunMountAliases(WEAPON_CONFIG_OVERRIDES)

export function getWeaponStrategy(type: WeaponType): WeaponStrategy {
  return WEAPON_STRATEGIES[type]
}

export function getWeaponConfig(weaponId: string, type: WeaponType): WeaponConfig {
  const override = WEAPON_CONFIG_OVERRIDES[weaponId]
  const config = { ...WEAPON_CONFIGS[type], muzzleMps: undefined, ...override }
  // Registered entries include their complete flight data, including one-tick beams.
  if (override?.maxRange !== undefined) return config
  const range = weaponRange(weaponId)
  if ((type === 'gun' || type === 'secondary') && override?.speed === undefined) {
    const profile = ballisticProfile(weaponId)
    const metres = range ?? (profile ? mainGunRange(profile.caliber, profile.barrelLength, profile.shellType) : config.maxRange)
    return { ...config, ...gunFlight(muzzleSpeedMps(profile?.barrelLength), metres) }
  }
  if (range === undefined) return config
  return { ...config, maxRange: range, lifetime: Math.ceil(range / config.speed) }
}
