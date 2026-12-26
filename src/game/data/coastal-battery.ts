export const FIRST_AIR_STAGE = 31
export const COASTAL_BATTERY = 'building.battery'

type BatteryKind = 'gun' | 'missile' | 'laser'
type Tier = 1 | 2 | 3

function battery(kind: BatteryKind, tier: Tier, range: number, damage: number, interval: number) {
  const label = { gun: '沿岸砲台', missile: 'ミサイル砲台', laser: 'レーザー砲台' }[kind]
  const id = kind === 'gun' && tier === 1 ? COASTAL_BATTERY : `building.battery.${kind}.${tier}`
  return { id, kind, tier, name: `${label}${['Ⅰ', 'Ⅱ', 'Ⅲ'][tier - 1]}`, range, damage, interval,
    scale: 1 + (tier - 1) * .3, hp: 100 + (tier - 1) * 65 }
}

const guns = [battery('gun', 1, 2400, 24, 6), battery('gun', 2, 2800, 34, 5), battery('gun', 3, 3200, 46, 4)] as const
const missiles = [battery('missile', 1, 3000, 38, 10), battery('missile', 2, 3400, 50, 9), battery('missile', 3, 3800, 64, 8)] as const
const lasers = [battery('laser', 1, 1900, 14, 5), battery('laser', 2, 2200, 20, 4), battery('laser', 3, 2500, 26, 3)] as const
const batteries = new Map([...guns, ...missiles, ...lasers].map(spec => [spec.id, spec]))

export function batterySpec(templateId: string) {
  return batteries.get(templateId)
}

export function stageBatteries(stage: number) {
  if (stage < 1 || stage > 60) return []
  if (stage <= 10) return [guns[0]]
  if (stage <= 20) return [missiles[0]]
  if (stage <= 30) return [lasers[0]]
  if (stage <= 40) return [guns[1], missiles[1]]
  if (stage <= 50) return [lasers[1], guns[1]]
  if (stage < 60) return [missiles[2], lasers[2]]
  return [guns[2], missiles[2], lasers[2]]
}

export function coastalBatteries(stage: number, port: { x: number; y: number }): [string, number, number, number, number, string][] {
  // Keep the centre ID stable. Flanking guns sit on the apron in front of the warehouses.
  return stageBatteries(stage).map((spec, i) => [
    `building.stage${stage}.battery${i ? `.${i}` : ''}`, port.x + (i === 0 ? 0 : i === 1 ? -450 : 450), port.y + 90,
    spec.hp, Math.round(34 * spec.scale), spec.id,
  ])
}
