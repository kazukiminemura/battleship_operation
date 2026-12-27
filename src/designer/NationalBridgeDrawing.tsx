import type { BridgeShape, BridgeTier } from '../game/data/bridge-shape'

// The bow points right. Reserve a margin for the non-scaling outline at 38px.
const unit = 94
const coord = (value: number) => 50 + unit * value

const mastBase = {
  pole: 'M-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  tripod: 'M-6-8L6 0L-6 8Z',
  tower: 'M-8-5L-4-9H4L8-5V5L4 9H-4L-8 5Z',
  lattice: 'M-6-7H6V7H-6ZM-6-7L6 7M6-7L-6 7',
}

const aerial = {
  none: '',
  yard: 'M-9 0H9M-8 0L0-5L8 0',
  panel: 'M-8-4H8V3H-8ZM0-4V3',
  twin: 'M-12-4H-4V3H-12ZM4-4H12V3H4ZM-4 0H4',
  bedstead: 'M-12-4H12V4H-12ZM-6-4V4M6-4V4M-12 0H12',
}

function bridgeWing(tier: BridgeTier) {
  const length = unit * tier.wingLength
  const x = coord(tier.wingX)
  return { x, left: x - length / 2, right: x + length / 2, span: unit * tier.wingSpan / 2 }
}

// Clip each wing edge to the local deck, not the widest point of a rounded bow.
function deckEdge(tier: BridgeTier, x: number) {
  let edge = 0
  for (const [i, [a, b]] of tier.outline.entries()) {
    const [c, d] = tier.outline[(i + 1) % tier.outline.length]!
    if (a === c) continue
    const t = (x - coord(a)) / ((c - a) * unit)
    if (t >= 0 && t <= 1) edge = Math.max(edge, b + (d - b) * t)
  }
  return unit * edge
}

export function NationalBridgePlan({ shape }: { shape: BridgeShape }) {
  const { tiers, mast, mastX, radar, directorX, directorWidth } = shape
  const rounded = shape.country === 'us' || shape.country === 'de'
  const yard = shape.yardWidth * unit / 2
  const arm = directorWidth * unit / 2
  return <g fill="none" strokeLinejoin="round">
    {tiers.map((tier, i) => {
      // Keep the weather deck and roof readable between the projecting wings.
      const roof = i === tiers.length - 1
      if (i && !roof && !tier.wingSpan) return null
      const points = tier.outline.map(([x, y]) => `${coord(x)},${coord(y)}`).join(' ')
      const { x, left, right, span } = bridgeWing(tier)
      return <g key={i}>
        <polygon className={!i || roof ? 'sd-fitting-outline' : 'sd-drawing-detail'} points={points} />
        {span > 0 && [-1, 1].map(side =>
          <g key={side} transform={`translate(0 50) scale(1 ${side})`}>
            <path className="sd-fitting-outline" d={`M${left} ${deckEdge(tier, left)}V${span}H${right}V${deckEdge(tier, right)}`} />
            <circle cx={x} cy={span - 4} r="3" />
          </g>)}
      </g>
    })}
    <g transform={`translate(${coord(mastX)} 50)`}>
      <path d={mastBase[mast]} />
      <path d={`M0 ${-yard}V${yard}M-3 ${-yard}h6M-3 ${yard}h6`} />
      {radar !== 'none' && <path className="sd-drawing-detail" d={aerial[radar]} transform="rotate(90)" />}
    </g>
    <g transform={`translate(${coord(directorX)} 50)`}>
      <path d={`M-3 -8V${-arm}H3V-8M-3 8V${arm}H3V8`} />
      <rect x="-8" y="-8" width="16" height="16" rx={rounded ? 8 : 2} />
      <path className="sd-drawing-detail" d={`M-3 ${3 - arm}h6M-3 ${arm - 3}h6M3 -4v8`} />
    </g>
  </g>
}

export function NationalBridgeElevation({ shape }: { shape: BridgeShape }) {
  const { tiers, mast, mastX, radar, openBridge } = shape
  const y = (height: number) => 97 - height * 84 * shape.height
  const decks = tiers.map(tier => {
    const xs = tier.outline.map(([x]) => coord(x))
    return { ...tier, left: Math.min(...xs), right: Math.max(...xs) }
  })
  const roof = decks[decks.length - 1]!.top
  const mastAt = coord(mastX)
  const yard = y(.835)
  // Legs meet the first roof directly below them, even on overhanging decks.
  const support = (dx: number) => decks.reduce((base, deck) =>
    deck.left <= mastAt + dx && mastAt + dx <= deck.right ? y(deck.top) : base, y(0))
  const foot = Math.max(-.103 * unit, 3 - mastAt)
  const yardTip = shape.yardWidth * 14
  const head = y(roof + (openBridge ? .103 : .081))
  const round = shape.country === 'us' || shape.country === 'de'
  return <g fill="none" strokeLinejoin="round" strokeLinecap="round">
    {decks.map((tier, i) => {
      const { left, right, bottom, top, windows } = tier
      const width = right - left
      const h = y(bottom) - y(top)
      const wing = bridgeWing(tier)
      const count = Math.max(2, Math.floor(width / 9))
      return <g key={i} transform={`translate(0 ${y(top)})`}>
        <rect className="sd-fitting-outline" x={left} width={width} height={h} />
        {h > 6 && Array.from({ length: count }, (_, j) => {
          const x = right - 4 - j * 7
          if (wing.span && x > wing.left && x < wing.right + 3) return null
          return <path key={j} d={`M${x} ${h * .42}h${windows ? -3.5 : -.6}`} />
        })}
        {wing.span > 0 && <>
          <path d={`M${wing.left} 0v-3H${wing.right}v3M${wing.left} 0L${wing.x} ${h}L${wing.right} 0`} />
          <path className="sd-drawing-detail" d={`M${wing.x - 3} -3v-3h6v3`} />
        </>}
        {openBridge && i === decks.length - 1 && <path d={`M${left} 0v-3H${right}v3`} />}
      </g>
    })}
    <g transform={`translate(${coord(shape.directorX)} ${head})`}>
      <rect x="-8" y="-3" width="16" height="6" rx={round ? 3 : 0} />
      <path d={`M-5 3V${y(roof) - head}M5 3V${y(roof) - head}M3 -2V2`} />
    </g>
    <g transform={`translate(${mastAt} 0)`}>
      <path className="sd-fitting-outline" d={`M0 ${y(1)}V${mast === 'tower' ? yard : support(0)}M${-yardTip} ${yard}H${yardTip}`} />
      {mast === 'tower' && <path d={`M-11 ${support(-11)}L-6 ${yard + 4}H6L11 ${support(11)}M-8 ${yard}v4H8v-4Z`} />}
      {(mast === 'tripod' || mast === 'lattice') && <path d={`M${foot} ${support(foot)}L0 ${yard}M-7 ${yard + 3}h14`} />}
      {mast === 'lattice' && <path className="sd-drawing-detail" d={`M${foot / 2} ${(support(foot) + yard) / 2}L0 ${support(0)}M0 ${yard + 6}L${foot} ${support(foot)}`} />}
      {radar !== 'none' && <path d={aerial[radar]} transform={`translate(0 ${y(radar === 'yard' ? .913 : .944)})`} />}
    </g>
  </g>
}
