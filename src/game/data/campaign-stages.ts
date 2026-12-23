import type { StageDefinition } from './masterdata'
import type { MapObstacle } from '../simulation/types'

type Site = [x: number, y: number]
type Island = [...Site, rx: number, ry: number]

// The quay and its three piers share one outline for sailing, radar and terrain.
function theatre(stage: number, strip: Site, port: Site, islands: Island[]): MapObstacle[] {
  const [x, y] = port
  const quay = [
    [-850, 180], [-900, -70], [-790, -300], [-470, -390], [-340, -520], [20, -455],
    [230, -540], [615, -375], [690, -205], [890, -110], [850, 180],
    [680, 180], [680, 610], [570, 610], [570, 180], [55, 180], [55, 500],
    [-55, 500], [-55, 180], [-570, 180], [-570, 610], [-680, 610], [-680, 180],
  ] as const
  const id = 'island.' + stage + '.'
  return [
    { id: id + 'airfield', x: strip[0], y: strip[1], rx: 2010, ry: 700 },
    { id: id + 'port', x, y, rx: 900, ry: 610, port: true,
      points: quay.map(([dx, dy]) => ({ x: x + dx, y: y + dy })) },
    ...islands.map(([x, y, rx, ry], i) => ({ id: id + i, x, y, rx, ry })),
  ]
}

// Airfield, naval station, outlying coasts and patrol leaders in world units.
export const campaignStages: StageDefinition[] = [
  {
    stage: 1, name: 'Outer Patrol', destroyers: 5, cruisers: 0, buildings: 1, weather: 'clear',
    approach: '正面に敵艦5隻。Fで一斉射撃を予約できます。',
    mapObstacles: theatre(1, [5000,5050], [6550,6750], [
      [2800,7100,920,470], [2250,5650,410,790], [8230,5340,620,970],
      [7900,7880,360,290], [1670,7800,320,210],
    ]),
    patrols: [[4720,7900], [5650,7510], [4030,6840], [5300,6500], [4780,6070]],
  },
  {
    stage: 2, name: 'Screening Line', destroyers: 5, cruisers: 0, buildings: 1, weather: 'clear',
    approach: '西の軍港へは南の島を東から回り込めます。',
    mapObstacles: theatre(2, [3000,3950], [2750,6100], [
      [6050,5700,500,1950], [6850,3450,620,450], [2950,8000,1050,380],
      [9000,6150,800,1260], [1190,5310,410,880], [5100,2100,900,370],
    ]),
    patrols: [[4650,6900], [7660,5700], [3750,2300]],
  },
  {
    stage: 3, name: 'Raider Pack', destroyers: 6, cruisers: 1, buildings: 1, weather: 'rain',
    approach: '東に航空基地と軍港。西の群島にも敵がいます。',
    mapObstacles: theatre(3, [8250,4200], [8430,6300], [
      [3750,6000,970,470], [2250,4600,520,780], [5080,4020,480,680],
      [6550,7150,480,350], [3400,7620,460,260], [10550,5700,510,870], [2370,6940,245,330],
    ]),
    patrols: [[5250,7200], [6800,5500], [3350,3250], [9600,7500]],
  },
  {
    stage: 4, facilityGoal: 50, name: 'Island Guns', destroyers: 8, cruisers: 1, buildings: 2,
    approach: '中央の海峡を抜けると、正面が軍港です。',
    mapObstacles: theatre(4, [4800,2700], [4900,4870], [
      [2750,5620,790,1240], [7400,5300,790,1320], [4310,7030,370,790],
      [6270,7410,510,300], [1150,4570,410,1480], [9000,3560,580,960],
    ]),
    patrols: [[5350,6780], [8150,7510], [1990,3640], [6490,3910]],
  },
  {
    stage: 5, name: 'Cruiser Trap', destroyers: 8, cruisers: 2, buildings: 2,
    approach: '西の飛行場と東の軍港の間に細長い島があります。',
    mapObstacles: theatre(5, [3370,4820], [7860,5080], [
      [2730,6840,1400,420], [7950,6870,1480,430], [5580,5870,470,860],
      [6070,3130,940,610], [1050,5450,480,1140], [9750,4160,410,1070], [3200,2690,480,580],
    ]),
    patrols: [[5900,7850], [4370,6070], [7510,3530], [1980,3450]],
  },
  {
    stage: 6, name: 'Broken Strait', destroyers: 10, cruisers: 2, buildings: 2,
    approach: '中央海峡には小島が点在。東の外海も通れます。',
    mapObstacles: theatre(6, [7600,2370], [3400,3400], [
      [3000,6520,880,2080], [7110,6300,810,2050], [4700,4920,540,340],
      [5500,7210,315,340], [8750,4540,570,1090], [1280,3950,490,1300],
      [9700,7150,700,1100], [5340,3430,210,230],
    ]),
    patrols: [[4520,7620], [5620,5860], [7070,3820], [1490,7010]],
  },
  {
    stage: 7, name: 'Fleet Vanguard', destroyers: 12, cruisers: 3, buildings: 3,
    approach: '中央の大島を西へ回ると飛行場、東は軍港です。',
    mapObstacles: theatre(7, [3900,2230], [8020,3500], [
      [2550,4660,970,740], [6200,5270,1200,630], [8390,6070,620,910],
      [3200,7200,800,640], [6210,7790,420,360], [960,6100,430,860],
      [10200,4190,510,1400], [4200,4140,290,410],
    ]),
    patrols: [[4680,7150], [7130,6620], [3050,6010], [5650,3790], [9090,2200]],
  },
  {
    stage: 8, facilityGoal: 75, weather: 'night', name: 'Heavy Screen', destroyers: 14, cruisers: 4, buildings: 3,
    approach: '東西に長い島が並び、中央に水道が開いています。',
    mapObstacles: theatre(8, [8600,5440], [2550,4760], [
      [5320,5290,570,1540], [3260,6920,1380,450], [8330,7310,1420,400],
      [3690,2800,1160,630], [7230,3110,1130,570], [1100,5860,380,870],
      [10230,3700,570,730], [5670,2110,320,420],
    ]),
    patrols: [[5630,7660], [4020,5730], [7620,4310], [5900,3360], [1620,3400]],
  },
  {
    stage: 9, name: 'Final Approach', destroyers: 16, cruisers: 5, buildings: 3,
    approach: '中央の二島を抜けた先に軍港があります。',
    mapObstacles: theatre(9, [4850,2360], [5700,4510], [
      [2240,5170,1010,1530], [8700,4570,1080,1420], [4540,6600,890,490],
      [7010,6830,710,490], [2520,7910,850,360], [9330,7560,510,1050],
      [1190,2450,510,720], [7170,3490,380,330], [3880,4200,320,480],
    ]),
    patrols: [[5420,7920], [6050,5800], [3510,7310], [8010,6510], [8870,2200], [4820,3650]],
  },
  {
    stage: 10, name: 'Dreadnought Core', destroyers: 10, cruisers: 4, buildings: 3, boss: true,
    approach: '軍港の北に敵主力。中央の島は両側から回れます。',
    mapObstacles: theatre(10, [8150,3160], [5000,3380], [
      [2500,3270,880,1290], [4620,5710,1370,550], [7910,5680,870,960],
      [2740,7120,720,950], [6540,7650,650,340], [10400,4700,500,1410],
      [1140,5450,410,770], [3550,1650,320,430], [6660,1410,510,310], [9200,7430,390,620],
    ]),
    patrols: [[4670,7300], [6530,5420], [2610,5210], [8350,4530], [5310,2300]],
  },
]
