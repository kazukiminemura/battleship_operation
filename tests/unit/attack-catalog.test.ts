import { expect, it } from 'vitest'
import { attackCatalog } from '../../src/game/data/attack-catalog'
import { STATIC_DATA } from '../../src/game/data/masterdata'
import { WEAPON_SHOP } from '../../src/game/data/weapon-shop'
import { galleryGuns } from '../../src/game/data/yamato-aa'

it('lists each weapon once across research, ship mounts, batteries and aircraft', () => {
  const byId = new Map(attackCatalog.map(entry => [entry.id, entry]))
  expect(byId.size).toBe(attackCatalog.length)
  for (const { id, type, name } of WEAPON_SHOP) expect(byId.get(id)).toMatchObject({ type, name })
  for (const ship of Object.values(STATIC_DATA.ships)) {
    for (const { id, type } of ship.weapons) expect(byId.get(id)?.type, id).toBe(type)
  }
  for (const id of [galleryGuns.twin.id, galleryGuns.triple.id, 'weapon.gun.203mm.patrol',
    'weapon.gun.coastal', 'weapon.aircraft.bomb']) expect(byId.has(id), id).toBe(true)
  expect(attackCatalog.every(entry => entry.name && entry.group)).toBe(true)
})

it('distinguishes weapons that share combat slots but use different effects', () => {
  const group = (id: string) => attackCatalog.find(entry => entry.id === id)?.group
  expect(group('weapon.torpedo.mine.timer')).toBe('機雷')
  expect(group('weapon.torpedo.asw.depth')).toBe('爆雷')
  expect(group('weapon.gun.laser')).toBe('レーザー')
  expect(group('weapon.gun.railgun')).toBe('レールガン')
  expect(group('weapon.aa.sam.cl')).toBe('防空ミサイル')
})
