// Stable save IDs use the parent ID and the slot (1–3). Keep slots in order.
// Weapon keys omit the common part.weapon.weapon. prefix.
type Reward = readonly [name: string, parts: string]
export const researchRewards: Record<string, readonly [Reward, Reward, Reward]> = {
  'artillery-1': [
    ['連装砲・旧式砲', 'gun.127mm.ap gun.152mm.twin gun.68lb gun.90lb gun.110lb'],
    ['60口径砲', 'gun.100mm.l60 gun.127mm.l60 gun.140mm.l60 gun.152mm.l60 gun.155mm.l60'],
    ['65口径砲', 'gun.100mm.l65 gun.127mm.l65 gun.140mm.l65 gun.152mm.l65 gun.155mm.l65'],
  ],
  'artillery-2': [
    ['20〜25cm砲', 'gun.203mm gun.203mm.l60 gun.254mm.l60'],
    ['28cm砲', 'gun.280mm.l55 gun.280mm.l60'],
    ['30〜36cm砲', 'gun.305mm.l55 gun.305mm.l60 gun.356mm.l55 gun.356mm.l60'],
  ],
  'artillery-3': [
    ['38〜41cm砲', 'gun.406mm.twin gun.406mm.he gun.381mm.l55 gun.381mm.l60 gun.381mm.l65 gun.406mm.l55 gun.406mm.l60 gun.406mm.l65 gun.410mm.l55 gun.410mm.l60 gun.410mm.l65'],
    ['43〜46cm砲', 'gun.432mm.l55 gun.432mm.l60 gun.432mm.l65 gun.457mm.l55 gun.457mm.l60 gun.457mm.l65 gun.460mm.l55 gun.460mm.l60 gun.460mm.l65'],
    ['50.8cm砲', 'gun.508mm.long gun.508mm.l55 gun.508mm.l60'],
  ],
  'artillery-4': [
    ['小口径長砲', 'gun.100mm.l70 gun.127mm.l70 gun.140mm.l70 gun.152mm.l70 gun.155mm.l70'],
    ['中口径長砲', 'gun.203mm.l65 gun.203mm.l70 gun.254mm.l65 gun.254mm.l70'],
    ['重長砲', 'gun.280mm.l65 gun.305mm.l65 gun.356mm.l65'],
  ],
  'artillery-5': [
    ['56・61cm砲', 'gun.610mm.long gun.560mm.l55 gun.560mm.l60 gun.560mm.l65 gun.610mm.l55 gun.610mm.l65'],
    ['80cm砲', 'gun.800mm.super gun.800mm.l55 gun.800mm.l65'],
    ['100cm砲', 'gun.1000mm.hyper gun.1000mm.l55 gun.1000mm.l60 gun.1000mm.l65'],
  ],
  'defense-1': [
    ['副砲・両用砲', 'secondary.127mm.twin secondary.100mm.cl secondary.152mm.twin secondary.127mm.dual secondary.127mm.bb'],
    ['機関砲', 'aa.cruiser aa.autocannon.20mm aa.autocannon.30mm aa.autocannon.37mm aa.autocannon.40mm'],
    ['特殊投射砲', 'secondary.arrow secondary.flame secondary.water secondary.foam secondary.arrow.heavy secondary.signal secondary.signal.ii'],
  ],
  'defense-2': [
    ['パルス機銃', 'secondary.pulse.30mm secondary.vulcan.88mm'],
    ['軽速射砲', 'secondary.rapid.76mm secondary.rapid.88mm secondary.rapid.102mm'],
    ['重速射砲', 'secondary.127mm.rapid secondary.rapid.114mm secondary.rapid.152mm'],
  ],
  'defense-3': [
    ['全方位機関砲', 'aa.allround.30mm aa.allround.15mm aa.allround.20mm aa.allround.25mm aa.allround.40mm aa.allround.57mm'],
    ['囮発射機', 'aa.chaff aa.decoy aa.chaff.ii'],
    ['近接防空砲', 'aa.heavy aa.ciws.bb aa.photon.ciws aa.57mm.vulcan aa.vulcan.40mm'],
  ],
  'defense-4': [
    ['軽ガトリング', 'secondary.gatling.102mm secondary.gatling.127mm secondary.gatling.152mm'],
    ['重ガトリング', 'secondary.gatling.203mm secondary.gatling.356mm'],
    ['先進砲 AGS', 'secondary.155mm.ags secondary.ags.178mm secondary.ags.203mm secondary.ags.228mm secondary.ags.254mm secondary.ags.280mm'],
  ],
  'defense-5': [
    ['艦対空 SAM', 'aa.sam.cl missile.sam.dd'],
    ['複合防空', 'aa.sam.dual aa.sam.launcher'],
    ['防空 VLS', 'aa.sam.vls aa.sam.vls.ii aa.sam.hybrid'],
  ],
  'torpedo-1': [
    ['56・61cm', 'torpedo.610mm.dd torpedo.610mm.cl torpedo.610mm.bb torpedo.560mm.standard'],
    ['機雷敷設', 'torpedo.mine.contact torpedo.mine.field torpedo.mine.guided torpedo.mine.timer'],
    ['大型魚雷', 'torpedo.680mm.standard torpedo.740mm.standard torpedo.800mm.standard torpedo.1000mm.standard'],
  ],
  'torpedo-2': [
    ['小型酸素魚雷', 'torpedo.324mm.oxygen torpedo.450mm.oxygen torpedo.483mm.oxygen torpedo.533mm.oxygen'],
    ['重酸素魚雷', 'torpedo.560mm.oxygen torpedo.610mm.oxygen'],
    ['大型酸素魚雷', 'torpedo.1000mm.oxygen torpedo.680mm.oxygen torpedo.740mm.oxygen torpedo.800mm.oxygen'],
  ],
  'torpedo-3': [
    ['小型誘導魚雷', 'torpedo.324mm.guided torpedo.450mm.guided torpedo.483mm.guided torpedo.533mm.guided'],
    ['重誘導魚雷', 'torpedo.560mm.guided torpedo.610mm.guided'],
    ['大型誘導魚雷', 'torpedo.680mm.guided torpedo.740mm.guided torpedo.800mm.guided torpedo.1000mm.guided'],
  ],
  'torpedo-4': [
    ['超音速魚雷', 'torpedo.supersonic'],
    ['特殊弾頭魚雷', 'torpedo.special'],
    ['光子・量子魚雷', 'torpedo.photon torpedo.quantum'],
  ],
  'torpedo-5': [
    ['爆雷投射機', 'torpedo.depth torpedo.depth.ii'],
    ['噴進爆雷砲', 'torpedo.asw.depth'],
    ['対潜誘導魚雷', 'torpedo.asw.guided torpedo.asw.advanced'],
  ],
  'missile-1': [
    ['連装噴進砲', 'missile.rocket.20cm missile.rocket.12cm missile.rocket.28cm'],
    ['重噴進砲', 'missile.rocket.30cm missile.rocket.38cm missile.rocket.45cm missile.rocket.50cm missile.rocket.60cm missile.rocket.70cm missile.rocket.80cm'],
    ['特殊投射弾', 'missile.rocket.cluster missile.cluster missile.balloon missile.balloon.ii'],
  ],
  'missile-2': [
    ['対艦ミサイル', 'missile.antiship.dd missile.cruiser.standard'],
    ['連装発射機', 'missile.ssm.quad missile.ssm.twin'],
    ['多弾頭・多目的', 'missile.ssm.cluster missile.ssm.multi'],
  ],
  'missile-3': [
    ['対潜ロケット', 'missile.asw.rocket missile.asw.spread missile.asw.rocket.ii'],
    ['高速ロケット', 'missile.asw.new missile.asw.new.ii'],
    ['対潜誘導弾', 'missile.asw.missile'],
  ],
  'missile-4': [
    ['巡航ミサイル', 'missile.cruise.cl missile.battleship.longrange'],
    ['大型ミサイル', 'missile.antiship.bb missile.large'],
    ['次元誘導弾', 'missile.dimension'],
  ],
  'missile-5': [
    ['対艦 VLS', 'missile.vls.ship missile.vls.ship.ii'],
    ['対潜 VLS', 'missile.asw.vls missile.asw.vls.ii'],
    ['多目的 VLS', 'missile.vls.multiwarhead missile.vls.special missile.vls.multi missile.vls.flare'],
  ],
  'special-1': [
    ['パルスレーザー', 'gun.laser'],
    ['対空レーザー', 'aa.pulse-laser'],
    ['小型レールガン', 'gun.coil.small'],
  ],
  'special-2': [
    ['照射レーザー', 'secondary.neutrino gun.laser.krypton gun.laser.electron gun.laser.gas gun.laser.x gun.laser.triangle aa.pulse-laser.ii gun.laser.krypton.ii'],
    ['リングレーザー', 'gun.laser.ring gun.laser.diffuse gun.laser.focus gun.laser.ring.ii'],
    ['α〜εレーザー', 'gun.laser.band0 gun.laser.band1 gun.laser.band2 gun.laser.band3 gun.laser.band4'],
  ],
  'special-3': [
    ['電磁レールガン', 'gun.railgun'],
    ['砲塔型電磁砲', 'gun.rail.turret'],
    ['対宙電磁砲', 'gun.rail.orbital'],
  ],
  'special-4': [
    ['荷電粒子砲', 'gun.particle gun.beam.charged gun.beam.particle.ii gun.beam.particle.guided gun.beam.particle.spread'],
    ['プラズマ砲', 'gun.beam.plasma gun.beam.compressed gun.beam.plasma.ii gun.beam.plasma.spread'],
    ['高出力ビーム', 'gun.beam.force gun.beam.antimatter gun.beam.force.ii'],
  ],
  'special-5': [
    ['超電磁砲', 'gun.rail.ultimate'],
    ['重力・光子砲', 'gun.gravity gun.photon'],
    ['波動砲', 'gun.wave'],
  ],
  'systems-1': [
    ['探知・照準', 'part.aux.radio-sight part.aux.sonar'],
    ['前艦橋', 'part.bridge.dd.front.jp part.bridge.ca.front.uk part.bridge.bb.front.jp part.bridge.bb.front.us'],
    ['後艦橋', 'part.bridge.dd.rear.us part.bridge.ca.rear.de part.bridge.bb.rear.uk'],
  ],
  'systems-2': [
    ['射撃同期', 'part.aux.fire-delay part.aux.convergence'],
    ['給弾・装填', 'part.aux.autoload.gamma part.aux.ammo-magazine'],
    ['バースト射撃', 'part.aux.burst-control'],
  ],
  'systems-3': [
    ['自動消火', 'part.aux.damage-control'],
    ['応急注排水', 'part.aux.flood-control'],
    ['操舵・推進', 'part.aux.thruster part.aux.steering'],
  ],
  'systems-4': [
    ['広域索敵', 'part.aux.fantasy-radar part.aux.satellite-vision'],
    ['精密照準', 'part.aux.perfect-aim part.aux.gravity-stabilizer'],
    ['無限装填', 'part.aux.auto-loader part.aux.infinite-loader'],
  ],
  'systems-5': [
    ['電波妨害', 'part.aux.radio-jammer'],
    ['光学迷彩', 'part.aux.optical-camo'],
    ['防壁・イージス', 'part.aux.em-barrier part.aux.aegis'],
  ],
}
