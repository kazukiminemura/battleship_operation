// Maximum surface ranges in metres. See docs/main-gun-ranges.md for loads,
// elevation limits, sources and the distinction between references and estimates.
type Reference = readonly [length: number, metres: number]
const references: Partial<Record<number, readonly Reference[]>> = {
  100: [[45, 15900], [55, 17260], [65, 19500]],
  127: [[40, 14800], [50, 18380]],
  140: [[50, 20574]],
  152: [[45, 19660], [50, 23300], [55, 25740]],
  155: [[60, 27400]],
  203: [[50, 29400]],
  254: [[45, 20486]],
  280: [[52, 36475]], // German nominal 28 cm, actual bore 283 mm
  305: [[50, 33626]],
  356: [[45, 35450]],
  381: [[42, 29260], [50, 42260]],
  406: [[45, 33741], [50, 38720]],
  410: [[45, 38725]],
  457: [[40, 33740]],
  460: [[45, 42030]],
}

function estimate(points: readonly Reference[], length: number) {
  let [previous, range] = points[0]!
  for (const [next, metres] of points.slice(1)) {
    if (length < previous) break
    if (length <= next) return range + (metres - range) * (length - previous) / (next - previous)
    previous = next
    range = metres
  }
  // Outside the sampled lengths, use a modest game progression per five calibres.
  return range * (1 + (length - previous) / 120)
}

export function mainGunRange(mm: number, length: number, shell = 'AP') {
  let metres: number
  const points = references[mm]
  if (mm === 406 && length === 45 && shell === 'HE') {
    metres = 36741
  } else if (points) {
    metres = estimate(points, length)
  } else if (mm === 432) {
    const lower = estimate(references[410]!, length)
    metres = lower + (estimate(references[460]!, length) - lower) * (432 - 410) / (460 - 410)
  } else {
    // Fictional super-heavy designs gain range more slowly than bore size.
    metres = estimate(references[460]!, length) * (mm / 460) ** .35
  }
  return Math.round(metres)
}
