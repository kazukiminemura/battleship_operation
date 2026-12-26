import { expect, it, vi } from 'vitest'
import { developShip, hasShip } from '../../src/game/campaign/ship-research'
import { initialProgress } from '../../src/game/campaign/progress'
import { loadProgress, saveProgress } from '../../src/game/campaign/storage'

it('requires each ship project once, independent of stage and laps', () => {
  const start = { ...initialProgress(), unlocked: 30, laps: 2, credits: 4400 }
  expect(hasShip(start, 'destroyer')).toBe(true)
  expect(hasShip(start, 'cruiser')).toBe(false)
  expect(hasShip(start, 'battleship')).toBe(false)
  expect(developShip(start, 'battleship')).toBe(start)
  const short = { ...start, credits: 1199 }
  expect(developShip(short, 'cruiser')).toBe(short)
  const cruiser = developShip(start, 'cruiser')
  expect(cruiser.credits).toBe(3200)
  const shortBattleship = { ...cruiser, credits: 3199 }
  expect(developShip(shortBattleship, 'battleship')).toBe(shortBattleship)
  expect(developShip(cruiser, 'cruiser')).toBe(cruiser)
  const battleship = developShip(cruiser, 'battleship')
  expect(battleship.credits).toBe(0)
  expect(developShip(battleship, 'cruiser')).toBe(battleship)
  for (const type of ['destroyer', 'cruiser', 'battleship'] as const) expect(hasShip(battleship, type)).toBe(true)
})

it('restores the highest researched ship and treats unknown classes as destroyer', () => {
  let raw = JSON.stringify({ shipClass: 'unknown', credits: 1500, unlocked: 9 })
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem: (_: string, data: string) => { raw = data } })
  try {
    const p = loadProgress()
    expect(p.shipClass).toBe('destroyer')
    expect(saveProgress(developShip(p, 'cruiser'))).toBe(true)
    expect(loadProgress()).toEqual({ ...p, shipClass: 'cruiser', credits: 300 })
  } finally {
    vi.unstubAllGlobals()
  }
})
