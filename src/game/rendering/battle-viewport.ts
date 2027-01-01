// Keep the full chart and closest view accessible around the tactical 1× view.
export const minCombatZoom = .01
export const maxCombatZoom = 4
const combatZoomSteps = [minCombatZoom, .02, .04, .06, .1, .15, .2, .25, .3, .4, .5, .6, .7, .8, .9, 1, 1.1, 1.2, 1.5, 2, 3, maxCombatZoom]
const zoomOutSteps = [...combatZoomSteps].reverse()

export function nextCombatZoom(current: number, direction: 1 | -1) {
  return direction === 1
    ? combatZoomSteps.find(step => step > current) ?? maxCombatZoom
    : zoomOutSteps.find(step => step < current) ?? minCombatZoom
}

/** Logical HUD pixels. Keep the battlefield canvas at native resolution. */
export function hudLayout({ width, height }: { width: number; height: number }) {
  const scale = Math.max(1, Math.min(width / 1600, height / 900, 3))
  return { width: width / scale, height: height / scale, scale }
}

export function screenRegion<T extends { x: number; y: number; w: number; h: number }>(r: T, scale: number): T {
  return scale === 1 ? r : { ...r, x: r.x * scale, y: r.y * scale, w: r.w * scale, h: r.h * scale }
}

/** CSS pixels shared by the camera, fog clip and touch controls. */
export function battleViewport(width: number, height: number) {
  const { scale } = hudLayout({ width, height })
  const compact = width < 1000 || height < 500
  // Ten 44px controls plus gutters fit on small landscape phones.
  const stacked = width < 520 || (width < 620 && height >= 500)
  return {
    compact, stacked,
    top: compact ? 52 : 134 * scale,
    bottom: compact ? (stacked ? 106 : 56) : 32 * scale,
    // Leave room for zoom, the bridge menu with smoke status, and both gutters.
    radar: Math.min(height < 360 ? 76 : height < 500 ? 94 : 114, Math.max(76, width - 244)),
  }
}
