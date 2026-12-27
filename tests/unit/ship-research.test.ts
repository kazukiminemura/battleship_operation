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
  const short = { ...start, credits: 499 }
  expect(developShip(short, 'lightCruiser')).toBe(short)
  expect(developShip(start, 'cruiser')).toBe(start)
  const light = developShip(start, 'lightCruiser')
  expect(light.credits).toBe(3900)
  expect(hasShip(light, 'cruiser')).toBe(false)
  expect(developShip(light, 'battleship')).toBe(light)
  const shortHeavy = { ...light, credits: 699 }
  expect(developShip(shortHeavy, 'cruiser')).toBe(shortHeavy)
  const cruiser = developShip(light, 'cruiser')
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
    expect(saveProgress(developShip(p, 'lightCruiser'))).toBe(true)
    expect(loadProgress().lightCruiserOnly).toBe(true)
    expect(saveProgress(developShip(loadProgress(), 'cruiser'))).toBe(true)
    expect(loadProgress()).toEqual({ ...p, shipClass: 'cruiser', credits: 300 })
  } finally {
    vi.unstubAllGlobals()
  }
})
