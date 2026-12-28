import { defaultHLGDesign } from '../../designer/hlg-layout'
import { designLayoutFromHLG, hlgDesignToLoadout, towerMountFromHLG } from '../../designer/hlg-loadout'
import { systemRatings } from './system-ratings'
import { DEFAULT_ARMAMENT, LIGHT_CRUISER_ID, PROTOTYPE_HULLS, prototypeForHull, YUKIMURA_ID } from './default-armament'
import { coastalBatteries } from './coastal-battery'
import { enemyClasses, flagshipTemplateId, gradePatrol } from './enemy-classes'
import { enemyFormation, type Opening } from './enemy-formation'
import { FLAGSHIP_ID } from '../simulation/mission'
import { debugBatteries, TEST_SHIP_ID, TEST_SHIP } from './debug-batteries'
import { mineKind } from '../simulation/mines'
import { HAYATE_HULL, HAYATE_ID, HAYATE_WEAPONS } from './hayate'
import type { WeaponMount } from '../simulation/types'
import { equipSuperweapon, superweaponScale } from '../simulation/superweapon'
import { buildingScale, buildingSite } from './facilities'
import { isPortSite, portSites } from './port'
import { campaignStages } from './campaign-stages'
import { CHART_SCALE, chartPoint } from './sea-scale'
import { airfield } from './airfield'
import { MAX_WEAPON_SLOTS, type BuildingEntity, type ShipEntity, type CombatState, type Entity, type MapObstacle, type Metrics, type WeaponState, type WeaponType, type WeatherCondition } from '../simulation/types'
import { naturalCoastline } from './coastlines'
import { hullById, NATIONAL_HULLS } from './hull-catalog'
import shipTemplates from './ships.json'
import { getDefaultLoadout, mountedWeapon, starterLoadout } from './weapon-catalog'
import { WEAPON_SHOP } from './weapon-shop'
import { specifications, WAVE_CANNON_ID } from './extended-weapons'
import type { ShipDesignLayout } from './ship-design-layout'
import { KNOTS_PER_UNIT, WORLD_SIZE } from '../simulation/movement'
import { clearShore } from '../simulation/shore-contact'
import { exercisePatrols, placeExerciseFleet } from './fleet-exercise'

export type PlayerShipType = 'destroyer' | 'cruiser' | 'battleship'

export interface ShipTemplate {
  id: string
  hp: number
  armor: number
  maxSpeed: number
  turnRate: number
  detectionRange: number
  weapons: WeaponTemplate[]
}

export interface WeaponTemplate extends WeaponMount {
  id: string
  name?: string
  type: WeaponType
  ammo: number
  mounts?: WeaponMount[]
}

export interface StaticData {
  ships: Record<string, ShipTemplate>
  missionId: string
  stages: StageDefinition[]
}

export const STATIC_DATA: StaticData = {
  missionId: 'mission.mvp.open_water',
  ships: { ...shipTemplates } as Record<string, ShipTemplate>,
  stages: campaignStages,
}

export interface StageDefinition {
  origin: import('./sea-scale').ChartOrigin
  approachRoute?: import('./approach').Approach
  entryPath?: { x: number; y: number }[]
  stage: number
  name: string
  opening?: Opening
  destroyers: number
  cruisers: number
  buildings: number
  mapObstacles: MapObstacle[]
  facilityGoal?: number
  flagshipGoal?: boolean
  approach: string
  airfield: { x: number; y: number; ns: boolean }
  patrols: [number, number][]
  deployment: { x: number; y: number; angle: number }
  boss?: { x: number; y: number }
  withdrawal?: { x: number; y: number }
  weather?: WeatherCondition
}

// Speed reduction per armor point: heavier armor = more displacement = slower hull
export const ARMOR_WEIGHT_K = 0.004

const DEBUG_STAGE_NUMBER = 99
const DEBUG_ENEMY_HP_MULTIPLIER = 4
const DEBUG_BOSS_HP_MULTIPLIER = 2.5
const DEBUG_RELOAD_RATE: Record<WeaponType, number> = {
  gun: 4, secondary: 4, torpedo: 12, missile: 12, aa: 2,
}
const DEBUG_PLAYER_SPEED_KNOTS = 200
const DEBUG_PLAYER_SPEED = DEBUG_PLAYER_SPEED_KNOTS / KNOTS_PER_UNIT
const DEBUG_PLAYER_DETECTION_RANGE = WORLD_SIZE * 2
const debugAirfield = { x: 6750, y: 7600 }
const DEBUG_MAP_OBSTACLES: MapObstacle[] = [
  { id: 'debug.island.north-wall-a', x: 3300, y: 3600, rx: 900, ry: 470 },
  { id: 'debug.island.north-wall-b', x: 5650, y: 3150, rx: 1120, ry: 380 },
  { id: 'debug.island.north-wall-c', x: 8500, y: 3550, rx: 1040, ry: 520 },
  { id: 'debug.island.north-wall-d', x: 11800, y: 3250, rx: 980, ry: 430 },
  { id: 'debug.island.mid-left', x: 3600, y: 7000, rx: 1080, ry: 720 },
  { id: 'debug.island.mid-spine-a', ...debugAirfield, rx: 700, ry: 1420 },
  { id: 'debug.island.mid-spine-b', x: 8500, y: 7850, rx: 660, ry: 1160 },
  { id: 'debug.island.mid-right', x: 12400, y: 7200, rx: 1060, ry: 720 },
  { id: 'debug.island.south-left', x: 3000, y: 11200, rx: 980, ry: 620 },
  { id: 'debug.island.south-gate', x: 6500, y: 11900, rx: 1320, ry: 430 },
  { id: 'debug.island.south-right', x: 11800, y: 11100, rx: 1120, ry: 660 },
  { id: 'debug.island.far-east-reef', x: 14500, y: 8600, rx: 620, ry: 1180 },
  { id: 'debug.island.far-west-reef', x: 1450, y: 8800, rx: 620, ry: 1180 },
]

function testShipWeapons(): WeaponTemplate[] {
  const weapons = starterLoadout('battleship').map((weapon, slot) => ({ ...weapon, ...debugBatteries[slot] }))
  // Keep the first five keys and clear the funnel and its AA gallery.
  const rapid = specifications.get('weapon.secondary.research.laser')!
  const mounts = [{ x: 0, y: .38, barrels: 1, mountHeight: 6 }]
  weapons.push(mountedWeapon(rapid, mounts, weapons.length))
  for (const [kind, y] of [['field', -.79], ['timer', .85]] as const) {
    const launcher = specifications.get('weapon.torpedo.mine.' + kind)!
    weapons.push(mountedWeapon(launcher, [{ x: 0, y, barrels: launcher.barrels, mountHeight: 0 }], weapons.length))
  }
  return weapons
}

STATIC_DATA.ships[TEST_SHIP_ID] = {
  id: TEST_SHIP_ID, hp: TEST_SHIP.hp, armor: TEST_SHIP.armor, maxSpeed: TEST_SHIP.maxSpeed,
  turnRate: TEST_SHIP.turnRate, detectionRange: DEBUG_PLAYER_DETECTION_RANGE, weapons: testShipWeapons(),
}

STATIC_DATA.ships[HAYATE_ID] = {
  id: HAYATE_ID, hp: HAYATE_HULL.hp, armor: HAYATE_HULL.armor,
  maxSpeed: HAYATE_HULL.maxSpeed, turnRate: HAYATE_HULL.turnRate,
  detectionRange: 2600, weapons: HAYATE_WEAPONS,
}

for (const [id, detectionRange] of [[LIGHT_CRUISER_ID, 3000], [YUKIMURA_ID, 3600]] as const) {
  const { shipType, hp, armor, maxSpeed, turnRate } = hullById.get(id)!
  STATIC_DATA.ships[id] = {
    id, hp, armor, maxSpeed, turnRate, detectionRange, weapons: getDefaultLoadout(shipType, id),
  }
}

for (const { templateId, template } of enemyClasses) {
  STATIC_DATA.ships[templateId] = { id: templateId, ...template }
}

for (const { templateId, shipType, hp, armor, maxSpeed, turnRate } of NATIONAL_HULLS) {
  const base = STATIC_DATA.ships[PROTOTYPE_HULLS[shipType]]!
  STATIC_DATA.ships[templateId] = { ...base, id: templateId, hp, armor, maxSpeed, turnRate }
}

interface ShipSpawn {
  id: string
  templateId: string
  x: number
  y: number
  angle: number
  team: ShipEntity['team']
}

function makePlayerShip(type: PlayerShipType, deployment: StageDefinition['deployment'], customTemplateId?: string): ShipEntity {
  return {
    ...makeShipFromTemplate({
    id: 'ship.player',
    templateId: customTemplateId ?? PROTOTYPE_HULLS[type],
    ...deployment,
    team: 'player',
    }),
    ...(customTemplateId === HAYATE_ID || customTemplateId === TEST_SHIP_ID
      ? {} : { weapons: getDefaultLoadout(type, customTemplateId).map(makeWeaponState) }),
    autoPilot: true,
  }
}

export function makeShipFromTemplate(spawn: ShipSpawn): ShipEntity {
  const template = STATIC_DATA.ships[spawn.templateId]
  if (!template) throw new Error(`Unknown ship template: ${spawn.templateId}`)

  return {
    kind: 'ship',
    id: spawn.id,
    pos: { x: spawn.x, y: spawn.y, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    angle: spawn.angle,
    hp: template.hp,
    maxHp: template.hp,
    armor: template.armor ?? 0,
    speed: 0,
    targetSpeed: 0,
    speedLevel: 'stop',
    maxSpeed: template.maxSpeed,
    turnRate: template.turnRate,
    detectionRange: template.detectionRange,
    weapons: template.weapons.slice(0, MAX_WEAPON_SLOTS).map(makeWeaponState),
    team: spawn.team,
    destroyed: false,
    templateId: template.id,
  }
}

function applyArmorBonus(ship: ShipEntity, bonus: number): ShipEntity {
  const template = STATIC_DATA.ships[ship.templateId]!
  const totalArmor = template.armor + bonus
  return {
    ...ship,
    armor: totalArmor,
    armorBonus: bonus,
    maxSpeed: template.maxSpeed / (1 + bonus * ARMOR_WEIGHT_K),
  }
}

function makeWeaponState(template: WeaponTemplate): WeaponState {
  return {
    id: template.id,
    ...(template.muzzle && { muzzle: template.muzzle }),
    instanceId: template.instanceId,
    name: template.name ?? template.id,
    type: template.type,
    mount: template.mount ? { ...template.mount } : undefined,
    firingArc: template.firingArc ? { ...template.firingArc } : undefined,
    mounts: template.mounts?.map(mount => ({
      ...mount,
      mount: mount.mount ? { ...mount.mount } : undefined,
      firingArc: mount.firingArc ? { ...mount.firingArc } : undefined,
    })),
    barrels: template.barrels,
    mountHeight: template.mountHeight,
    cooldownTick: 0,
    ammo: template.ammo,
    maxAmmo: template.ammo,
    // Let the player choose the patch of water before spending a mine.
    autoFire: !mineKind(template.id),
  }
}

function makeBuilding(id: string, x: number, y: number, hp: number, radius: number, templateId: string): BuildingEntity {
  return {
    kind: 'building',
    id,
    pos: { x, y, z: 0 },
    hp,
    maxHp: hp,
    radius: isPortSite({ templateId }) || buildingSite(templateId) === 'airfield' ? radius : radius * buildingScale,
    team: 'enemy',
    destroyed: false,
    templateId,
  }
}

export function createInitialState(
  playerType: PlayerShipType = 'destroyer',
  stageNumber: number | StageDefinition = 1,
  customLoadout?: WeaponTemplate[],
  customTemplateId?: string,
  armorBonus = 0,
  towerMount?: { x: number; y: number },
  designLayout?: ShipDesignLayout,
  designedSpeedKnots?: number,
): CombatState {
  const stage = typeof stageNumber === 'number' ? getStageDefinition(stageNumber) : stageNumber
  const entities = new Map<string, Entity>()
  const playerShip = makePlayerShip(playerType, stage.deployment, customTemplateId)
  // Direct sorties also need the fitted positions, especially around flight decks.
  const hull = customTemplateId && !customLoadout ? hullById.get(customTemplateId) : undefined
  if (hull && hull.templateId !== prototypeForHull(hull.shipType, hull.templateId)) {
    const design = defaultHLGDesign(hull)
    customLoadout = hlgDesignToLoadout(hull, design)
    designLayout = designLayoutFromHLG(hull, design)
    towerMount = towerMountFromHLG(hull, design)
  }
  const armoredShip = armorBonus > 0 ? applyArmorBonus(playerShip, armorBonus) : playerShip
  const finalPlayer = customLoadout
    ? {
      ...armoredShip, weapons: customLoadout.map(makeWeaponState), towerMount,
      designLayout: designLayout ? structuredClone(designLayout) : undefined,
      // The designer already accounts for armor weight in its propulsion calculation.
      maxSpeed: designedSpeedKnots == null ? armoredShip.maxSpeed : designedSpeedKnots / KNOTS_PER_UNIT,
    }
    : armoredShip
  entities.set('ship.player', finalPlayer)

  let offset = 0
  for (const { role, templateId, count } of enemyFormation(stage)) {
    for (const [index, x, y, heading] of makeEnemyFormation(stage, offset, count)) {
      const id = `ship.enemy.${role}.${String(index + 1).padStart(2, '0')}`
      const angle = stage.opening === 'convoy' ? Math.PI : heading
      const patrol = makeShipFromTemplate({ id, templateId, x, y, angle, team: 'enemy' })
      entities.set(id, gradePatrol(patrol, stage.stage))
    }
    offset += count
  }

  if (stage.boss) {
    const flagship = makeShipFromTemplate({
      id: FLAGSHIP_ID,
      templateId: flagshipTemplateId,
      ...stage.boss,
      angle: Math.PI / 2,
      team: 'enemy',
    })
    // Shore clearance must already use the full encounter footprint.
    flagship.superweaponScale = superweaponScale[stage.stage]
    // Apply once at spawn, before campaign modifiers and phase changes.
    if (flagship.superweaponScale !== undefined) {
      flagship.maxHp *= 3
      flagship.hp = flagship.maxHp
    }
    entities.set(FLAGSHIP_ID, flagship)
  }

  return equipSuperweapon({
    ...initialBattle(entities, stage.mapObstacles, makeStageBuildings(stage)),
    stage: stage.stage,
    stageName: stage.name,
    opening: stage.opening,
    entryPath: stage.entryPath,
    approachRoute: stage.approachRoute,
    facilityGoal: stage.facilityGoal,
    flagshipGoal: stage.flagshipGoal,
    maxStage: STATIC_DATA.stages.length,
    weather: stage.weather ?? 'clear',
  })
}

export function createDebugState(playerType: PlayerShipType = 'battleship', customTemplateId?: string, units?: number, wave = false): CombatState {
  const entities = new Map<string, Entity>()
  const templateId = customTemplateId ?? (playerType === 'battleship' ? TEST_SHIP_ID : undefined)
  const player = makePlayerShip(playerType, { x: 8000, y: 15000, angle: -Math.PI / 2 }, templateId)
  if (wave && templateId === TEST_SHIP_ID) {
    const cannon = WEAPON_SHOP.find(w => w.id === WAVE_CANNON_ID)!
    const bow = DEFAULT_ARMAMENT.battleship[0]!.positions.map(position => ({ ...position, barrels: 1 }))
    player.weapons[0] = { ...makeWeaponState(mountedWeapon(cannon, bow, 0)), autoFire: false }
  }
  entities.set('ship.player', {
    ...player,
    systems: systemRatings([{ partId: 'part.aux.radar' }]),
    speed: DEBUG_PLAYER_SPEED,
    targetSpeed: DEBUG_PLAYER_SPEED,
    speedLevel: 'full',
    maxSpeed: DEBUG_PLAYER_SPEED,
    detectionRange: DEBUG_PLAYER_DETECTION_RANGE,
    armor: 9900,
    weapons: player.weapons.map(w => {
      // Preserve sustained firing time with the faster reloads.
      const reloadRate = DEBUG_RELOAD_RATE[w.type]
      return { ...w, reloadRate, ammo: w.ammo * reloadRate, maxAmmo: w.maxAmmo * reloadRate }
    }),
  })

  function makePatrol(templateId: string, index: number, x = 0, y = 0) {
    const className = templateId.includes('cruiser') ? 'cruiser' : 'destroyer'
    const id = `ship.debug.enemy.${className}.${String(index + 1).padStart(2, '0')}`
    const patrol = makeShipFromTemplate({ id, templateId, x, y, angle: Math.PI / 2, team: 'enemy' })
    return gradePatrol(hardenDebugEnemy(patrol), DEBUG_STAGE_NUMBER)
  }
  const patrols = units === undefined
    ? makeDebugEnemySpawns().map(([x, y, id], i) => makePatrol(id, i, x, y))
    : exercisePatrols(units).map((id, i) => makePatrol(id, i))
  for (const patrol of patrols) entities.set(patrol.id, patrol)
  const boss = hardenDebugEnemy(makeShipFromTemplate({
    id: 'ship.debug.enemy.boss.dreadnought',
    templateId: flagshipTemplateId,
    x: 8000,
    y: 1450,
    angle: Math.PI / 2,
    team: 'enemy',
  }))
  entities.set(boss.id, boss)
  if (units !== undefined) placeExerciseFleet(player, boss, patrols, DEBUG_MAP_OBSTACLES)

  return {
    ...initialBattle(entities, DEBUG_MAP_OBSTACLES, makeDebugBuildings()),
    stage: DEBUG_STAGE_NUMBER,
    stageName: 'Debug Maze Fleet',
    maxStage: DEBUG_STAGE_NUMBER,
    weather: 'clear',
  }
}

type BuildingSpawn = Parameters<typeof makeBuilding>

function initialBattle(entities: Map<string, Entity>, islands: MapObstacle[], buildings: BuildingSpawn[]):
  Pick<CombatState, 'tick' | 'mapObstacles' | 'entities' | 'eventLog' | 'missionResult' | 'metrics' | 'detectedByPlayer' | 'radarLocks' | 'enemyContacts'> {
  for (const ship of entities.values()) {
    if (ship.kind === 'ship') ship.pos = clearShore(ship, islands, WORLD_SIZE)
  }
  for (const spawn of buildings) entities.set(spawn[0], makeBuilding(...spawn))

  const metrics: Metrics = {
    result: 'none', durationTicks: 0, playerDamageTaken: 0, playerAmmoSpent: 0,
    hitCountByWeapon: {}, shotCountByWeapon: {}, damageByWeapon: {}, enemiesDestroyed: 0,
  }

  return {
    tick: 0,
    mapObstacles: islands.map(obstacle => ({ ...obstacle })),
    entities,
    eventLog: [],
    missionResult: 'none',
    metrics,
    detectedByPlayer: new Set<string>(),
    radarLocks: new Map(),
    enemyContacts: new Map(),
  }
}

function shapeIsland(island: MapObstacle, variant: number, axis?: 'x' | 'y') {
  if (axis) {
    // Reserve dry ground for both thresholds and the outer apron corners.
    const major = axis === 'x' ? 'rx' : 'ry'
    const minor = axis === 'x' ? 'ry' : 'rx'
    island[major] = Math.max(island[major], airfield.runway * .62)
    island[minor] = Math.max(island[minor], airfield.row * 2)
  }
  island.points = naturalCoastline(island, variant, axis ? .84 : 0)
}

DEBUG_MAP_OBSTACLES.forEach((obstacle, i) => shapeIsland(obstacle, i, obstacle.id === 'debug.island.mid-spine-a' ? 'y' : undefined))

function hardenDebugEnemy(ship: ShipEntity): ShipEntity {
  const multiplier = ship.templateId === flagshipTemplateId
    ? DEBUG_BOSS_HP_MULTIPLIER
    : DEBUG_ENEMY_HP_MULTIPLIER
  const maxHp = Math.round(ship.maxHp * multiplier)
  return { ...ship, hp: maxHp, maxHp }
}

function makeStageBuildings(stage: StageDefinition): BuildingSpawn[] {
  const templates: [string, number, number, string][] = [
    ['command', 180, 44, 'building.command.bunker'],
    ['radar', 95, 34, 'building.radar.tower'],
    ['depot', 130, 40, 'building.supply.depot'],
  ]
  const port = stage.mapObstacles.find(o => o.port)!
  const buildings: BuildingSpawn[] = []
  if (stage.opening === 'submarines') {
    const base = chartPoint(stage.origin, 8150, 10100)
    buildings.push(['building.stage4.seabed', base.x, base.y, 200, 48, 'building.enemy.seabed'])
  }
  for (let i = 0; i < Math.min(stage.buildings, templates.length); i++) {
    const obstacle = i === 0 ? port : stage.mapObstacles[i - 1]!
    const [name, hp, radius, templateId] = templates[i]!
    // Imported shores use an interior point so facilities stay on dry ground.
    buildings.push([
      `building.stage${stage.stage}.${name}`,
      obstacle.x,
      obstacle.y - (i === 0 ? 120 : 0),
      hp,
      radius,
      templateId,
    ])
  }
  const strip = stage.airfield
  buildings.push([
    `building.stage${stage.stage}.airfield`, strip.x, strip.y, 240, 85,
    strip.ns ? 'building.airfield.ns' : 'building.airfield.base',
  ])
  portSites.forEach((site, i) => {
    buildings.push([`building.stage${stage.stage}.port.${i}`, port.x + site.x, port.y + site.y,
      site.hp, site.radius, site.templateId])
  })
  buildings.push(...coastalBatteries(stage.stage, port))
  return buildings
}

function makeDebugBuildings(): BuildingSpawn[] {
  return [
    ['building.debug.airfield', debugAirfield.x, debugAirfield.y, 300, 85, 'building.airfield.ns'],
    ['building.debug.command.north', 8000, 3400, 220, 50, 'building.command.bunker'],
    ['building.debug.radar.west', 3520, 6380, 120, 34, 'building.radar.tower'],
    ['building.debug.radar.east', 12400, 6850, 120, 34, 'building.radar.tower'],
    ['building.debug.depot.south-a', 6500, 11780, 160, 42, 'building.supply.depot'],
    ['building.debug.depot.south-b', 11800, 10850, 160, 42, 'building.supply.depot'],
  ]
}

function getStageDefinition(stageNumber: number): StageDefinition {
  const clamped = Math.max(1, Math.min(STATIC_DATA.stages.length, Math.trunc(stageNumber)))
  return STATIC_DATA.stages[clamped - 1]!
}

function makeEnemyFormation(stage: StageDefinition, start: number, count: number): [number, number, number, number][] {
  // Stagger the escorts behind each patrol leader, continuing across ship classes.
  return Array.from({ length: count }, (_, i) => {
    const slot = start + i
    const [x, y] = stage.patrols[slot % stage.patrols.length]!
    const rank = Math.floor(slot / stage.patrols.length)
    // In the fleet battles, form three staggered columns per patrol station.
    // Extending a single chevron would put the outer wings on shore.
    const fleet = stage.stage >= 40 && stage.stage <= 60
    const column = rank % 3
    const offset = fleet ? [0, -550, 550][column]!
      : Math.ceil(rank / 2) * (rank % 2 ? -390 : 390) * CHART_SCALE
    const station = stage.entryPath?.[stage.entryPath.length - 1] ?? stage.deployment
    const heading = Math.atan2(station.y - y, station.x - x)
    const aft = fleet ? Math.floor(rank / 3) * 700 + (column ? 1000 : 0) : Math.abs(offset) * .55
    return [i,
      x + offset * Math.sin(heading) - aft * Math.cos(heading),
      y - offset * Math.cos(heading) - aft * Math.sin(heading),
      heading,
    ]
  })
}

function makeDebugEnemySpawns() {
  const spawns: [number, number, string][] = []
  const lanes = [
    { x: 1250, y0: 2200, y1: 14050, count: 14 },
    { x: 2350, y0: 2050, y1: 14350, count: 14 },
    { x: 4300, y0: 3600, y1: 14500, count: 12 },
    { x: 6100, y0: 4100, y1: 14600, count: 13 },
    { x: 9900, y0: 4100, y1: 14600, count: 13 },
    { x: 11700, y0: 3600, y1: 14500, count: 12 },
    { x: 13650, y0: 2050, y1: 14350, count: 14 },
    { x: 14750, y0: 2200, y1: 14050, count: 14 },
  ]

  for (const lane of lanes) {
    for (let i = 0; i < lane.count; i++) {
      const t = lane.count === 1 ? 0.5 : i / (lane.count - 1)
      const wave = Math.sin((i + lane.x) * 0.61) * 120
      const templateId = (spawns.length + i) % 5 === 0 ? 'hull.cruiser.basic' : 'hull.enemy.destroyer.basic'
      spawns.push([lane.x + wave, lane.y0 + (lane.y1 - lane.y0) * t, templateId])
    }
  }

  const ambushes: [number, number, string][] = [
    [3200, 7850, 'hull.enemy.destroyer.basic'],
    [4550, 9800, 'hull.cruiser.basic'],
    [5000, 10450, 'hull.enemy.destroyer.basic'],
    [5550, 9600, 'hull.enemy.destroyer.basic'],
    [6100, 10850, 'hull.cruiser.basic'],
    [6900, 8750, 'hull.enemy.destroyer.basic'],
    [10300, 10100, 'hull.cruiser.basic'],
    [10850, 11050, 'hull.enemy.destroyer.basic'],
    [11300, 9600, 'hull.enemy.destroyer.basic'],
    [12400, 7900, 'hull.enemy.destroyer.basic'],
    [7600, 5200, 'hull.cruiser.basic'],
    [8000, 5850, 'hull.enemy.destroyer.basic'],
    [8700, 5400, 'hull.enemy.destroyer.basic'],
    [7200, 11800, 'hull.enemy.destroyer.basic'],
    [8000, 12800, 'hull.cruiser.basic'],
    [8550, 12150, 'hull.enemy.destroyer.basic'],
    [9050, 13200, 'hull.enemy.destroyer.basic'],
    [3650, 13250, 'hull.cruiser.basic'],
    [4750, 13900, 'hull.enemy.destroyer.basic'],
    [11250, 13950, 'hull.enemy.destroyer.basic'],
    [12300, 13250, 'hull.cruiser.basic'],
  ]

  return spawns.concat(ambushes)
}
