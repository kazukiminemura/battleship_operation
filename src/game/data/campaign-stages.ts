import { campaignCoast, COAST_SPAN, SAILING_MARGIN } from './coastlines'
import lanes from './approach-lanes.json'
import { assignment } from './campaign-operations'
import { CHART_SCALE, WORLD_SIZE, chartPatrols, chartPoint, type ChartOrigin } from './sea-scale'
import coasts from './campaign-coasts.json'
import type { StageDefinition } from './masterdata'
import type { MapObstacle } from '../simulation/types'

type Site = [x: number, y: number]

type Chart = Omit<StageDefinition, 'origin' | 'mapObstacles' | 'airfield'> & { port: Site }

// The quay and its three piers share one outline for sailing, radar and terrain.
function theatre(stage: number, port: Site, origin: ChartOrigin): Pick<StageDefinition, 'airfield' | 'mapObstacles'> {
  const { strip, shores } = coasts[(stage - 1) % coasts.length]!
  // Move the station with the chart, retaining local pier and building dimensions.
  const { x, y } = chartPoint(origin, ...port)
  const quay = [
    [-850, 180], [-900, -70], [-790, -300], [-470, -390], [-340, -520], [20, -455],
    [230, -540], [615, -375], [690, -205], [890, -110], [850, 180],
    [680, 180], [680, 610], [570, 610], [570, 180], [55, 180], [55, 500],
    [-55, 500], [-55, 180], [-570, 180], [-570, 610], [-680, 610], [-680, 180],
  ] as const
  const id = 'island.' + stage + '.'
  const mapObstacles: MapObstacle[] = [
    ...shores.map((shore, i) => {
      const { x, y } = chartPoint(origin, shore.x, shore.y)
      const points = campaignCoast(shore.outline, origin)
      return {
        id: id + 'coast.' + i, x, y, points,
        rx: Math.max(...points.map(p => Math.abs(p.x - x))),
        ry: Math.max(...points.map(p => Math.abs(p.y - y))),
      }
    }),
    { id: id + 'port', x, y, rx: 900, ry: 610, port: true,
      points: quay.map(([dx, dy]) => ({ x: x + dx, y: y + dy })) },
  ]
  return { airfield: { ...chartPoint(origin, strip.x, strip.y), ns: strip.ns }, mapObstacles }
}

// Deployment and patrol coordinates remain in the source chart until both voyages are built.
const firstVoyage: Chart[] = [
  {
    stage: 1, name: 'Outer Patrol', opening: 'boats', destroyers: 0, cruisers: 0, buildings: 1, weather: 'clear',
    deployment: { x: 5000, y: 9200, angle: -Math.PI / 2 },
    approach: '高速ボートと哨戒艇を狙え。Fで一斉射撃を予約。',
    port: [7000,7600],
    patrols: [[4720,7900], [5650,7510], [4030,6840], [5300,6500], [4780,6070]],
  },
  {
    stage: 2, name: 'Screening Line', opening: 'destroyers', destroyers: 3, cruisers: 0, buildings: 1, weather: 'clear',
    deployment: { x: 2100, y: 4900, angle: 0 },
    approach: '西の礁を盾に渡嘉敷島の北か南へ。',
    port: [6800,10500],
    patrols: [[4300,5200], [4600,8800], [7950,8100]],
  },
  {
    stage: 3, name: 'Convoy Intercept', opening: 'convoy', destroyers: 2, cruisers: 0, buildings: 1, weather: 'rain',
    deployment: { x: 8100, y: 3650, angle: Math.PI / 2 },
    approach: '北岸を西進する輸送船団。駆逐艦が手前を護衛。',
    port: [6300,11500],
    patrols: [[7200,4750], [8000,4750], [7200,5350], [8000,5350], [8800,5350]],
  },
  {
    stage: 4, opening: 'submarines', name: '潜水艦撃破', destroyers: 5, cruisers: 1, buildings: 2,
    deployment: { x: 9150, y: 10100, angle: Math.PI },
    approach: '浮上8秒、潜航4秒。爆雷で潜水艦をまとめて攻撃。',
    port: [7600,4950],
    patrols: [[7200,9400], [6800,6950], [8100,7900], [9650,12200]],
  },
  {
    stage: 5, name: 'Cruiser Trap', destroyers: 8, cruisers: 2, buildings: 2,
    deployment: { x: 8000, y: 6550, angle: -Math.PI / 2 },
    approach: '東西から挟撃。南の列島を盾にできます。',
    port: [5400,13875],
    patrols: [[5500,6600], [10500,6600], [8100,3200], [10750,9000]],
  },
  {
    stage: 6, name: 'Broken Strait', destroyers: 10, cruisers: 2, buildings: 2,
    deployment: { x: 3000, y: 9900, angle: -Math.PI / 2 },
    approach: '天草の西を北上。北東の島の間に細い航路。',
    port: [5800,3600],
    patrols: [[3700,8100], [5750,9100], [4750,5650], [7400,4500], [8400,2600]],
  },
  {
    stage: 7, name: 'Fleet Vanguard', destroyers: 12, cruisers: 3, buildings: 3,
    deployment: { x: 11900, y: 11100, angle: -Math.PI * .75 },
    approach: '五島列島の東で外洋戦。西の島陰へ退けます。',
    port: [3900,9000], withdrawal: { x: 13200, y: 12400 },
    patrols: [[9850,9700], [10800,7800], [8150,10600], [7550,7600], [6900,6000]],
  },
  {
    stage: 8, facilityGoal: 75, weather: 'night', name: 'Heavy Screen', destroyers: 14, cruisers: 4, buildings: 3,
    deployment: { x: 6900, y: 13000, angle: -Math.PI * .4 },
    approach: '瀬戸を北上。出口の北西に軍港があります。',
    port: [4000,2600],
    patrols: [[7480,10500], [8050,6500], [9400,5400], [10000,3500], [6350,2650], [13100,4900]],
  },
  {
    stage: 9, name: 'Final Approach', destroyers: 16, cruisers: 5, buildings: 3,
    deployment: { x: 8000, y: 12500, angle: -Math.PI / 2 },
    approach: '壱岐を挟んで敵が分散。南東岸に軍港。',
    port: [10300,9100],
    patrols: [[6300,11000], [9700,11100], [10900,8200], [4800,9370], [5200,5350], [11600,5550], [3350,4000]],
  },
  {
    stage: 10, name: 'Dreadnought Core', destroyers: 10, cruisers: 4, buildings: 3, boss: { x: 11600, y: 4050 },
    deployment: { x: 8800, y: 13700, angle: -Math.PI / 2 },
    approach: '対馬の東岸を北上。北東の沖に敵旗艦。',
    port: [5900,12300],
    patrols: [[10800,10400], [9770,11300], [12700,8300], [11100,7950], [11900,5900]],
  },
  {
    stage: 11, name: 'Blank Timetable', destroyers: 9, cruisers: 3, buildings: 3, weather: 'clear',
    facilityGoal: 45,
    deployment: { x: 4100, y: 5000, angle: 0.664 },
    approach: '南東の島に軍港。南の湾内にも敵がいます。',
    port: [11800,8500],
    patrols: [[6300,6100], [9100,9100], [11000,5200], [5000,10000]],
  },
  {
    stage: 12, name: 'Tide Window', destroyers: 9, cruisers: 2, buildings: 3, weather: 'rain',
    facilityGoal: 50,
    deployment: { x: 6550, y: 13900, angle: -1.2 },
    approach: '南の水路から北へ。湾奥の軍港を狙えます。',
    port: [7200,9650],
    patrols: [[7400,11900], [8900,9400], [7300,10900], [9500,7900]],
  },
  {
    stage: 13, name: 'Lost Buoys', destroyers: 10, cruisers: 4, buildings: 3, weather: 'clear',
    facilityGoal: 55,
    deployment: { x: 12000, y: 11000, angle: -2.7292 },
    approach: '北岸の軍港へ。外洋での側面攻撃に注意。',
    port: [4600,6000],
    patrols: [[9800,9900], [6300,7500], [2700,9400], [6000,12000], [9700,6300]],
  },
  {
    stage: 14, name: 'Anchor Watch', destroyers: 11, cruisers: 3, buildings: 2, weather: 'clear',
    facilityGoal: 55,
    deployment: { x: 13000, y: 7000, angle: -3.0561 },
    approach: '湾口から西へ。北岸の軍港に接近できます。',
    port: [5700,4900],
    patrols: [[10600,7500], [6600,8600], [3900,5500], [10700,3800], [5000,7300]],
  },
  {
    stage: 15, name: 'Battery Run', destroyers: 12, cruisers: 4, buildings: 3, weather: 'night',
    facilityGoal: 60,
    deployment: { x: 10000, y: 13000, angle: -2.6538 },
    approach: '西岸の島沿いに軍港。東は外洋です。',
    port: [5100,9000],
    patrols: [[9500,10600], [7200,9000], [7400,10500], [8900,7700], [8600,9100], [11600,10100]],
  },
  {
    stage: 16, name: 'Severed Chain', destroyers: 10, cruisers: 5, buildings: 3, weather: 'rain',
    facilityGoal: 65,
    deployment: { x: 2000, y: 11000, angle: -1.0637 },
    approach: '北西の軍港は飛行場から離れています。',
    port: [4600,4225],
    patrols: [[4400,10500], [6900,6900], [3200,7000], [6300,9200], [6200,5100]],
  },
  {
    stage: 17, name: 'Harbour Signal', destroyers: 13, cruisers: 4, buildings: 3, weather: 'clear',
    facilityGoal: 65,
    deployment: { x: 6000, y: 14600, angle: -1.3675 },
    approach: '北の湾奥に軍港。左右の島を盾にできます。',
    port: [8300,3425],
    patrols: [[6500,12200], [8000,7200], [5700,5300], [3300,10600], [3600,13300], [8800,4900]],
  },
  {
    stage: 18, name: 'Morning Ferry', destroyers: 12, cruisers: 4, buildings: 3, weather: 'night',
    facilityGoal: 70,
    deployment: { x: 12700, y: 10200, angle: -3.1308 },
    approach: '島の間を西へ抜けた先に軍港があります。',
    port: [3600,8625],
    patrols: [[10300,9700], [8200,12000], [7800,13200], [9600,13500], [11900,7600], [12000,12700]],
  },
  {
    stage: 19, name: 'Last Marker', destroyers: 13, cruisers: 5, buildings: 3, weather: 'clear',
    facilityGoal: 75,
    deployment: { x: 1200, y: 6900, angle: 0.0615 },
    approach: '北の軍港へ。島を回る間も側面に注意。',
    port: [7500,5900],
    patrols: [[3600,7400], [7800,9600], [10000,7500], [8600,8200], [4000,10900], [5700,11500]],
  },
  {
    stage: 20, name: 'Naruto Breakout', destroyers: 13, cruisers: 5, buildings: 3, weather: 'rain',
    boss: { x: 10800, y: 11700 },
    deployment: { x: 4000, y: 3000, angle: 0.8961 },
    approach: '海峡の南東に旗艦。北にも護衛隊がいます。',
    port: [11400,7800],
    patrols: [[5100,5200], [10700,11100], [9700,9200], [8500,3000], [6900,5700], [9400,12100]],
  },
  {
    stage: 21, name: 'Ten Shadows', destroyers: 10, cruisers: 3, buildings: 3, weather: 'clear',
    boss: { x: 9000, y: 5000 }, flagshipGoal: true,
    deployment: { x: 6000, y: 13000, angle: -1.212 },
    approach: '北の旗艦を狙う間、東の飛行場に注意。',
    port: [11900,11100],
    patrols: [[6500,10600], [9000,7300], [7100,3700], [4700,7000], [9800,11800]],
  },
  {
    stage: 22, name: 'Rally Point', destroyers: 12, cruisers: 4, buildings: 3, weather: 'clear',
    boss: { x: 5550, y: 9200 }, flagshipGoal: true,
    deployment: { x: 9000, y: 6000, angle: 2.3562 },
    approach: '南西へ向かうと護衛隊の奥に旗艦がいます。',
    port: [7100,3325],
    patrols: [[7900,8200], [3800,8700], [5900,12300], [5400,5400], [10300,8000], [8100,11200]],
  },
  {
    stage: 23, name: 'Silent Watch', destroyers: 11, cruisers: 5, buildings: 3, weather: 'night',
    boss: { x: 10100, y: 10200 }, flagshipGoal: true,
    // Enter west of the outer patrol so night contacts lead into the bay.
    deployment: { x: 11600, y: 2700, angle: 2.1588 },
    approach: '旗艦は南方。東の外海から迂回できます。',
    port: [7900,8350],
    patrols: [[10800,4100], [7700,9800], [4800,12700], [12300,10600], [14400,6900], [9200,13000]],
  },
  {
    stage: 24, name: 'First Departure', destroyers: 13, cruisers: 4, buildings: 3, weather: 'rain',
    boss: { x: 11000, y: 10000 }, flagshipGoal: true,
    deployment: { x: 8000, y: 4000, angle: 1.1071 },
    approach: '湾の南東に旗艦。護衛の巡洋艦に注意。',
    port: [12900,7350],
    patrols: [[7500,6400], [8800,10700], [11200,7700], [7100,8900], [12500,10000], [6200,5000]],
  },
  {
    stage: 25, name: 'Medical Passage', destroyers: 9, cruisers: 4, buildings: 3, weather: 'clear',
    boss: { x: 8450, y: 9650 }, flagshipGoal: true,
    deployment: { x: 13000, y: 8000, angle: 2.9538 },
    approach: '湾を西へ。旗艦は湾中央の南寄りです。',
    port: [5100,7150],
    patrols: [[10600,8600], [4800,8500], [2300,12100], [8000,12600], [11100,11700], [5100,12500]],
  },
  {
    stage: 26, name: 'Divided Fleet', destroyers: 10, cruisers: 4, buildings: 3, weather: 'rain',
    boss: { x: 7600, y: 6800 }, flagshipGoal: true,
    deployment: { x: 12000, y: 12000, angle: -2.2731 },
    approach: '北西の旗艦を狙い、湾奥での包囲を避けます。',
    port: [9900,1525],
    patrols: [[10600,10000], [6300,8700], [9500,5500], [7800,11700], [12000,7300], [9800,13100], [6800,10400]],
  },
  {
    stage: 27, name: 'Island Shield', destroyers: 11, cruisers: 5, buildings: 3, weather: 'clear',
    boss: { x: 9750, y: 4400 }, flagshipGoal: true,
    deployment: { x: 4000, y: 9000, angle: -0.4049 },
    approach: '大島の北に旗艦。北岸を回り込めます。',
    port: [9800,10200],
    patrols: [[6400,8500], [8900,5100], [11700,8200], [5100,5200], [8000,10700], [5500,11000]],
  },
  {
    stage: 28, name: 'Outer Ring', destroyers: 12, cruisers: 5, buildings: 3, weather: 'night',
    boss: { x: 4000, y: 11000 }, flagshipGoal: true,
    deployment: { x: 11000, y: 4000, angle: 2.3562 },
    approach: '南西の旗艦へ。湾中央に護衛隊が展開中。',
    port: [8600,1800],
    patrols: [[9900,6200], [5900,9700], [3900,13300], [5500,4500], [9800,10200], [3200,7400], [7600,11800]],
  },
  {
    stage: 29, name: 'Last Vanguard', destroyers: 13, cruisers: 5, buildings: 3, weather: 'rain',
    boss: { x: 8000, y: 3000 }, flagshipGoal: true,
    deployment: { x: 9000, y: 13000, angle: -1.6705 },
    approach: '水道を北上。両岸からの挟撃に注意。',
    port: [6900,7650],
    patrols: [[8500,10600], [9900,4300], [6100,1700], [12100,7600], [11700,11500], [5300,9500], [6200,12300]],
  },
  {
    stage: 30, name: 'Daybreak', destroyers: 13, cruisers: 5, buildings: 3, weather: 'clear',
    boss: { x: 8400, y: 8400 },
    deployment: { x: 4000, y: 14000, angle: -0.9601 },
    approach: '湾中央の総旗艦と西岸の護衛隊を全て撃沈。',
    port: [2250,9050],
    patrols: [[5100,11800], [9700,5900], [13300,3900], [6100,4700], [12600,7100], [9700,2700], [2500,10500], [7800,3400]],
  },
]

// The second expedition revisits the same ports after the evacuation.
// Patrol order controls which groups receive cruisers and second ranks.
type Deployment = [name: string, destroyers: number, cruisers: number,
  weather: NonNullable<StageDefinition['weather']>, approach: string, facilityGoal?: number]

const returnVoyage: Deployment[] = [
  ['Echo Station', 9, 5, 'rain', '北から迫る敵を防衛点の外で食い止めよう。'],
  ['Cable Tender', 10, 5, 'clear', '西の礁を背に輸送船を守れ。'],
  ['Dead Channel', 11, 5, 'night', '南西の通信点に接近。東の外海に別働隊。'],
  ['Shore Relay', 10, 6, 'rain', '北の軍港と飛行場に砲撃を集中。', 75],
  ['Glass Cargo', 12, 5, 'night', '東西から迫る巡洋艦を先に排除せよ。'],
  ['Midnight Strip', 11, 6, 'night', '西岸沿いに接近。沿岸の飛行場を狙え。', 70],
  ['Counter Wake', 14, 5, 'rain', '前衛を崩して北西の退避点へ離脱。'],
  ['Battery Island', 12, 7, 'clear', '東の外海から西へ。北岸の軍港に砲火を集中。', 80],
  ['Anchor Light', 14, 6, 'night', '南の防衛線を維持。壱岐の両岸から敵。'],
  // From sea 40, reinforce the screen without multiplying heavy guns or aircraft.
  ['Twin Squall', 40, 7, 'rain', '北東からの突撃をかわし、近接雷撃を警戒。'],
  ['Deep Listening', 34, 6, 'night', '南東の通信点に進入。島影に注意。'],
  ['Runway Lamps', 32, 8, 'night', '狭い水道での反転を避けて飛行場を狙え。', 75],
  ['False Wake', 43, 5, 'clear', '西の前衛を引き付け、西北西へ離脱せよ。'],
  ['Engine Room', 39, 7, 'rain', '湾口で護衛陣形を組み、北西を警戒。'],
  ['Wire Cutters', 47, 7, 'clear', '西の軍港と飛行場の双方を狙え。', 80],
  ['Chain Guard', 42, 6, 'night', '南西の防衛点を守れ。東側からの侵入に注意。'],
  ['Casting Yard', 48, 8, 'rain', '湾の奥まで進み軍港を一斉射撃。', 85],
  ['Night School', 48, 6, 'clear', '南からの回り込みに備え輸送船を守れ。'],
  ['Sounding Line', 50, 8, 'rain', '東の観測点へ。南東からの挟撃に注意。'],
  ['Broken Canopy', 50, 5, 'night', '南東の航空要塞は艦載機から誘導弾に切り替わる。'],
  ['Drift Orders', 44, 5, 'rain', '北の敵旗艦に砲撃を集中。'],
  ['Silent Docks', 52, 8, 'clear', '北西の軍港と飛行場の両方を叩け。', 80],
  ['Coast Mirrors', 53, 7, 'night', '南西の通信点へ。東岸からの追撃を警戒。'],
  ['Harbour Bell', 49, 5, 'rain', '防衛点の南側で前衛を迎撃。'],
  ['Ward Ship', 48, 8, 'night', '西方の巡洋艦から輸送船を守れ。'],
  ['Turning Tide', 59, 5, 'clear', '北西の前衛を叩き、北西の退避点へ抜けろ。'],
  ['Dark Beacon', 51, 9, 'night', '大島の陰から飛行場を狙え。', 85],
  ['Outer Escort', 53, 6, 'rain', '南西の旗艦を撃沈。北岸にも敵あり。'],
  ['Narrow Gate', 62, 5, 'night', '水道中央の旗艦を護衛から切り離せ。'],
  ['All Hands Home', 54, 5, 'rain', '北東の大和城と護衛隊を全滅。対空戦闘に備えよ。'],
]

// Return-route escorts enter in reverse order. Keep the flagship in open
// water, clear of the additional patrol ranks and within reach of the route.
const returnFlagships: Partial<Record<number, Site>> = {
  50: [9500, 10300],
  58: [7000, 7400],
  59: [8300, 7400],
  60: [11000, 4000],
}

// The last station is also the withdrawal marker in sea 43. Leave the
// forward picket there, with the supporting columns farther west.
const returnPatrols: Partial<Record<number, Site[]>> = {
  33: [[9800,4800], [11700,3800], [5800,4250], [10300,3100], [4900,5400], [6850,5300]],
  38: [[10800,3400], [9600,4900], [8600,2200], [7700,3250], [6500,1900], [5700,3500]],
  43: [[7500,5700], [4600,12500], [2700,9400], [6300,7500], [9800,9900]],
  // Split the siege defenders between the seaward flank and the two facilities.
  45: [[13300,8000], [8600,6100], [10400,4700], [6800,10500], [7200,8400], [9500,10600]],
}

const voyages: Chart[] = [
  ...firstVoyage,
  ...returnVoyage.map(([name, destroyers, cruisers, weather, approach, facilityGoal], i): Chart => {
    const chart = firstVoyage[i]!
    const stage = firstVoyage.length + i + 1
    const flagshipGoal = [51, 58, 59].includes(stage)
    const station = returnFlagships[stage]
    return {
      ...chart, opening: undefined, withdrawal: undefined, stage, name, destroyers, cruisers, weather, approach, facilityGoal, flagshipGoal,
      boss: station ? { x: station[0], y: station[1] } : flagshipGoal || stage % 10 === 0 ? chart.boss : undefined,
      // Attack the battery from the outer sea instead of crossing the island chain a second time.
      deployment: stage === 38 ? { x: 13700, y: 3800, angle: Math.PI } : chart.deployment,
      patrols: returnPatrols[stage] ?? [...chart.patrols].reverse(),
    }
  }),
]

// The third sortie moves one convoy. Keep its screen 600 m north of the transports.
function convoyStations(origin: ChartOrigin, stations: Site[]): Site[] {
  const [cx, cy] = stations[3]!
  const center = chartPoint(origin, cx, cy)
  return stations.map(([x, y]) => [center.x + (x - cx), center.y + (y - cy)])
}

// Centre the engagement, keeping all three offshore routes on the same chart.
// Keep the original chart and routes inside the outer sailing lane.
function missionOrigin(chart: Chart): ChartOrigin {
  const { stage, deployment, boss, port } = chart
  const sites: Site[] = [[deployment.x, deployment.y], ...chart.patrols]
  if (boss) sites.push([boss.x, boss.y])
  const kind = assignment(stage)?.kind
  if (chart.facilityGoal || kind === 'siege') sites.push(port)
  if (kind === 'raid' || kind === 'siege') {
    const { strip } = coasts[(stage - 1) % coasts.length]!
    sites.push([strip.x, strip.y])
  }
  if (chart.withdrawal) sites.push([chart.withdrawal.x, chart.withdrawal.y])
  const routes = lanes[stage - 1]!.flat()
  if (stage === 1) routes.push(...lanes.at(-1)!.flat())
  function offset(axis: 0 | 1) {
    const values = sites.map(site => site[axis])
    const midpoint = (Math.min(...values) + Math.max(...values)) / 2
    const extent = Math.max(COAST_SPAN, ...routes.map(point => point[axis]!))
    const limit = WORLD_SIZE - SAILING_MARGIN - extent * CHART_SCALE
    return Math.max(0, Math.min(limit, WORLD_SIZE / 2 - midpoint * CHART_SCALE))
  }
  return { x: offset(0), y: offset(1) }
}

export const campaignStages: StageDefinition[] = voyages.map(chart => {
  const origin = missionOrigin(chart)
  const { port, ...stage } = chart
  return {
    ...stage, origin, ...theatre(stage.stage, port, origin),
    deployment: { ...chartPoint(origin, stage.deployment.x, stage.deployment.y), angle: stage.deployment.angle },
    patrols: stage.opening === 'convoy' ? convoyStations(origin, stage.patrols) : chartPatrols(origin, stage.patrols),
    boss: stage.boss && chartPoint(origin, stage.boss.x, stage.boss.y),
    withdrawal: stage.withdrawal && chartPoint(origin, stage.withdrawal.x, stage.withdrawal.y),
  }
})
