/** CSS pixels shared by the camera, fog clip and touch controls. */
export function battleViewport(width: number, height: number) {
  const compact = width < 1000 || height < 500
  const stacked = width < 620
  return {
    compact, stacked,
    top: compact ? 52 : 134,
    bottom: compact ? (stacked ? 106 : 56) : 32,
    radar: height < 360 ? 76 : height < 500 ? 94 : 114,
  }
}
