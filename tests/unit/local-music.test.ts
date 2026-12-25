import { expect, it } from 'vitest'
import { selectLocalMusic } from '../../src/game/audio/local-music'

const names = ['docks', 'druna-skass', 'night-raid', 'sturmwind', 'wirbelwind', 'brillodein', 'muspelheim']
const files = Object.fromEntries(names.map(name => [`/src/assets/audio/local/${name}.mp3`, name]))

it('uses all seven local tracks in their assigned scenes', () => {
  expect(selectLocalMusic(files)).toEqual({
    docks: 'docks',
    approach: ['druna-skass'],
    battle: ['night-raid', 'sturmwind', 'wirbelwind'],
    bosses: ['brillodein', 'sturmwind', 'wirbelwind', 'brillodein', 'muspelheim'],
  })
})

it.each(names)('falls back to the bundled music when %s is missing', name => {
  const partial = { ...files }
  delete partial[`/src/assets/audio/local/${name}.mp3`]
  expect(selectLocalMusic(partial)).toBeNull()
})
