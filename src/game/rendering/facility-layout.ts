import { airfield } from '../data/airfield'

// Chart-space offsets. The chase renderer flips Y when mounting each part.
export const cranes = [
  { kind: 'crane', x: -625, y: 462, turn: 0 },
  { kind: 'crane', x: 625, y: 497, turn: Math.PI },
] as const

export const yardVehicles = [
  { kind: 'forklift', x: -222, y: 117, turn: .43 },
  { kind: 'forklift', x: 613, y: 403, turn: -.21 },
  { kind: 'tanker', x: -334, y: 13, turn: 0 },
  { kind: 'tanker', x: 753, y: 62, turn: Math.PI },
] as const

export function hangarRoof(x: number) {
  const offset = Math.abs(x) / airfield.apron
  return offset > .33 ? 'gable' : offset > .15 ? 'arch' : 'monitor'
}

export function parkedVehicle(x: number) {
  if (hangarRoof(x) !== 'arch') return { kind: 'plane', x, y: airfield.lane + 42, turn: x > 0 ? .19 : -.28 } as const
  return { kind: x > 0 ? 'tanker' : 'forklift', x, y: airfield.lane + 46, turn: 0 } as const
}

function guidance() {
  const { runway, width, lane, taxiway, taxiWidth } = airfield
  const lights = []
  for (const side of [-1, 1]) {
    for (const stripe of [-3, -2, -1, 1, 2, 3]) {
      lights.push({ x: side * (runway / 2 - 5), y: stripe * width / 9, color: side < 0 ? 0xff6f52 : 0x61f9af })
    }
    for (let i = -12; i <= 12; i++) {
      lights.push({ x: i * runway / 25, y: side * (width / 2 - 3), color: Math.abs(i) > 9 ? 0xffcf6e : 0xffedb7 })
    }
  }
  for (let i = -8; i <= 8; i++) lights.push({ x: i * taxiway / 17, y: lane - taxiWidth * .42, color: 0x54b4ff })
  return lights
}

export const runwayLights = guidance()
