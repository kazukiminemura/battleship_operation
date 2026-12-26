import type { ShipEntity } from '../simulation/types'
import type { ShipTemplate, WeaponTemplate } from './masterdata'

function mount(id: string, name: string, type: WeaponTemplate['type'], ammo: number, y: number, x = 0): WeaponTemplate {
  return { id: `weapon.${id}`, name, type, ammo, mount: { x, y } }
}

const patrol = mount('gun.76mm.patrol', '76mm単装砲', 'gun', 60, -.55)
const gun = mount('gun.127mm.twin', '12.7cm連装砲', 'gun', 80, -.55)
const medium = mount('gun.152mm.twin', '15.2cm連装砲', 'gun', 80, -.55)
const heavy = mount('gun.203mm.forward', '20.3cm連装砲', 'gun', 80, -.55)
const main = mount('gun.406mm.twin.forward', '40.6cm連装砲', 'gun', 90, -.55)
const torpedo = mount('torpedo.533mm.basic', '53.3cm魚雷', 'torpedo', 12, .36)
const cruiserTubes = { ...torpedo, mount: { x: 0, y: .48 } }
const bowTubes = mount('torpedo.610mm.dd', '61cm艦首魚雷', 'torpedo', 16, -.75)
const missile = mount('missile.cruise.cl', '巡航ミサイル', 'missile', 12, .42)
const aa = mount('aa.cruiser', '40mm対空砲', 'aa', 600, .65)
const broadsideAA = mount('aa.cruiser', '舷側40mm対空砲', 'aa', 600, -.31, 1.1)
const sam = mount('aa.sam.cl', '艦対空ミサイル', 'aa', 60, .48)
const deckGun = mount('gun.127mm.twin', '舷側12.7cm連装砲', 'gun', 50, -.6, 1.3)
const deckAA = mount('aa.heavy', '舷側重対空砲', 'aa', 900, .6, -1.3)

function hull(hp: number, armor: number, maxSpeed: number, turnRate: number, detectionRange: number,
  ...weapons: WeaponTemplate[]): Omit<ShipTemplate, 'id'> {
  return { hp, armor, maxSpeed, turnRate, detectionRange, weapons }
}

// Each new ship replaces a patrol slot. Flagships retain their own encounter rules.
const roster = {
  'torpedo-boat': ['水雷艇', 4, 'screen', hull(65, 2, 5.8, .084, 1450, torpedo, patrol)],
  frigate: ['フリゲート', 6, 'screen', hull(134, 10, 4.1, .055, 1950, gun, aa)],
  'light-cruiser': ['軽巡洋艦', 8, 'line', hull(185, 16, 3.7, .039, 2150, medium, cruiserTubes, aa)],
  'missile-boat': ['ミサイル艇', 11, 'screen', hull(88, 4, 5.0, .069, 2950, missile, patrol)],
  'heavy-cruiser': ['重巡洋艦', 14, 'line', hull(285, 31, 3.15, .028, 2300, heavy, cruiserTubes, aa)],
  'aa-cruiser': ['防空巡洋艦', 17, 'line', hull(245, 24, 3.3, .034, 2950, medium, sam, aa)],
  battlecruiser: ['巡洋戦艦', 21, 'line', hull(410, 38, 3.45, .025, 2450, main, aa)],
  submarine: ['潜水艦', 25, 'screen', hull(142, 9, 2.8, .036, 1800, bowTubes)],
  battleship: ['戦艦', 28, 'line', hull(560, 52, 2.5, .019, 2550, main, mount('gun.406mm.twin.aft', '40.6cm後部砲', 'gun', 80, .53), broadsideAA)],
  'light-carrier': ['軽空母', 31, 'air', hull(305, 19, 3.25, .028, 2650, deckGun, deckAA)],
  carrier: ['正規空母', 37, 'air', hull(445, 29, 2.9, .022, 3200, deckGun, deckAA)],
  'aviation-battleship': ['航空戦艦', 43, 'air', hull(575, 48, 2.45, .019, 2950, main, deckAA)],
  'super-battleship': ['超弩級戦艦', 48, 'line', hull(760, 66, 2.2, .016, 2800,
    mount('gun.460mm.forward', '46cm前部主砲', 'gun', 90, -.55), mount('gun.460mm.aft', '46cm後部主砲', 'gun', 90, .54), broadsideAA)],
  'submarine-carrier': ['潜水空母', 55, 'air', hull(320, 21, 2.65, .029, 2650, bowTubes)],
} as const

export const enemyClasses = Object.entries(roster).map(([role, [label, rotationStart, group, template]]) =>
  ({ role, label, debut: role === 'submarine' ? 4 : rotationStart, rotationStart, group, templateId: `hull.enemy.${role}`, template }))

const originalNames = new Map([
  ['hull.enemy.boat', '高速ボート'], ['hull.enemy.patrol', '哨戒艇'], ['hull.enemy.transport', '輸送船'],
  ['hull.enemy.destroyer.basic', '駆逐艦'], ['hull.cruiser.basic', '巡洋艦'], ['hull.enemy.boss.dreadnought', '弩級旗艦'],
])
const byId = new Map(enemyClasses.map(entry => [entry.templateId, entry]))

export function enemyGrade(stage: number, templateId: string): '原型' | 'II型' | 'III型' {
  const debut = byId.get(templateId)?.rotationStart
  if (templateId === 'hull.enemy.boss.dreadnought' || templateId === 'hull.enemy.transport') return '原型'
  if (!debut) return stage >= 31 ? 'III型' : stage >= 11 ? 'II型' : '原型'
  const elapsed = stage - debut
  // Late arrivals still progress before the last operation.
  const interval = Math.min(5, Math.floor((60 - debut) / 2))
  return elapsed >= interval * 2 ? 'III型' : elapsed >= interval ? 'II型' : '原型'
}

export function enemyLabel(stage: number, templateId: string): string {
  const name = byId.get(templateId)?.label ?? originalNames.get(templateId)
  if (!name) return '敵艦'
  if (templateId === 'hull.enemy.boss.dreadnought' || templateId === 'hull.enemy.transport') return name
  return `${name} ${enemyGrade(stage, templateId)}`
}

export function gradedRange(range: number, stage: number, templateId: string) {
  const grade = enemyGrade(stage, templateId)
  return Math.round(range * (grade === 'III型' ? 1.1 : grade === 'II型' ? 1.05 : 1))
}

export function gradePatrol(ship: ShipEntity, stage: number): ShipEntity {
  const grade = enemyGrade(stage, ship.templateId)
  if (grade === '原型') return ship
  const tier = grade === 'II型' ? 1 : 2
  return { ...ship, armor: ship.armor + 2 * tier, detectionRange: gradedRange(ship.detectionRange, stage, ship.templateId) }
}
