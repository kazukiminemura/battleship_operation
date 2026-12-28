import type { ShipDesignLayout } from '../data/ship-design-layout'
export type Vec3 = { x: number; y: number; z: number }
export interface GunBore { origin: Vec3; direction: Vec3; visualOrigins?: Vec3[] }

export const MAX_MAIN_GUN_BARRELS = 7
export const MAX_WEAPON_SLOTS = 8

/** Model measurements from the pivot to the muzzle, above the waterline. */
type MuzzleGeometry = Readonly<{ extensionM: number; heightM: number }>

export interface MapObstacle {
  port?: boolean
  id: string
  x: number
  y: number
  rx: number
  ry: number
  points?: { x: number; y: number }[]  // shared polygon coastline for rendering and collision
}

export type WeaponType = 'gun' | 'secondary' | 'torpedo' | 'aa' | 'missile'

export type SpeedLevel = 'full' | 'cruise' | 'slow' | 'stop' | 'reverse'

export type WeatherCondition = 'clear' | 'rain' | 'night'

export interface WeaponMount {
  rotation?: 0 | 90 | 180 | 270
  muzzle?: MuzzleGeometry
  instanceId?: string
  mount?: { x: number; y: number }
  firingArc?: { center: number; width: number }
  barrels?: number
  mountHeight?: number
}

export interface WeaponState extends WeaponMount {
  id: string
  name: string
  type: WeaponType
  mounts?: WeaponMount[]
  cooldownTick: number
  waveCharge?: { startedAt: number; fireAt: number; target: Vec3 }
  waveBeam?: {
    startedAt: number
    endsAt: number
    aimDistance: number
    emitters: { index: number; barrel: number; direction: Vec3; initialDamage: number; pulseDamage: number; hit?: boolean }[]
  }
  /** Remaining post-reload wait for automatic fire only. */
  autoFireDelayTicks?: number
  reloadRate?: number
  damageRate?: number
  ammo: number
  maxAmmo: number
  autoFire: boolean
}

export interface ShipEntity {
  systems?: import('../data/system-ratings').SystemRatings
  barrier?: number
  lastDrillTick?: number
  damageControl?: import('./damage-control').DamageControl
  superweaponScale?: number
  superweapon?: '疾風' | '天蓋' | '大和城'
  directHits?: Partial<Record<'艦首' | '艦尾' | '左舷' | '右舷', number>>
  brokenSection?: '機関' | '飛行甲板' | '誘導弾発射機'
  kind: 'ship'
  id: string
  pos: Vec3
  vel: Vec3
  angle: number
  hp: number
  maxHp: number
  speed: number        // current speed (units/tick)
  targetSpeed: number  // acceleration target (units/tick)
  speedLevel: SpeedLevel
  maxSpeed: number
  turnRate: number
  helm?: number        // requested turn this tick (radians)
  rudder?: number      // actual turn at cruise speed (radians per tick)
  detectionRange: number  // visual detection radius in world units
  weapons: WeaponState[]
  armor: number
  armorBonus?: number
  refits?: readonly string[]
  towerMount?: { x: number; y: number }
  designLayout?: ShipDesignLayout
  gallery?: import('./gallery-defense').GalleryMount[]
  traverse?: import('./turret-traverse').TraverseState
  team: 'player' | 'enemy'
  destroyed: boolean
  templateId: string
  autoPilot?: boolean
}

export interface ProjectileEntity {
  kind: 'projectile'
  id: string
  pos: Vec3
  vel: Vec3
  ownerId: string
  ownerTeam?: ShipEntity['team']
  aircraftOnly?: boolean
  weaponId?: string
  weaponType: WeaponType
  launchPos?: Vec3
  bore?: GunBore
  targetPos?: Vec3
  damage: number
  lifetime: number
  initialLifetime: number
  maxHeight: number
  destroyed: boolean
}

export interface BuildingEntity {
  nextShotTick?: number
  blastTick?: number
  runwayHits?: { along: number; across: number; tick: number }[]
  kind: 'building'
  id: string
  pos: Vec3
  hp: number
  maxHp: number
  radius: number
  team: 'enemy' | 'neutral'
  destroyed: boolean
  templateId: string
}

export interface AircraftEntity {
  kind: 'aircraft'
  payloadRate?: number
  airframe?: 'bomber' | 'heavy' | 'attacker' | 'fighter' | 'torpedo' | 'dive' | 'rocket'
    | 'gull' | 'twin' | 'naval-jet' | 'strike-jet' | 'flying-wing'
  id: string
  pos: Vec3
  vel: Vec3
  angle: number
  hp: number
  maxHp: number
  team: 'enemy'
  destroyed: boolean
  homeId: string
  bornTick: number
  phase: 'takeoff' | 'attack' | 'return' | 'crashing' | 'crashed'
  crashTick?: number
  impactTick?: number
  impactOnLand?: boolean
}

interface ObjectiveEntity {
  kind: 'objective'
  id: string
  completed: boolean
}

export type Entity = ShipEntity | ProjectileEntity | ObjectiveEntity | BuildingEntity | AircraftEntity

export function isShip(e: Entity): e is ShipEntity        { return e.kind === 'ship' }
export function isBuilding(e: Entity): e is BuildingEntity { return e.kind === 'building' }

export function activeFlagship(state: CombatState): ShipEntity | undefined {
  const ship = state.entities.get('ship.player')
  return ship?.kind === 'ship' && !ship.destroyed ? ship : undefined
}

export interface EnemyContact {
  pos: Vec3
  tick: number  // tick when last detected
}

export interface RushState {
  charge: number
  armed: boolean
  until: number
  limit: number
  chain: number
  chainUntil: number
  best: number
  score: number
}

export interface CombatState {
  enemyModifiers?: Readonly<{ hp: number; attack: number; speed: number }>
  sonarContact?: { pos: Vec3; distance: number }
  missileContact?: { pos: Vec3; distance: number }
  detectedThreatIds?: string[]
  entryPath?: { x: number; y: number }[]
  approachRoute?: import('../data/approach').Approach
  engagementTick?: number
  extraction?: { target: Vec3; startedTick: number }
  operation?: import('./operations').Operation
  selectedEscort?: string
  escortOrders?: Record<string, import('./escorts').FleetOrder>
  fleetOrder?: import('./escorts').FleetOrder
  bonusSeed?: number
  bonus?: import('./bonus-mission').BonusMission
  rush?: RushState
  tick: number
  stage: number
  stageName: string
  facilityGoal?: number
  opening?: import('../data/enemy-formation').Opening
  flagshipGoal?: boolean
  maxStage: number
  weather: WeatherCondition
  mapObstacles: MapObstacle[]
  entities: Map<string, Entity>
  /** Sorted ship ID pairs already charged for the current contact. */
  impactPairs?: readonly (readonly [string, string])[]
  eventLog: CombatEvent[]
  missionResult: 'none' | 'completed' | 'failed'
  metrics: Metrics
  detectedByPlayer: Set<string>                // entity IDs currently visible to player
  radarLocks: Map<string, number>             // target ID to last successful radar sweep tick
  enemyContacts: Map<string, EnemyContact>     // last known positions of enemy ships
}

export type CommandType =
  | 'repair' | 'smoke' | 'fleet.next' | 'fleet.select'
  | 'rush' | 'move' | 'rotate' | 'stop'
  | 'speed.up' | 'speed.down'
  | 'aim.slot' | 'fire.slot'
  | 'fire.primary' | 'fire.secondary' | 'fire.torpedo' | 'fire.aa' | 'fire.missile'

export interface Command {
  tick: number
  actorId: string
  type: CommandType
  target?: Vec3
  value?: number
}

type EventType =
  | 'rush.started' | 'rush.ready' | 'rush.kill'
  | 'weapon.fired'
  | 'weapon.hit'
  | 'weapon.missed'
  | 'tank.exploded'
  | 'entity.spawned'
  | 'entity.destroyed'
  | 'damage.taken'
  | 'ship.collision'
  | 'objective.completed'
  | 'mission.completed'
  | 'mission.failed'

export interface CombatEvent {
  tick: number
  type: EventType
  sourceId?: string
  targetId?: string
  weaponId?: string
  damage?: number
  blastRadius?: number
  position?: Vec3
  launchPosition?: Vec3
  targetPosition?: Vec3
  points?: number
  salvoCount?: number
  muzzlePositions?: Vec3[]
  bores?: (GunBore | undefined)[]
  hitSection?: string
}

export interface Metrics {
  result: 'none' | 'completed' | 'failed'
  durationTicks: number
  playerDamageTaken: number
  playerAmmoSpent: number
  hitCountByWeapon: Record<string, number>
  shotCountByWeapon: Record<string, number>
  fireSurvey?: import('./fire-survey').FireSurvey
  damageByWeapon: Record<string, number>
  enemiesDestroyed: number
}
