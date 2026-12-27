import { stepDamageControl } from './damage-control'
import { prepareOperation, stepOperation } from './operations'
import { stepSuperweapon } from './superweapon'
import { escortCommands } from './escorts'
import { stepBonusMission } from './bonus-mission'
import { prepareRush, scoreSalvo } from './rush'
import { stepGalleryDefense } from './gallery-defense'
import { recordShots } from './weapon-metrics'
import { fireSlot, trainGuns, turretSlot } from './turret-traverse'
import { activeFlagship, type CombatState, type Command, type ShipEntity, type CombatEvent } from './types'
import type { RngStreams } from './random'
import type { StaticData } from '../data/masterdata'
import { stepMovementAndCollisions, applyMoveCommand, applySpeedUpCommand, applySpeedDownCommand, applyRotateCommand, applyStopCommand } from './movement'
import { stepWeaponCooldowns, fireWeaponAtSlot, slotAim } from './weapons'
import { stepAircraft } from './aircraft'
import { stepCoastalBattery } from './coastal-battery'
import { stepProjectiles } from './projectiles'
import { generateAiCommands, generateAutoPilotCommands } from './ai'
import { beginExtraction, evaluateMission } from './mission'
import { stepDetection } from './detection'
import { generateAutoFireCommands } from './player-auto-commands'

// A fleet fire order opens combat even before the flagship reaches the rally point.
function advanceApproach(state: CombatState, autoEngaged: boolean): CombatState {
  const path = state.entryPath
  if (!path?.length) return state
  const ship = activeFlagship(state)
  if (!ship) return state
  const distance = (p: { x: number; y: number }) => Math.hypot(p.x - ship.pos.x, p.y - ship.pos.y)
  const reached = distance(path[path.length - 1]!) <= 400
  const contact = [...state.entities.values()].some(e =>
    e.kind === 'ship' && e.team === 'enemy' && !e.destroyed && distance(e.pos) <= 4000)
  if (autoEngaged || reached || contact) return { ...state, entryPath: [], engagementTick: state.tick }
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
    ? [...commands.filter(c => c.type.startsWith('fire.')),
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
  const escorts = escortCommands(s)
  const aiCmds = [...generateAiCommands(s, rng.ai), ...escorts]
  s = applyCommands(s, aiCmds.filter(direct), rng)
  // Reject invalid taps before queuing a traverse. A later turn must not release that shot.
  const manualOrders = effectiveCmds.filter(cmd => {
    if (!cmd.target) return false
    const ship = s.entities.get(cmd.actorId)
    if (ship?.kind !== 'ship') return false
    const slot = turretSlot(ship, cmd)
    return slot !== undefined && !slotAim(ship, slot, cmd.target).obstruction
  })
  // Pointer tracking survives autopilot and reload, but never queues a shot.
  const aim = commands.find(c => c.actorId === 'ship.player' && (c.type === 'aim.slot' || c.type === 'fire.slot'))
  const trained = trainGuns(s, manualOrders, [...automatic, ...aiCmds], aim)
  s = applyCommands(trained.state, trained.fire, rng)

  // 5. movement step
  s = stepMovementAndCollisions(s)

  if (!s.entryPath?.length) {
    s = stepCoastalBattery(s)
    s = stepAircraft(s)
  }
  if (s.entryPath?.length) {
    s = advanceApproach(s, automatic.length > 0 || escorts.some(cmd => cmd.type === 'fire.slot'))
  }

  // 5.5. detection update (uses current positions after movement)
  s = stepDetection(s)

  s = stepGalleryDefense(s, rng.combat)

  // 6. weapon cooldown step
  s = stepWeaponCooldowns(s)

  // 7. projectile step
  s = scoreSalvo(s, stepProjectiles(s, rng.combat))

  // 8. mission evaluation
  s = beginExtraction(stepOperation(s))
  const missionResult = evaluateMission(s)
  // Freeze secondary orders at the objective, but settle only on a safe exit.
  if (!state.extraction) s = stepBonusMission(s, s.extraction ? 'completed' : missionResult)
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
    } else if (cmd.target) {
      const slot = fireSlot(ship, cmd)
      if (slot === undefined) continue
      s = fireWeaponAtSlot(s, cmd.actorId, slot, cmd.target, rng.combat)
      if (ship.team !== 'player') continue
      const updatedShip = s.entities.get(cmd.actorId)
      if (updatedShip?.kind !== 'ship' || updatedShip === ship) continue
      const weapon = ship.weapons[slot]!
      const spent = weapon.ammo - (updatedShip.weapons[slot]?.ammo ?? 0)
      if (spent > 0) s = { ...s, metrics: recordShots(s.metrics, weapon.id, spent) }
    }
  }

  return s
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
