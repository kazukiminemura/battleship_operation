import { firstGun } from './gun-research'

function branch(key: string, name: string, parent: string, parts: string) {
  return { key, name, parent, ids: parts.split(' ').map(id => 'part.weapon.weapon.' + id) }
}

const defenseGroups = [
  { name: '副砲・速射砲', columns: [
    branch('A', '副砲・両用砲', '', 'secondary.100mm.cl secondary.127mm.twin secondary.127mm.dual secondary.152mm.twin secondary.127mm.bb'),
    branch('B', '速射砲', 'A01', 'secondary.rapid.76mm secondary.rapid.88mm secondary.rapid.102mm secondary.rapid.114mm secondary.127mm.rapid secondary.rapid.152mm'),
    branch('C', 'ガトリング砲', 'B03', 'secondary.gatling.102mm secondary.gatling.127mm secondary.gatling.152mm secondary.gatling.203mm secondary.gatling.356mm'),
    branch('D', '先進砲 AGS', 'B04', 'secondary.155mm.ags secondary.ags.178mm secondary.ags.203mm secondary.ags.228mm secondary.ags.254mm secondary.ags.280mm'),
  ] },
  { name: '機関砲・防空', columns: [
    branch('E', '機関砲・対空砲', '', 'aa.autocannon.20mm aa.autocannon.30mm aa.autocannon.37mm aa.autocannon.40mm aa.cruiser aa.heavy'),
    branch('F', '全方位機関砲', 'E01', 'aa.allround.15mm aa.allround.20mm aa.allround.25mm aa.allround.30mm aa.allround.40mm aa.allround.57mm'),
    branch('G', '近接防御', 'E02', 'secondary.pulse.30mm aa.vulcan.40mm aa.57mm.vulcan secondary.vulcan.88mm aa.ciws.bb aa.photon.ciws'),
    branch('H', '防空ミサイル', 'E04', 'missile.sam.dd aa.sam.cl aa.sam.launcher aa.sam.dual aa.sam.vls aa.sam.vls.ii aa.sam.hybrid'),
  ] },
  { name: '特殊投射・囮', columns: [
    branch('I', '弓砲', '', 'secondary.arrow secondary.arrow.heavy'),
    branch('J', '放射・噴射砲', 'I01', 'secondary.flame secondary.water secondary.foam'),
    branch('K', '電波投射砲', 'I01', 'secondary.signal secondary.signal.ii'),
    branch('L', '囮発射機', 'K01', 'aa.chaff aa.chaff.ii aa.decoy'),
  ] },
]

export const torpedoRoot = 'artillery-1.2@bore'
export const starterMine = 'part.weapon.weapon.torpedo.mine.contact'
export const starterDepth = 'part.weapon.weapon.torpedo.depth'
export const rocketDepth = 'part.weapon.weapon.torpedo.asw.depth'
const sizes = [324, 450, 483, 533, 560, 610, 680, 740, 800, 1000]
const torpedoes = (kind: string) => sizes.map(size => 'torpedo.' + size + 'mm.' + kind).join(' ')
const torpedoGroups = [
  { name: '通常・酸素・誘導', columns: [
    branch('T', '通常魚雷', '', 'torpedo.560mm.standard torpedo.610mm.dd torpedo.610mm.cl torpedo.680mm.standard torpedo.740mm.standard torpedo.800mm.standard torpedo.1000mm.standard torpedo.610mm.bb'),
    branch('O', '酸素魚雷', 'T01', torpedoes('oxygen')),
    branch('U', '誘導魚雷', 'T01', torpedoes('guided')),
  ] },
  { name: '特殊・機雷', columns: [
    branch('S', '特殊魚雷', 'O06', 'torpedo.supersonic torpedo.special torpedo.photon torpedo.quantum'),
    branch('M', '機雷', '', 'torpedo.mine.contact torpedo.mine.field torpedo.mine.timer torpedo.mine.guided'),
  ] },
]

export const missileRoot = 'artillery-2.1@bore'
const missileGroups = [
  { name: '噴進砲・投射弾', columns: [
    branch('RL', '連装噴進砲', '', 'missile.rocket.12cm missile.rocket.20cm missile.rocket.28cm'),
    branch('RH', '重噴進砲', 'RL02', 'missile.rocket.30cm missile.rocket.38cm missile.rocket.45cm missile.rocket.50cm missile.rocket.60cm missile.rocket.70cm missile.rocket.80cm'),
    branch('RC', '多弾頭・集束弾', 'RL01', 'missile.rocket.cluster missile.cluster'),
    branch('RB', '風船爆弾', 'RL01', 'missile.balloon missile.balloon.ii'),
  ] },
  { name: '対艦・巡航', columns: [
    branch('SS', '対艦ミサイル', 'RL01', 'missile.antiship.dd missile.cruiser.standard missile.antiship.bb'),
    branch('SL', '連装・多目的発射機', 'SS01', 'missile.ssm.twin missile.ssm.quad missile.ssm.cluster missile.ssm.multi'),
    branch('SC', '長距離ミサイル', 'SS02', 'missile.cruise.cl missile.large missile.dimension missile.battleship.longrange'),
  ] },
  { name: '垂直発射（VLS）', columns: [
    branch('VS', '対艦 VLS', 'SS02', 'missile.vls.ship missile.vls.ship.ii'),
    branch('VM', '多目的 VLS', 'SL04', 'missile.vls.multi missile.vls.multiwarhead missile.vls.special missile.vls.flare'),
  ] },
]

const aswGroups = [
  { name: '爆雷・対潜魚雷', columns: [
    branch('P', '爆雷', '', 'torpedo.depth torpedo.depth.ii'),
    branch('PR', '噴進爆雷', '', 'torpedo.asw.depth'),
    branch('Q', '対潜魚雷', 'P01', 'torpedo.asw.guided torpedo.asw.advanced'),
  ] },
  { name: '対潜ロケット・ミサイル', columns: [
    branch('AR', '対潜ロケット', 'PR01', 'missile.asw.rocket missile.asw.rocket.ii'),
    branch('AH', '高速対潜ロケット', 'AR01', 'missile.asw.new missile.asw.new.ii'),
    branch('AS', '拡散・誘導', 'AR01', 'missile.asw.spread missile.asw.missile'),
    branch('VA', '対潜 VLS', 'AS02', 'missile.asw.vls missile.asw.vls.ii'),
  ] },
]

export const specialRoot = 'artillery-3.1@bore'
const specialGroups = [
  { name: 'レーザー', columns: [
    branch('LP', '照射レーザー', '', 'gun.laser gun.laser.krypton gun.laser.krypton.ii'),
    branch('LA', '対空レーザー', 'LP01', 'aa.pulse-laser aa.pulse-laser.ii'),
    branch('LR', 'リングレーザー', 'LP02', 'gun.laser.ring gun.laser.diffuse gun.laser.focus gun.laser.ring.ii'),
    branch('LB', 'α〜εレーザー', 'LR01', 'gun.laser.band0 gun.laser.band1 gun.laser.band2 gun.laser.band3 gun.laser.band4'),
  ] },
  { name: '粒子・ビーム', columns: [
    branch('EX', '励起・特殊照射', 'LP02', 'gun.laser.electron gun.laser.gas gun.laser.x gun.laser.triangle'),
    branch('CP', '荷電粒子砲', 'EX01', 'gun.particle gun.beam.particle.ii gun.beam.charged gun.beam.particle.guided gun.beam.particle.spread'),
    branch('PL', 'プラズマ砲', 'CP01', 'gun.beam.plasma gun.beam.plasma.ii gun.beam.compressed gun.beam.plasma.spread'),
    branch('BE', '高出力ビーム', 'EX02', 'secondary.neutrino gun.beam.force gun.beam.force.ii gun.beam.antimatter'),
  ] },
  { name: '電磁砲・超兵器', columns: [
    branch('RG', 'レールガン', '', 'gun.coil.small gun.railgun gun.rail.turret'),
    branch('RC', '対宙・超電磁砲', 'RG03', 'gun.rail.orbital gun.rail.ultimate'),
    branch('GW', '重力・光子・波動砲', 'RC01', 'gun.gravity gun.photon gun.wave'),
  ] },
]

export const machinegunGroup = {
  name: '対空機銃',
  columns: [20, 25, 30].map(mm => branch('MG' + mm, mm + 'mm機銃', '',
    [2, 3, 4].map(count => 'aa.machinegun.' + mm + 'mm.' + count).join(' '))),
}

export const weaponFamilies = {
  machinegun: { root: null, groups: [machinegunGroup] },
  special: { root: specialRoot, groups: specialGroups },
  defense: { root: firstGun, groups: defenseGroups },
  torpedo: { root: torpedoRoot, groups: torpedoGroups },
  asw: { root: null, groups: aswGroups },
  missile: { root: missileRoot, groups: missileGroups },
}

const forwardBranches = new Set(['LB', 'CP', 'PL', 'BE', 'RG', 'RC', 'GW'])
const forwardIds = new Set<string>()

export function forwardBattery(id: string) {
  return forwardIds.has(id)
}

export function isWeaponFamily(id: string): id is keyof typeof weaponFamilies {
  return Object.hasOwn(weaponFamilies, id)
}

// Save by part ID. The short code is only used for navigation and comparison.
export const weaponModels = new Map<string, { mark: string; requires: string | null; group: string; name: string }>()
for (const { root, groups } of Object.values(weaponFamilies)) {
  const ids = new Map<string, string>()
  for (const group of groups) for (const column of group.columns) {
    column.ids.forEach((id, i) => {
      const code = column.key + String(i + 1).padStart(2, '0')
      const requires = id === starterMine ? null : column.ids[i - 1] ?? (column.parent ? ids.get(column.parent) : root)
      const mark = 'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ'[i]
      if (!mark || requires === undefined || ids.has(code) || weaponModels.has(id)) throw new Error('Invalid weapon branch ' + code)
      if (groups === specialGroups && forwardBranches.has(column.key)) forwardIds.add(id.slice('part.weapon.'.length))
      ids.set(code, id)
      weaponModels.set(id, { mark, requires, group: group.name, name: column.name })
    })
  }
}
