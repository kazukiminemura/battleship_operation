import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { HLG_PART_BY_ID, hlgGridSpec, type HLGComponentInstance, type HLGDesign } from './hlg-system'
import { barrelsInterfere, gunClearance, bodiesInterfere } from './gun-clearance'

export function GunBarrelOverlay({ hull, design, selectedId, preview, previewValid }: {
  hull: HullCatalogEntry; design: HLGDesign; selectedId: string | null; preview?: HLGComponentInstance; previewValid: boolean
}) {
  const spec = hlgGridSpec(hull)
  // A move is already in the drawing design. Only a new placement needs appending.
  const components = preview && !design.components.includes(preview) ? [...design.components, preview] : design.components
  const items = components.flatMap(component => {
    const part = HLG_PART_BY_ID[component.partId]
    return part ? [{ component, part, clearance: gunClearance(component, part, hull, spec) }] : []
  })
  return <svg className="sd-barrel-overlay" viewBox={`0 0 ${spec.rows} ${spec.cols}`} preserveAspectRatio="none" aria-hidden="true">
    {items.map(({ component, part, clearance }, index) => {
      const blocked = items.some((other, j) => index !== j && (barrelsInterfere(clearance, other.clearance) || bodiesInterfere(clearance, other.clearance)))
      const color = component === preview ? 'currentColor' : blocked ? '#ff7272' : component.instanceId === selectedId ? '#fff5a4' : '#d7bf62'
      const showClearance = blocked || component.instanceId === selectedId || component === preview
      return <g key={component.instanceId} data-valid={component === preview ? previewValid : undefined} transform={`translate(${spec.rows} 0) scale(-1 1)`}>
        {showClearance && part.type && clearance.body && <rect x={clearance.body.y} y={clearance.body.x}
          width={clearance.body.l} height={clearance.body.w} fill={color} fillOpacity=".10" stroke={color} strokeWidth=".1" strokeDasharray=".4 .25" />}
        {showClearance && clearance.barrels.map(box => <rect key={`${box.x}/${box.y}`} x={box.y} y={box.x} width={box.l} height={box.w}
          fill={color} fillOpacity={showClearance ? .3 : .08} stroke={color} strokeWidth=".08" />)}
      </g>
    })}
  </svg>
}
