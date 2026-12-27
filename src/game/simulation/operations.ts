import { assignment, operationRadius, requiresOperation, type Assignment } from '../data/campaign-operations'
import { campaignStages } from '../data/campaign-stages'
import { cycleEscort, cycleFleetOrder, deployTransport, TRANSPORT_ID } from './escorts'
import { TICKS_PER_SECOND as TPS } from './ticker'
import type { CombatState, Command, Vec3 } from './types'

export { assignment, operationRadius, requiresOperation }

export type Operation = {
  kind: Assignment['kind']
  ticks: number
  target?: Vec3
  outcome?: 'failed' | 'completed'
}

export function operationBrief(stage: number): string {
  const plan = assignment(stage)
  if (!plan) return ''
  return requiresOperation(stage) ? plan.brief + '（必須）' : plan.brief + '（' + fallback(stage) + 'も可）'
}

function fallback(stage: number): string {
  const goal = campaignStages[stage - 1]?.facilityGoal
  return goal ? '敵全滅か施設' + goal + '%' : '敵全滅'
}

function facility(state: CombatState, site: 'command' | 'airfield') {
  const entity = state.entities.get('building.stage' + state.stage + '.' + site)
  return entity?.kind === 'building' ? entity : undefined
}

// Observe or extract at a published patrol station. The second expedition
// reverses the patrol order, retaining the station on the approach course.
function forwardStation(stage: number): Vec3 {
  const chart = campaignStages[stage - 1]!
  const [x, y] = chart.patrols[stage > 30 ? chart.patrols.length - 1 : 0]!
  return { x, y, z: 0 }
}

export function prepareOperation(state: CombatState, commands: readonly Command[]): CombatState {
  for (const command of commands) {
    if (command.actorId !== 'ship.player') continue
    if (command.type === 'fleet.select') state = cycleEscort(state)
    if (command.type === 'fleet.next') state = cycleFleetOrder(state)
  }
  const plan = assignment(state.stage)
  const player = state.entities.get('ship.player')
  if (state.extraction || !plan || player?.kind !== 'ship' || player.destroyed) return state
  if (plan.kind === 'escort' && state.engagementTick !== undefined && state.tick === state.engagementTick + 1) {
    return deployTransport(state, player)
  }
  if (state.operation || state.tick !== 1) return state
  const station = state.entryPath?.[state.entryPath.length - 1]
  const operation: Operation = { kind: plan.kind, ticks: 0 }
  switch (operation.kind) {
    case 'escort':
      if (station) operation.target = { ...station, z: 0 }
      else state = deployTransport(state, player)
      break
    case 'recon':
      operation.target = forwardStation(state.stage)
      break
    case 'defend':
      operation.target = { ...(station ?? player.pos), z: 0 }
      break
    case 'raid':
      operation.target = facility(state, 'airfield')?.pos
      break
    case 'siege':
      operation.target = facility(state, 'command')?.pos
      break
  }
  return { ...state, operation }
}

function distance(a: Vec3, b: Vec3) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

// Alternative victory paths preserve the standard fleet and port objectives.
export function stepOperation(state: CombatState): CombatState {
  if (state.extraction) return state
  const player = state.entities.get('ship.player')
  if (state.entryPath?.length || state.tick === state.engagementTick || !state.operation || player?.kind !== 'ship' || player.destroyed) return state
  const op = { ...state.operation }
  switch (op.kind) {
    case 'escort': {
      const cargo = state.entities.get(TRANSPORT_ID)
      if (cargo?.kind !== 'ship' || cargo.destroyed) op.outcome = 'failed'
      else if (++op.ticks >= 30 * TPS) op.outcome = 'completed'
      break
    }
    case 'recon':
      op.ticks = op.target && distance(player.pos, op.target) <= operationRadius.recon ? op.ticks + 1 : 0
      if (op.ticks >= 3 * TPS) op.outcome = 'completed'
      break
    case 'withdraw': {
      if (!op.target) {
        let sunk = 0
        for (const e of state.entities.values()) {
          if (e.kind === 'ship' && e.team === 'enemy' && e.destroyed) sunk++
        }
        if (sunk >= 2) {
          const withdrawal = campaignStages[state.stage - 1]!.withdrawal
          op.target = withdrawal ? { ...withdrawal, z: 0 } : forwardStation(state.stage)
        }
      }
      if (op.target && distance(player.pos, op.target) <= operationRadius.withdraw) op.outcome = 'completed'
      break
    }
    case 'defend': {
      const center = op.target
      if (!center || distance(player.pos, center) > operationRadius.defend) break
      const contested = [...state.entities.values()].some(e =>
        e.kind === 'ship' && e.team === 'enemy' && !e.destroyed && distance(e.pos, center) <= operationRadius.defend)
      if (!contested && ++op.ticks >= 25 * TPS) op.outcome = 'completed'
      break
    }
    case 'raid':
      if (state.tick - (state.engagementTick ?? 0) > 90 * TPS) op.target = undefined
      else if (facility(state, 'airfield')?.destroyed) op.outcome = 'completed'
      break
    case 'siege':
      if (facility(state, 'command')?.destroyed) {
        op.target = facility(state, 'airfield')?.pos
        if (facility(state, 'airfield')?.destroyed) op.outcome = 'completed'
      }
      break
  }
  return { ...state, operation: op }
}

export function operationTarget(state: CombatState): Vec3 | undefined {
  if (state.extraction) return state.extraction.target
  const cargo = state.entities.get(TRANSPORT_ID)
  return cargo?.kind === 'ship' ? cargo.pos : state.operation?.target
}

function taskStatus(state: CombatState, op: Operation): string {
  switch (op.kind) {
    case 'escort': {
      const cargo = state.entities.get(TRANSPORT_ID)
      const hp = cargo?.kind === 'ship' ? Math.ceil(cargo.hp / cargo.maxHp * 100) : 0
      return '輸送船' + hp + '% 残' + Math.ceil(30 - op.ticks / TPS) + '秒'
    }
    case 'recon': return `偵察${operationRadius.recon}m内 ` + Math.floor(op.ticks / TPS) + '/3秒'
    case 'withdraw': return op.target ? `撤退${operationRadius.withdraw}m内` : '2隻撃沈で撤退可'
    case 'defend': return `防衛${operationRadius.defend}m内 ` + Math.floor(op.ticks / TPS) + '/25秒'
    case 'raid': return '飛行場 残' + Math.ceil(90 - (state.tick - (state.engagementTick ?? 0)) / TPS) + '秒'
    case 'siege': return facility(state, 'command')?.destroyed ? '飛行場' : '司令部'
  }
}

export function operationStatus(state: CombatState): string {
  const op = state.operation
  if (!op) return ''
  if (state.entryPath?.length || state.engagementTick === state.tick) return operationBrief(state.stage)
  if (op.kind === 'raid' && !op.target) return '夜襲終了・' + fallback(state.stage)
  return taskStatus(state, op) + (requiresOperation(state.stage) ? '（必須）' : ' / ' + fallback(state.stage))
}
