const radii = new Map([
  ['weapon.torpedo.depth', 180],
  ['weapon.torpedo.depth.ii', 240],
  ['weapon.torpedo.asw.depth', 210],
])

export function depthChargeRadius(id?: string): number {
  return id ? radii.get(id) ?? 0 : 0
}

export function isDepthCharge(id?: string): boolean {
  return depthChargeRadius(id) > 0
}

export function isSeabedBase(templateId?: string): boolean {
  return templateId === 'building.enemy.seabed'
}
