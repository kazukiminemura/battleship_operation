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

// First stage for each grade. Space upgrades around actual patrol rotations
// so even infrequent classes encounter the player at every grade.
const grades = ['原型', 'II型', 'III型', 'IV型', 'V型', 'VI型', 'VII型'] as const
type GradeStages = readonly [number, number, number, number, number, number, number]
const basicStages: GradeStages = [1, 11, 31, 38, 45, 52, 59]
const roster = {
  'torpedo-boat': ['水雷艇', [4, 9, 14, 32, 40, 48, 56], 'screen', hull(65, 2, 5.8, .084, 1450, torpedo, patrol)],
  frigate: ['フリゲート', [6, 11, 16, 25, 35, 45, 53], 'screen', hull(134, 10, 4.1, .055, 1950, gun, aa)],
  'light-cruiser': ['軽巡洋艦', [8, 13, 18, 28, 38, 46, 55], 'line', hull(185, 16, 3.7, .039, 2150, medium, cruiserTubes, aa)],
  'missile-boat': ['ミサイル艇', [11, 16, 21, 31, 38, 48, 58], 'screen', hull(88, 4, 5.0, .069, 2950, missile, patrol)],
  'heavy-cruiser': ['重巡洋艦', [14, 19, 24, 29, 37, 41, 56], 'line', hull(285, 31, 3.15, .028, 2300, heavy, cruiserTubes, aa)],
  'aa-cruiser': ['防空巡洋艦', [17, 22, 27, 34, 38, 46, 52], 'line', hull(245, 24, 3.3, .034, 2950, medium, sam, aa)],
  battlecruiser: ['巡洋戦艦', [21, 26, 31, 37, 43, 49, 58], 'line', hull(410, 38, 3.45, .025, 2450, main, aa)],
  submarine: ['潜水艦', [25, 30, 35, 41, 47, 53, 59], 'screen', hull(142, 9, 2.8, .036, 1800, bowTubes)],
  battleship: ['戦艦', [28, 33, 38, 43, 48, 53, 59], 'line', hull(560, 52, 2.5, .019, 2550, main, mount('gun.406mm.twin.aft', '40.6cm後部砲', 'gun', 80, .53), broadsideAA)],
  'light-carrier': ['軽空母', [31, 33, 35, 36, 38, 40, 53], 'air', hull(305, 19, 3.25, .028, 2650, deckGun, deckAA)],
  carrier: ['正規空母', [37, 39, 41, 42, 46, 49, 52], 'air', hull(445, 29, 2.9, .022, 3200, deckGun, deckAA)],
  'aviation-battleship': ['航空戦艦', [43, 44, 45, 47, 48, 50, 51], 'air', hull(575, 48, 2.45, .019, 2950, main, deckAA)],
  'super-battleship': ['超弩級戦艦', [48, 50, 52, 54, 56, 58, 60], 'line', hull(760, 66, 2.2, .016, 2800,
    mount('gun.460mm.forward', '46cm前部主砲', 'gun', 90, -.55), mount('gun.460mm.aft', '46cm後部主砲', 'gun', 90, .54), broadsideAA)],
  'submarine-carrier': ['潜水空母', [54, 55, 56, 57, 58, 59, 60], 'air', hull(320, 21, 2.65, .029, 2650, bowTubes)],
  'torpedo-destroyer': ['重雷装駆逐艦', [18, 23, 28, 35, 42, 49, 56], 'specialist', hull(156, 12, 4.9, .061, 2100,
    bowTubes, mount('torpedo.610mm.dd', '61cm後部魚雷', 'torpedo', 16, .55))],
  'gun-cruiser': ['重砲巡洋艦', [24, 29, 34, 40, 46, 52, 58], 'specialist', hull(320, 26, 3, .026, 3400,
    main, mount('gun.406mm.twin.aft', '40.6cm後部砲', 'gun', 90, .55))],
  'armored-guard': ['重装甲護衛艦', [32, 35, 41, 45, 49, 53, 57], 'specialist', hull(680, 78, 2.1, .018, 2200, medium, aa)],
  'laser-cruiser': ['レーザー巡洋艦', [38, 42, 46, 50, 53, 55, 58], 'specialist', hull(235, 18, 3.8, .042, 2600,
    mount('secondary.research.laser', '連射レーザー', 'secondary', 180, -.55))],
} as const

export const enemyClasses = Object.entries(roster).map(([role, [label, stages, group, template]]) =>
  ({ role, label, debut: role === 'submarine' ? 4 : stages[0], rotationStart: stages[0], stages, group, templateId: `hull.enemy.${role}`, template }))

export const flagshipTemplateId = 'hull.enemy.boss.dreadnought'
const basicEnemies = [
  { id: 'hull.enemy.boat', name: '高速ボート' },
  { id: 'hull.enemy.patrol', name: '哨戒艇' },
  { id: 'hull.enemy.transport', name: '輸送船' },
  { id: 'hull.enemy.destroyer.basic', name: '駆逐艦' },
  { id: 'hull.cruiser.basic', name: '巡洋艦' },
]
const flagship = { id: flagshipTemplateId, name: '弩級旗艦', boss: true }
const originalNames = new Map([...basicEnemies, flagship].map(entry => [entry.id, entry.name]))

// IDs belong to the save format. Named flagships share a hull but unlock separately.
interface EnemyCatalogEntry {
  id: string
  name: string
  debut?: number
  boss?: boolean
  superweapon?: ShipEntity['superweapon']
}

export const enemyCatalog: EnemyCatalogEntry[] = [
  ...basicEnemies,
  ...enemyClasses.map(({ templateId, label, debut }) => ({ id: templateId, name: label, debut })),
  flagship,
  ...(['疾風', '天蓋', '大和城'] as const).map(id => ({ id, name: id, boss: true, superweapon: id })),
]

const byId = new Map(enemyClasses.map(entry => [entry.templateId, entry]))

export const specialistClasses = enemyClasses.filter(entry => entry.group === 'specialist')

function enemyTier(stage: number, templateId: string) {
  const stages: GradeStages | undefined = byId.get(templateId)?.stages ??
    (templateId === 'hull.enemy.destroyer.basic' || templateId === 'hull.cruiser.basic' ? basicStages : undefined)
  if (!stages) return 0
  let tier = 0
  while (tier + 1 < stages.length && stage >= stages[tier + 1]!) tier++
  return tier
}

export function enemyGrade(stage: number, templateId: string) {
  return grades[enemyTier(stage, templateId)]!
}

export function enemyLabel(stage: number, templateId: string): string {
  const name = byId.get(templateId)?.label ?? originalNames.get(templateId)
  if (!name) return '敵艦'
  if (templateId === flagshipTemplateId || templateId === 'hull.enemy.transport') return name
  return `${name} ${enemyGrade(stage, templateId)}`
}

export function gradedRange(range: number, stage: number, templateId: string) {
  return Math.round(range * (1 + enemyTier(stage, templateId) * .05))
}

// Apply equipment upgrades before campaign difficulty and stage modifiers.
export function gradedFirepower(stage: number, templateId: string) {
  return 1 + enemyTier(stage, templateId) * .03
}

export function gradePatrol(ship: ShipEntity, stage: number): ShipEntity {
  const tier = enemyTier(stage, ship.templateId)
  if (!tier) return ship
  const power = gradedFirepower(stage, ship.templateId)
  const weapons = ship.weapons.map(weapon => ({
    ...weapon,
    damageRate: (weapon.damageRate ?? 1) * power,
    reloadRate: (weapon.reloadRate ?? 1) * (1 + tier * .02),
  }))
  return { ...ship, weapons, armor: ship.armor + 2 * tier, detectionRange: gradedRange(ship.detectionRange, stage, ship.templateId) }
}
