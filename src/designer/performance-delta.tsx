const signedDifference = new Intl.NumberFormat('ja-JP', {
  signDisplay: 'always', maximumFractionDigits: 2, useGrouping: false,
})

function change(value: number, previous?: number | null) {
  if (previous == null || value === previous) return
  return value > previous ? 'up' : 'down'
}

export const comparedNumber = (value: number, previous?: number | null, text = String(value), lowerIsBetter = false, upperDelta?: string) => {
  const direction = change(value, previous)
  const better = direction && ((direction === 'down') === lowerIsBetter)
  const delta = previous != null && direction && signedDifference.format(value - previous)
  return <b data-change={direction} data-better={better}>{text}{delta &&
    <i className="sd-refit-delta">({delta}{upperDelta && upperDelta !== delta && '〜' + upperDelta})</i>}</b>
}
export const comparedRange = (values: number[], previous?: number[]) => {
  const low = values[0]!
  const high = values[1]!
  if (previous && change(low, previous[0]) !== change(high, previous[1])) {
    return <>{comparedNumber(low, previous[0])}〜{comparedNumber(high, previous[1])}</>
  }
  const highDelta = previous && signedDifference.format(high - previous[1]!)
  return comparedNumber(low, previous?.[0], low === high ? String(low) : values.join('〜'), false, highDelta)
}
