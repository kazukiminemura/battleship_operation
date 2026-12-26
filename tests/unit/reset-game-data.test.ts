import { describe, expect, it } from 'vitest'
import { resetGameData } from '../../src/game/storage/reset-game-data'

describe('game data reset', () => {
  it('removes all four designs, legacy saves, audio settings and campaign progress only', () => {
    const keys = new Set([
      'battleship-freeform-designer-v1',
      'battleship-freeform-designer-v1:slot-2',
      'battleship-freeform-designer-v1:slot-3',
      'battleship-freeform-designer-v1:slot-4',
      'battleship-freeform-designer-legacy-v1',
      'battleship-hlg-designer-v1',
      'battleship-designer-v1',
      'battleship.audio-settings.v1',
      'battleship-campaign-v1',
      'battleship-port-guide-v1',
      'battleship-battle-guide-v1',
      'battleship-unrelated',
    ])
    resetGameData({ removeItem: key => keys.delete(key) })
    expect([...keys]).toEqual(['battleship-unrelated'])
  })

  it('propagates storage failure to the caller', () => {
    const error = new Error('Storage is blocked')
    expect(() => resetGameData({ removeItem: () => { throw error } })).toThrow(error)
  })
})
