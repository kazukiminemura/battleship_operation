import { extendedWeapons, gunFlight, muzzleSpeedMps, traceFor } from '../data/extended-weapons'
import { ballisticProfile } from './gun-profiles'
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

abstract class BaseWeaponStrategy implements WeaponStrategy {
  abstract readonly type: WeaponType

  constructor(readonly config: WeaponConfig) {}

  canTargetBuilding(building: BuildingEntity): boolean {
    return !isSeabedBase(building.templateId)
  }

  canDamageShip(ship: ShipEntity, weaponId: string | undefined, state: CombatState): boolean {
    return !isSubmerged(ship, state) || canAttackSubmarine(weaponId)
  }

  buildingHitRadius(building: BuildingEntity): number {
    return Math.max(this.config.hitRadius, building.radius)
  }
}

class CannonWeaponStrategy extends BaseWeaponStrategy {
  readonly type = 'gun' as const
}

class MachineGunWeaponStrategy extends BaseWeaponStrategy {
  readonly type = 'aa' as const
}

class MissileWeaponStrategy extends BaseWeaponStrategy {
  readonly type = 'missile' as const
}

class TorpedoWeaponStrategy extends BaseWeaponStrategy {
  readonly type = 'torpedo' as const

  canTargetBuilding(_building: BuildingEntity): boolean {
    return false
  }
}

class SecondaryGunWeaponStrategy extends BaseWeaponStrategy {
  readonly type = 'secondary' as const
}

// Reloads are compressed for maneuver-and-salvo combat; they are not historical timings.
export const WEAPON_STRATEGIES: Record<WeaponType, WeaponStrategy> = {
  gun: new CannonWeaponStrategy({
    ...gunFlight(muzzleSpeedMps(), 1200), damageMin: 30, damageMax: 50, cooldown: cooldownSeconds(1.8), hitRadius: 18, maxHeight: 220,
  }),
  secondary: new SecondaryGunWeaponStrategy({
    ...gunFlight(muzzleSpeedMps(), 900), damageMin: 20, damageMax: 32, cooldown: cooldownSeconds(.9), hitRadius: 18, maxHeight: 180,
  }),
  torpedo: new TorpedoWeaponStrategy({
    speed: 8, damageMin: 80, damageMax: 120, lifetime: 150, cooldown: cooldownSeconds(75), hitRadius: 30, maxRange: 1200, maxHeight: 0,
  }),
  aa: new MachineGunWeaponStrategy({
    speed: 25, damageMin: 15, damageMax: 25, lifetime: 40, cooldown: cooldownSeconds(0.8), hitRadius: 15, maxRange: 1000, maxHeight: 130,
  }),
  missile: new MissileWeaponStrategy({
    speed: 12, damageMin: 60, damageMax: 90, lifetime: 200, cooldown: cooldownSeconds(25), hitRadius: 25, maxRange: 2400, maxHeight: 450,
  }),
}

// Auto-derived from WEAPON_STRATEGIES — adding a new entry there is sufficient.
export const WEAPON_CONFIGS: Record<WeaponType, WeaponConfig> = Object.fromEntries(
  (Object.entries(WEAPON_STRATEGIES) as [WeaponType, WeaponStrategy][]).map(([k, v]) => [k, v.config])
) as Record<WeaponType, WeaponConfig>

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
  'weapon.gun.coastal': { speed: 20, lifetime: 60 },
  'weapon.gun.hayate.forward': {
    maxRange: 1600, damageMin: 27, damageMax: 39, cooldown: cooldownSeconds(.7),
  },
  'weapon.gun.40mm.boat': {
    maxRange: 960, damageMin: 9, damageMax: 15, cooldown: cooldownSeconds(1.6),
  },
  'weapon.gun.76mm.patrol': {
    maxRange: 1100, damageMin: 16, damageMax: 24, cooldown: cooldownSeconds(1.8),
  },
  'weapon.missile.hayate': {
    speed: 26, damageMin: 50, damageMax: 75, lifetime: 100, cooldown: cooldownSeconds(8), maxRange: 2600,
  },
  'weapon.secondary.hayate.aft': {
    maxRange: 1000, damageMin: 13, damageMax: 21, cooldown: cooldownSeconds(.4),
  },
  ...Object.fromEntries(extendedWeapons.map(w => [w.id, w.config])),
  'weapon.gun.508mm.long': { maxRange: 2804, damageMin: 139, damageMax: 187, cooldown: cooldownSeconds(5.08) },
  [triple500.id]: { maxRange: 2540, damageMin: 136, damageMax: 184, cooldown: cooldownSeconds(5) },
  'weapon.gun.610mm.long': { maxRange: 3050, damageMin: 166, damageMax: 224, cooldown: cooldownSeconds(6.1) },
  'weapon.gun.800mm.super': { maxRange: 3620, damageMin: 218, damageMax: 294, cooldown: cooldownSeconds(8) },
  // ── 雪村 専用武器 ────────────────────────────────────────────────────
  'weapon.torpedo.yukimura.yukidaru': {
    speed: 5.5, damageMin: 75, damageMax: 115, lifetime: 180, cooldown: cooldownSeconds(60), hitRadius: 34, maxRange: 990, maxHeight: 0,
  },
  // ── 駆逐艦 追加武器 ──────────────────────────────────────────────────
  'weapon.gun.127mm.ap': {
    maxRange: 1380, damageMin: 45, damageMax: 72, cooldown: cooldownSeconds(1.5), hitRadius: 20, maxHeight: 230,
  },
  'weapon.torpedo.610mm.dd': {
    speed: 7, damageMin: 130, damageMax: 190, lifetime: 170, cooldown: cooldownSeconds(80), hitRadius: 33, maxRange: 1190, maxHeight: 0,
  },
  'weapon.aa.20mm.dd': {
    speed: 30, damageMin: 7, damageMax: 13, lifetime: 32, cooldown: cooldownSeconds(0.4), hitRadius: 12, maxRange: 650, maxHeight: 95,
  },
  'weapon.missile.antiship.dd': {
    speed: 11, damageMin: 50, damageMax: 80, lifetime: 160, cooldown: cooldownSeconds(30), hitRadius: 33, maxRange: 1760, maxHeight: 380,
  },
  'weapon.missile.sam.dd': {
    speed: 19, damageMin: 30, damageMax: 50, lifetime: 95, cooldown: cooldownSeconds(12), hitRadius: 30, maxRange: 1805, maxHeight: 520,
  },
  // ── 巡洋艦 追加武器 ──────────────────────────────────────────────────
  'weapon.gun.203mm.forward': {
    maxRange: 1980, damageMin: 60, damageMax: 95, cooldown: cooldownSeconds(2.4), hitRadius: 24, maxHeight: 380,
  },
  'weapon.gun.203mm.aft': {
    maxRange: 1980, damageMin: 60, damageMax: 95, cooldown: cooldownSeconds(2.4), hitRadius: 24, maxHeight: 380,
  },
  'weapon.secondary.100mm.cl': {
    maxRange: 960, damageMin: 18, damageMax: 28, cooldown: cooldownSeconds(0.8), hitRadius: 17, maxHeight: 200,
  },
  'weapon.torpedo.610mm.cl': {
    speed: 7, damageMin: 130, damageMax: 190, lifetime: 170, cooldown: cooldownSeconds(85), hitRadius: 33, maxRange: 1190, maxHeight: 0,
  },
  'weapon.aa.sam.cl': {
    speed: 20, damageMin: 45, damageMax: 70, lifetime: 200, cooldown: cooldownSeconds(10), hitRadius: 42, maxRange: 3200, maxHeight: 620,
  },
  'weapon.missile.cruise.cl': {
    speed: 10, damageMin: 90, damageMax: 140, lifetime: 320, cooldown: cooldownSeconds(45), hitRadius: 48, maxRange: 3200, maxHeight: 600,
  },
  // ── 戦艦 追加武器 ─────────────────────────────────────────────────────
  'weapon.gun.406mm.he.forward': {
    maxRange: 2000, damageMin: 65, damageMax: 100, cooldown: cooldownSeconds(3.2), hitRadius: 30, maxHeight: 400,
  },
  'weapon.gun.406mm.he.center': {
    maxRange: 2000, damageMin: 65, damageMax: 100, cooldown: cooldownSeconds(3.2), hitRadius: 30, maxHeight: 400,
  },
  'weapon.gun.406mm.he.aft': {
    maxRange: 2000, damageMin: 65, damageMax: 100, cooldown: cooldownSeconds(3.2), hitRadius: 30, maxHeight: 400,
  },
  'weapon.gun.460mm.forward': {
    maxRange: 2600, damageMin: 130, damageMax: 195, cooldown: cooldownSeconds(4.5), hitRadius: 36, maxHeight: 580,
  },
  'weapon.gun.460mm.center': {
    maxRange: 2600, damageMin: 130, damageMax: 195, cooldown: cooldownSeconds(4.5), hitRadius: 36, maxHeight: 580,
  },
  'weapon.gun.460mm.aft': {
    maxRange: 2600, damageMin: 130, damageMax: 195, cooldown: cooldownSeconds(4.5), hitRadius: 36, maxHeight: 580,
  },
  'weapon.secondary.127mm.bb.port': {
    maxRange: 1000, damageMin: 22, damageMax: 35, cooldown: cooldownSeconds(0.9), hitRadius: 18, maxHeight: 190,
  },
  'weapon.secondary.127mm.bb.starboard': {
    maxRange: 1000, damageMin: 22, damageMax: 35, cooldown: cooldownSeconds(0.9), hitRadius: 18, maxHeight: 190,
  },
  'weapon.torpedo.610mm.bb': {
    speed: 7, damageMin: 130, damageMax: 190, lifetime: 170, cooldown: cooldownSeconds(90), hitRadius: 33, maxRange: 1190, maxHeight: 0,
  },
  'weapon.aa.ciws.bb': {
    speed: 36, damageMin: 10, damageMax: 18, lifetime: 26, cooldown: cooldownSeconds(0.2), hitRadius: 14, maxRange: 600, maxHeight: 160,
  },
  'weapon.missile.antiship.bb': {
    speed: 12, damageMin: 65, damageMax: 95, lifetime: 190, cooldown: cooldownSeconds(32), hitRadius: 42, maxRange: 2280, maxHeight: 480,
  },
  // Canonical IDs (position-agnostic) — used by player weapons from the prep screen
  'weapon.gun.152mm.twin': {
    maxRange: 1600, damageMin: 50, damageMax: 80, cooldown: cooldownSeconds(1.8), hitRadius: 22, maxHeight: 300,
  },
  'weapon.gun.203mm.patrol': {
    maxRange: 3800, damageMin: 80, damageMax: 115, cooldown: cooldownSeconds(4), hitRadius: 32, maxHeight: 450,
  },
  'weapon.gun.203mm': {
    maxRange: 1980, damageMin: 60, damageMax: 95, cooldown: cooldownSeconds(2.4), hitRadius: 24, maxHeight: 380,
  },
  'weapon.gun.406mm.twin': {
    maxRange: 2200, damageMin: 85, damageMax: 130, cooldown: cooldownSeconds(3.6), hitRadius: 27, maxHeight: 430,
  },
  'weapon.gun.406mm.he': {
    maxRange: 2000, damageMin: 65, damageMax: 100, cooldown: cooldownSeconds(3.2), hitRadius: 30, maxHeight: 400,
  },
  'weapon.gun.460mm': {
    maxRange: 2600, damageMin: 130, damageMax: 195, cooldown: cooldownSeconds(4.5), hitRadius: 36, maxHeight: 580,
  },
  'weapon.secondary.152mm.twin': {
    maxRange: 1300, damageMin: 28, damageMax: 45, cooldown: cooldownSeconds(1.2), hitRadius: 21, maxHeight: 240,
  },
  'weapon.secondary.127mm.bb': {
    maxRange: 1000, damageMin: 22, damageMax: 35, cooldown: cooldownSeconds(0.9), hitRadius: 18, maxHeight: 190,
  },
  // Position-specific aliases (ships.json enemies use these IDs)
  'weapon.gun.406mm.twin.forward': {
    maxRange: 2200, damageMin: 85, damageMax: 130, cooldown: cooldownSeconds(3.6), hitRadius: 27, maxHeight: 430,
  },
  'weapon.gun.406mm.twin.center': {
    maxRange: 2200, damageMin: 85, damageMax: 130, cooldown: cooldownSeconds(3.6), hitRadius: 27, maxHeight: 430,
  },
  'weapon.gun.406mm.twin.aft': {
    maxRange: 2200, damageMin: 85, damageMax: 130, cooldown: cooldownSeconds(3.6), hitRadius: 27, maxHeight: 430,
  },
  'weapon.secondary.152mm.twin.port': {
    maxRange: 1300, damageMin: 28, damageMax: 45, cooldown: cooldownSeconds(1.2), hitRadius: 21, maxHeight: 240,
  },
  'weapon.secondary.152mm.twin.starboard': {
    maxRange: 1300, damageMin: 28, damageMax: 45, cooldown: cooldownSeconds(1.2), hitRadius: 21, maxHeight: 240,
  },
  'weapon.missile.cruiser.standard': {
    speed: 13, damageMin: 55, damageMax: 85, lifetime: 180, cooldown: cooldownSeconds(28), hitRadius: 36, maxRange: 2200, maxHeight: 420,
  },
  'weapon.missile.battleship.longrange': {
    speed: 14, damageMin: 80, damageMax: 120, lifetime: 240, cooldown: cooldownSeconds(40), hitRadius: 45, maxRange: 3200, maxHeight: 560,
  },
  'weapon.boss.460mm.twin.forward': {
    maxRange: 2600, damageMin: 110, damageMax: 165, cooldown: cooldownSeconds(5), hitRadius: 22, maxHeight: 520,
  },
  'weapon.boss.460mm.twin.center': {
    maxRange: 2600, damageMin: 110, damageMax: 165, cooldown: cooldownSeconds(5), hitRadius: 22, maxHeight: 520,
  },
  'weapon.boss.460mm.twin.aft': {
    maxRange: 2600, damageMin: 110, damageMax: 165, cooldown: cooldownSeconds(5), hitRadius: 22, maxHeight: 520,
  },
}

export function getWeaponStrategy(type: WeaponType): WeaponStrategy {
  return WEAPON_STRATEGIES[type]
}

export function getWeaponConfig(weaponId: string, type: WeaponType): WeaponConfig {
  const override = WEAPON_CONFIG_OVERRIDES[weaponId]
  const config = { ...WEAPON_CONFIGS[type], muzzleMps: undefined, ...override }
  // Catalogue entries already include flight data. Legacy mounts supply just their range.
  if ((type === 'gun' || type === 'secondary') && override?.speed === undefined) {
    const muzzle = muzzleSpeedMps(ballisticProfile(weaponId)?.barrelLength)
    return { ...config, ...gunFlight(muzzle, config.maxRange) }
  }
  return config
}
