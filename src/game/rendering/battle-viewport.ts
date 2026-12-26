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
  const stacked = width < 620
  return {
    compact, stacked,
    top: compact ? 52 : 134 * scale,
    bottom: compact ? (stacked ? 106 : 56) : 32 * scale,
    // Leave room for zoom, the bridge menu with smoke status, and both gutters.
    radar: Math.min(height < 360 ? 76 : height < 500 ? 94 : 114, Math.max(76, width - 234)),
  }
}
