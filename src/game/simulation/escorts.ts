import { makeShipFromTemplate } from '../data/masterdata'
import { obstacleSteer, shipCollisionAvoidance } from './ai'
import { movementScale, WORLD_SIZE } from './movement'
import { generateShipFireCommands } from './player-auto-commands'
import { contactEnvelope, shipContact } from './ship-contact'
import { hullTouchesLand } from './shore-contact'
import type { CombatState, Command, ShipEntity, WeaponType } from './types'

export const escortProjects = [
  { id: 'escort-1', label: '直衛駆逐艦', attack: '主砲・対空砲' },
  { id: 'escort-2', label: '雷撃駆逐艦', attack: '重魚雷・誘導弾' },
  { id: 'escort-3', label: '防空巡洋艦', attack: '副砲・対空砲' },
  { id: 'escort-4', label: '雷撃巡洋艦', attack: '重魚雷・主砲' },
  { id: 'escort-5', label: '誘導巡洋艦', attack: '対空・巡航弾' },
] as const

export type EscortRole = 'guard' | 'aa' | 'torpedo' | typeof escortProjects[number]['id']

const orders = ['follow', 'screen', 'guard', 'hold', 'focus', 'column'] as const
export type FleetOrder = typeof orders[number]
const labels = { follow: '追従', screen: '前衛', guard: '護衛', hold: '待機', focus: '集中', column: '縦陣' }

export function selectedEscort(state: CombatState) {
  const id = state.selectedEscort
  const ship = id && state.entities.get(id)
  return ship && ship.kind === 'ship' && !ship.destroyed ? id : undefined
}

export function cycleEscort(state: CombatState): CombatState {
  const alive = stations.filter(({ id }) => {
    const ship = state.entities.get(id)
    return ship?.kind === 'ship' && !ship.destroyed
  })
  const index = alive.findIndex(({ id }) => id === state.selectedEscort)
  return { ...state, selectedEscort: alive[index + 1]?.id }
}

function activeOrder(state: CombatState) {
  const id = selectedEscort(state)
  return (id && state.escortOrders?.[id]) || state.fleetOrder || 'follow'
}

export function fleetOrderLabel(state: CombatState): string {
  if (!selectedEscort(state) && state.escortOrders) return '個別'
  return labels[activeOrder(state)]
}

export function cycleFleetOrder(state: CombatState): CombatState {
  const id = selectedEscort(state)
  const next = orders[(orders.indexOf(activeOrder(state)) + 1) % orders.length]!
  if (id) return { ...state, escortOrders: { ...state.escortOrders, [id]: next } }
  return { ...state, fleetOrder: next, escortOrders: undefined }
}

// Keep each template's native ammunition, weapon variants and number of mounts.
const loadouts: Record<EscortRole, { templateId: string; types: WeaponType[] }> = {
  guard: { templateId: 'hull.dd.improved', types: ['gun'] },
  aa: { templateId: 'hull.dd.improved', types: ['aa'] },
  torpedo: { templateId: 'hull.dd.improved', types: ['torpedo'] },
  'escort-1': { templateId: 'hull.dd.elite', types: ['gun', 'aa'] },
  'escort-2': { templateId: 'hull.dd.elite', types: ['torpedo', 'missile'] },
  'escort-3': { templateId: 'hull.cruiser.player', types: ['secondary', 'aa'] },
  'escort-4': { templateId: 'hull.cl.heavy', types: ['gun', 'torpedo'] },
  'escort-5': { templateId: 'hull.ca.elite', types: ['aa', 'missile'] },
}

// Positions in the flagship's local frame, in world units.
const stations = [
  { id: 'ship.escort.1', forward: -50, side: -440 },
  { id: 'ship.escort.2', forward: -50, side: 440 },
  { id: 'ship.escort.3', forward: 620, side: -220 },
]

function stationFor(leader: ShipEntity, station: typeof stations[number]) {
  const c = Math.cos(leader.angle), s = Math.sin(leader.angle)
  return {
    x: leader.pos.x + station.forward * c - station.side * s,
    y: leader.pos.y + station.forward * s + station.side * c,
    z: 0,
  }
}

/** Try the formation station first, then nearby water in a fixed order. */
function findBerth(ship: ShipEntity, state: CombatState) {
  const margin = contactEnvelope(ship).diagonal / 2
  for (let radius = 0; radius <= 1800; radius += 120) {
    for (let i = 0; i < (radius ? 24 : 1); i++) {
      const a = ship.angle + i * Math.PI / 12
      const x = ship.pos.x + Math.cos(a) * radius, y = ship.pos.y + Math.sin(a) * radius
      if (Math.min(x, y, WORLD_SIZE - x, WORLD_SIZE - y) < margin) continue
      if (hullTouchesLand(ship, x, y, state.mapObstacles)) continue
      const candidate = { ...ship, pos: { x, y, z: 0 } }
      const blocked = [...state.entities.values()].some(other => other.kind === 'ship' &&
        (Math.hypot(other.pos.x - x, other.pos.y - y) < 320 || shipContact(candidate, other)))
      if (!blocked) return candidate
    }
  }
}

export function deployEscorts(state: CombatState, roles: readonly EscortRole[]): CombatState {
  const leader = state.entities.get('ship.player')
  if (leader?.kind !== 'ship' || leader.destroyed || !roles.length) return state
  const fleet = { ...state, entities: new Map(state.entities) }
  for (const [index, station] of stations.entries()) {
    const role = roles[index]
    if (!role || fleet.entities.has(station.id)) continue
    const { templateId, types } = loadouts[role]
    const ship = makeShipFromTemplate({
      id: station.id, templateId, team: 'player',
      angle: leader.angle, ...stationFor(leader, station),
    })
    // Basic escorts always retain their twin gun, including the AA and torpedo variants.
    ship.weapons = ship.weapons.filter(w => types.includes(w.type) ||
      (templateId === 'hull.dd.improved' && w.id === 'weapon.gun.127mm.twin'))
    const placed = findBerth(ship, fleet)
    if (placed) fleet.entities.set(ship.id, placed)
  }
  return fleet
}

export const TRANSPORT_ID = 'ship.transport'

export function deployTransport(state: CombatState, leader: ShipEntity): CombatState {
  const hull = makeShipFromTemplate({
    id: TRANSPORT_ID, templateId: 'hull.destroyer.basic', team: 'player',
    angle: leader.angle, ...stationFor(leader, { id: TRANSPORT_ID, forward: -620, side: 0 }),
  })
  const ship = findBerth(hull, state)
  if (!ship) return state
  const entities = new Map(state.entities)
  // The return convoy carries reinforced freighters against long-range cruiser salvos.
  const hp = state.stage > 30 ? 1450 : 780
  entities.set(TRANSPORT_ID, { ...ship, weapons: [], maxHp: hp, hp, maxSpeed: 1.2, targetSpeed: 1.2 })
  return { ...state, entities }
}

export function escortCommands(state: CombatState): Command[] {
  const leader = state.entities.get('ship.player')
  if (leader?.kind !== 'ship' || leader.destroyed || state.missionResult !== 'none') return []
  const commands: Command[] = []
  const convoy = state.entities.get(TRANSPORT_ID)
  const responseTicks = 60 * (1 - (leader.systems?.command ?? 0) / 200)
  for (const [index, station] of stations.entries()) {
    const ship = state.entities.get(station.id)
    if (ship?.kind !== 'ship' || ship.destroyed || ship.team !== 'player') continue
    const order = state.escortOrders?.[ship.id] ?? state.fleetOrder
    const anchor = order === 'guard' && convoy?.kind === 'ship' && !convoy.destroyed ? convoy : leader
    if (order === 'hold') {
      commands.push({ tick: state.tick, actorId: ship.id, type: 'stop' }, ...generateShipFireCommands(state, ship))
      continue
    }
    const point = order === 'column'
      ? { ...station, forward: -(index + 1) * 440, side: 0 }
      : order === 'screen'
      ? { ...station, forward: station.forward + 850 }
      : order === 'guard'
        ? { ...station, forward: station.forward > 0 ? -450 : 200, side: station.side * .8 }
        : station
    const target = stationFor(anchor, point)
    // Flagship command shortens the correction horizon without raising top speed.
    const vx = anchor.vel.x + (target.x - ship.pos.x) / responseTicks
    const vy = anchor.vel.y + (target.y - ship.pos.y) / responseTicks
    const speed = Math.min(ship.maxSpeed, Math.hypot(vx, vy) / movementScale(state))
    const delta = (speed < .25 ? anchor.angle : Math.atan2(vy, vx)) - ship.angle
    const avoidance = shipCollisionAvoidance(ship, state)
    const shore = obstacleSteer(ship, state.mapObstacles)
    const turn = (shore || avoidance?.steer || 0) * ship.turnRate || Math.atan2(Math.sin(delta), Math.cos(delta))
    const actorId = ship.id, tick = state.tick
    if (Math.abs(turn) > .01) commands.push({ tick, actorId, type: 'rotate', value: turn })
    const factor = shore ? .3 : avoidance?.speedFactor ?? Math.max(0, Math.cos(delta))
    commands.push({ tick, actorId, type: 'move', value: speed < .25 ? 0 : speed * factor })
    if (ship.weapons.some(w => w.ammo > 0 && w.cooldownTick <= 0)) {
      commands.push(...generateShipFireCommands(state, ship))
    }
  }
  return commands
}
