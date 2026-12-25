export const bores = [
  [100, 127], [140], [152, 155], [203, 254], [280], [305, 356],
  [381, 406, 410], [432, 457, 460], [508], [560, 610], [800], [1000],
]
export const lengths = [30, 35, 40, 45, 50, 55, 60, 65, 70]

const originalIds: Record<string, string> = {
  '508mm.l65': '508mm.long', '610mm.l60': '610mm.long', '800mm.l60': '800mm.super',
}

export function gunSizes() {
  return bores.flatMap((sizes, bore) => sizes.flatMap(mm =>
    lengths.flatMap((length, step) => {
      // The 70-caliber profile is available through 25.4 cm only.
      if (mm > 254 && length === 70) return []
      const key = mm + 'mm.l' + length
      const original = originalIds[key]
      return [{ mm, length, bore, step, key: original ?? key, original: !!original }]
    })))
}
