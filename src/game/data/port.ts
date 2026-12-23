import type { BuildingEntity } from '../simulation/types'

export const fuelTank = 'building.port.tank'
export const warehouse = 'building.port.warehouse'
export const tankRadius = 34
export const shedHalfWidth = 56
export const shedHalfDepth = 59

// Each quay has two separate tank farms behind the warehouses.
export const portSites = [-1, 1].flatMap(side => [
  ...Array.from({ length: 5 }, (_, i) => ({
    templateId: fuelTank, x: side * (180 + i * 84), y: -226, radius: tankRadius, hp: 60,
  })),
  ...Array.from({ length: 4 }, (_, i) => ({
    templateId: warehouse, x: side * (208 + i * 144), y: -113, radius: shedHalfWidth, hp: 110,
  })),
])

export function isPortSite(b: BuildingEntity): boolean {
  return b.templateId === fuelTank || b.templateId === warehouse
}

export function onPortSite(b: BuildingEntity, x: number, y: number): boolean {
  const dx = x - b.pos.x, dy = y - b.pos.y
  return b.templateId === fuelTank
    ? dx * dx + dy * dy <= tankRadius * tankRadius
    : Math.abs(dx) <= shedHalfWidth && Math.abs(dy) <= shedHalfDepth
}
