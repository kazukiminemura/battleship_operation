import { expect, it, vi } from 'vitest'
import { developEquipment, equipmentProjects, fleetProjects, toggleRefit } from '../../src/game/campaign/equipment'
import { initialProgress, outfitFleet } from '../../src/game/campaign/progress'
import { refits } from '../../src/game/campaign/refits'
import { loadProgress } from '../../src/game/campaign/storage'
import { createInitialState } from '../../src/game/data/masterdata'
import { escortProjects } from '../../src/game/simulation/escorts'

it('keeps all 25 fleet projects separate from the equipment catalog', () => {
  const ids = fleetProjects.map(p => p.id)
  expect(ids.sort()).toEqual([...refits, ...escortProjects].map(p => p.id).sort())
  expect(new Set(ids).size).toBe(25)
  expect(equipmentProjects.filter(p => ids.includes(p.id))).toEqual([])
})

it('checks prerequisites and funds and lets the player swap or remove a refit for free', () => {
  const start = { ...initialProgress(), credits: 1100 }
  expect(developEquipment(start, 'frame-2')).toBe(start)
  expect(toggleRefit(start, 'frame-1')).toBe(start)
  const root = toggleRefit(developEquipment(start, 'frame-1'), 'frame-1')
  expect(root.credits).toBe(700)
  const short = { ...root, credits: 699 }
  expect(developEquipment(short, 'frame-2')).toBe(short)
  expect(developEquipment(root, 'frame-1')).toBe(root)
  const next = developEquipment(root, 'frame-2')
  expect(next.refits).toEqual(['frame-1'])
  expect(developEquipment(next, 'aft-1')).toBe(next)
  const changed = toggleRefit(next, 'frame-2')
  expect(changed).toMatchObject({ credits: 0, refits: ['frame-2'] })
  expect(toggleRefit(changed, 'frame-2').refits).toEqual([])
})

it('restores one unlocked item per family and deploys only researched special escorts', () => {
  const roots = ['frame-1', 'forward-1', 'aft-1', 'support-1']
  const data = {
    equipment: [...roots, 'frame-2', 'aft-4', 'escort-1'],
    refits: [...roots, 'frame-2', 'aft-4', 'escort-1', null],
    escorts: ['escort-5', 'escort-1'],
  }
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(data) })
  try {
    const progress = loadProgress()
    // Reject the locked escort without pulling the second ship into the first berth.
    expect(progress).toMatchObject({ refits: roots, escorts: [null, 'escort-1'] })
    const state = createInitialState()
    const player = state.entities.get('ship.player')
    if (player?.kind !== 'ship') throw new Error('missing player')
    const deployed = outfitFleet(state, progress)
    expect(deployed.entities.get('ship.player')).toMatchObject({ maxHp: Math.round(player.maxHp * 1.06) })
    expect(deployed.entities.has('ship.escort.1')).toBe(false)
    expect(deployed.entities.get('ship.escort.2')).toMatchObject({ templateId: 'hull.dd.elite' })
  } finally {
    vi.unstubAllGlobals()
  }
})
