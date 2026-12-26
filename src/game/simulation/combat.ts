import { stepDamageControl } from './damage-control'
import { prepareOperation, stepOperation } from './operations'
import { stepSuperweapon } from './superweapon'
import { escortCommands } from './escorts'
import { stepBonusMission } from './bonus-mission'
import { prepareRush, scoreSalvo } from './rush'
import { stepGalleryDefense } from './gallery-defense'
import { trainGuns, turretSlot } from './turret-traverse'
import type { CombatState, Command, ShipEntity, WeaponType, CombatEvent } from './types'
import type { RngStreams } from './random'
import type { StaticData } from '../data/masterdata'
import { stepMovementAndCollisions, applyMoveCommand, applySpeedUpCommand, applySpeedDownCommand, applyRotateCommand, applyStopCommand } from './movement'
import { stepWeaponCooldowns, fireWeaponAtSlot } from './weapons'
import { stepAircraft } from './aircraft'
import { stepCoastalBattery } from './coastal-battery'
import { stepProjectiles } from './projectiles'
import { generateAiCommands, generateAutoPilotCommands } from './ai'
import { evaluateMission } from './mission'
import { stepDetection } from './detection'
import { generateAutoFireCommands } from './player-auto-commands'

// Manual helms can bypass intermediate buoys. Only the flagship opens combat.
function advanceApproach(state: CombatState): CombatState {
  const path = state.entryPath
  if (!path?.length) return state
  const ship = state.entities.get('ship.player')
  if (ship?.kind !== 'ship' || ship.destroyed) return state
  const distance = (p: { x: number; y: number }) => Math.hypot(p.x - ship.pos.x, p.y - ship.pos.y)
  const reached = distance(path[path.length - 1]!) <= 400
  const contact = [...state.entities.values()].some(e =>
    e.kind === 'ship' && e.team === 'enemy' && !e.destroyed && distance(e.pos) <= 4000)
  if (reached || contact) return { ...state, entryPath: [], engagementTick: state.tick }
  let passed = 0
  while (passed < path.length && distance(path[passed]!) <= 400) passed++
  return passed ? { ...state, entryPath: path.slice(passed) } : state
}

export function combatStep(
  state: CombatState,
  commands: Command[],
  rng: RngStreams,
  _staticData: StaticData
): CombatState {
  if (state.missionResult !== 'none') return state

  // 1. increment tick
  let s: CombatState = { ...state, tick: state.tick + 1, eventLog: [] }

  s = prepareOperation(s, commands)
  s = stepDamageControl(s, commands)
  if (!s.entryPath?.length) s = stepSuperweapon(s)

  // 1.5. update current visibility before command generation
  s = stepDetection(s)
  s = prepareRush(s, commands)

  // Manual helm commands take control regardless of their input source.
  let playerShip = s.entities.get('ship.player') as ShipEntity | undefined
  const manualHelm = commands.some(c => c.actorId === 'ship.player' &&
    (c.type === 'rotate' || c.type === 'speed.up' || c.type === 'speed.down' || c.type === 'stop' || c.type === 'move'))
  if (playerShip?.autoPilot && manualHelm) {
    playerShip = { ...playerShip, autoPilot: false }
    const entities = new Map(s.entities)
    entities.set(playerShip.id, playerShip)
    s = { ...s, entities }
  }
  // Fire alone does not interrupt automatic navigation.
  const effectiveCmds = playerShip?.autoPilot
    ? [...commands.filter(c => c.type === 'fire.slot' || c.type.startsWith('fire.')),
       ...generateAutoPilotCommands(s)]
    : commands
  const direct = (cmd: Command) => {
    const ship = s.entities.get(cmd.actorId)
    return ship?.kind !== 'ship' || turretSlot(ship, cmd) === undefined
  }
  s = applyCommands(s, effectiveCmds.filter(direct), rng)

  // 3. auto-fire commands for weapons in auto mode
  let survey: typeof s.metrics.fireSurvey
  const automatic = generateAutoFireCommands(s, undefined, effectiveCmds, (slot, reason) => {
    survey ??= { ...s.metrics.fireSurvey }
    const previous = survey[slot] ?? { arc: 0, range: 0 }
    survey[slot] = { ...previous, [reason]: previous[reason] + 1 }
  })
  if (survey) s = { ...s, metrics: { ...s.metrics, fireSurvey: survey } }
  s = applyCommands(s, automatic.filter(direct), rng)

  // 4. generate and apply AI commands
  const aiCmds = [...generateAiCommands(s, rng.ai), ...escortCommands(s)]
  s = applyCommands(s, aiCmds.filter(direct), rng)
  const trained = trainGuns(s, effectiveCmds, [...automatic, ...aiCmds])
  s = applyCommands(trained.state, trained.fire, rng)

  // 5. movement step
  s = stepMovementAndCollisions(s)

  if (!s.entryPath?.length) {
    s = stepCoastalBattery(s)
    s = stepAircraft(s)
  }
  s = advanceApproach(s)

  // 5.5. detection update (uses current positions after movement)
  s = stepDetection(s)

  s = stepGalleryDefense(s, rng.combat)

  // 6. weapon cooldown step
  s = stepWeaponCooldowns(s)

  // 7. projectile step
  s = scoreSalvo(s, stepProjectiles(s, rng.combat))

  // 8. mission evaluation
  s = stepOperation(s)
  const missionResult = evaluateMission(s)
  s = stepBonusMission(s, missionResult)
  if (missionResult !== 'none') {
    const missionEvent: CombatEvent = {
      tick: s.tick,
      type: missionResult === 'completed' ? 'mission.completed' : 'mission.failed',
    }
    s = {
      ...s,
      missionResult,
      eventLog: [...s.eventLog, missionEvent],
    }
  }

  // 9. update metrics
  s = updateMetrics(s)

  return s
}

function applyCommands(state: CombatState, commands: Command[], rng: RngStreams): CombatState {
  let s = state

  for (const cmd of commands) {
    const ship = s.entities.get(cmd.actorId)
    if (!ship || ship.kind !== 'ship' || ship.destroyed) continue
    if (s.entryPath?.length && ship.team === 'enemy') continue

    let updated: ShipEntity | undefined
    if (cmd.type === 'speed.up') updated = applySpeedUpCommand(ship)
    else if (cmd.type === 'speed.down') updated = applySpeedDownCommand(ship)
    else if (cmd.type === 'move') updated = applyMoveCommand(ship, cmd)
    else if (cmd.type === 'rotate') updated = applyRotateCommand(ship, cmd)
    else if (cmd.type === 'stop') updated = applyStopCommand(ship)

    if (updated) {
      // Copy on the first write only. A successful shot also returns its own map.
      if (s.entities === state.entities) s = { ...s, entities: new Map(s.entities) }
      s.entities.set(ship.id, updated)
    } else if (cmd.type === 'fire.slot') {
      s = fireSlotAndTrack(s, cmd.actorId, cmd.value, cmd.target, ship.team, rng)
    } else if (cmd.type === 'fire.primary') {
      s = fireAndTrack(s, cmd.actorId, 'gun', cmd.target, ship.team, rng)
    } else if (cmd.type === 'fire.secondary') {
      s = fireAndTrack(s, cmd.actorId, 'secondary', cmd.target, ship.team, rng)
    } else if (cmd.type === 'fire.torpedo') {
      s = fireAndTrack(s, cmd.actorId, 'torpedo', cmd.target, ship.team, rng)
    } else if (cmd.type === 'fire.aa') {
      s = fireAndTrack(s, cmd.actorId, 'aa', cmd.target, ship.team, rng)
    } else if (cmd.type === 'fire.missile') {
      s = fireAndTrack(s, cmd.actorId, 'missile', cmd.target, ship.team, rng)
    }
  }

  return s
}

function fireSlotAndTrack(
  s: CombatState,
  actorId: string,
  weaponSlot: number | undefined,
  target: { x: number; y: number; z: number } | undefined,
  team: 'player' | 'enemy',
  rng: RngStreams
): CombatState {
  if (!target || weaponSlot === undefined) return s
  const slot = Math.trunc(weaponSlot)
  const weapon = getWeaponAtSlot(s, actorId, slot)
  if (!weapon) return s

  const before = countAmmoAtSlot(s, actorId, slot)
  s = fireWeaponAtSlot(s, actorId, slot, target, rng.combat)
  const after = countAmmoAtSlot(s, actorId, slot)
  if (team === 'player' && after < before) {
    const spent = before - after
    s = {
      ...s,
      metrics: {
        ...s.metrics,
        playerAmmoSpent: s.metrics.playerAmmoSpent + spent,
        shotCountByWeapon: {
          ...s.metrics.shotCountByWeapon,
          [weapon.id]: (s.metrics.shotCountByWeapon[weapon.id] ?? 0) + spent,
        },
      },
    }
  }
  return s
}

function fireAndTrack(
  s: CombatState,
  actorId: string,
  weaponType: WeaponType,
  target: { x: number; y: number; z: number } | undefined,
  team: 'player' | 'enemy',
  rng: RngStreams
): CombatState {
  const actor = s.entities.get(actorId)
  if (actor?.kind !== 'ship') return s
  const slot = actor.weapons.findIndex(w => w.type === weaponType)
  return slot < 0 ? s : fireSlotAndTrack(s, actorId, slot, target, team, rng)
}

function getWeaponAtSlot(state: CombatState, actorId: string, weaponSlot: number): ShipEntity['weapons'][number] | undefined {
  const entity = state.entities.get(actorId)
  if (!entity || entity.kind !== 'ship') return undefined
  const ship = entity as ShipEntity
  return ship.weapons[weaponSlot]
}

function countAmmoAtSlot(state: CombatState, actorId: string, weaponSlot: number): number {
  return getWeaponAtSlot(state, actorId, weaponSlot)?.ammo ?? 0
}

function updateMetrics(state: CombatState): CombatState {
  return {
    ...state,
    metrics: {
      ...state.metrics,
      result: state.missionResult,
      durationTicks: state.tick,
    },
  }
}
