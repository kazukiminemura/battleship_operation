/** The catalogue uses branch numbers 1–5. Zero keeps the original geometry. */
export function refitAppearance(ids: readonly string[] = []) {
  const variants = { frame: 0, forward: 0, aft: 0 }
  for (const id of ids) {
    const match = /^(frame|forward|aft)-([1-5])$/.exec(id)
    if (match) variants[match[1] as keyof typeof variants] = Number(match[2])
  }
  return variants
}
