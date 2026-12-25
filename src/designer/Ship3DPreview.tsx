import { mountFlagship } from '../game/rendering/port-flagship'
import { useEffect, useMemo, useRef } from 'react'
import { ThreeShipDesignerRenderer, type ShipDesignerPreviewConfig } from '../game/rendering/three-ship-designer-renderer'
import { hullMetres } from '../game/data/ship-dimensions'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import type { HLGDesign } from './hlg-system'
import { designLayoutFromHLG, towerMountFromHLG } from './hlg-system'

interface Props {
  hull: HullCatalogEntry
  design: HLGDesign
  refits?: readonly string[]
  armorBonus: number
  inPort?: boolean
}

export function Ship3DPreview({ hull, design, armorBonus, refits, inPort }: Props) {
  const config = useMemo<ShipDesignerPreviewConfig>(() => ({
    hull,
    ...designLayoutFromHLG(hull, design),
    towerMount: towerMountFromHLG(hull, design),
    armorBonus, refits,
  }), [armorBonus, design, hull, refits])

  if (inPort) return <PortPreview config={config} />
  return <ShipModelPreview config={config} subtitle="自由配置反映" />
}

function PortPreview({ config }: { config: ShipDesignerPreviewConfig }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (host.current) return mountFlagship(host.current, config)
  }, [config])
  return <div className="port-flagship" ref={host} role="img" aria-label={`旗艦 ${config.hull.name}`} />
}

export function ShipModelPreview({ config, subtitle }: { config: ShipDesignerPreviewConfig; subtitle: string }) {
  const { hull } = config
  const size = hull.templateId === 'hull.bb.yukimura' ? undefined : hullMetres(hull.templateId, hull.shipType)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const rendererRef = useRef<ThreeShipDesignerRenderer | null>(null)

  useEffect(() => {
    const renderer = new ThreeShipDesignerRenderer()
    rendererRef.current = renderer

    let frame = 0
    const renderLoop = () => {
      const host = hostRef.current
      if (host) renderer.setViewportFromElement(host)
      renderer.update()
      frame = window.requestAnimationFrame(renderLoop)
    }
    frame = window.requestAnimationFrame(renderLoop)

    return () => {
      window.cancelAnimationFrame(frame)
      renderer.dispose()
      rendererRef.current = null
    }
  }, [])

  useEffect(() => {
    const host = hostRef.current
    const renderer = rendererRef.current
    if (!host || !renderer) return
    renderer.setViewportFromElement(host)
    renderer.show(config)
  }, [config])

  return (
    <section className="sd-3d-preview">
      <div className="sd-3d-preview-header">
        <div>
          <div className="sd-3d-preview-title">3D艦船プレビュー
            {size && `　全長 ${size.length} m ／ 全幅 ${size.beam} m ／ 喫水 ${size.draft} m`}
          </div>
          <div className="sd-3d-preview-subtitle">{hull.name} / {subtitle}</div>
        </div>
        <div className="sd-3d-preview-help">左ドラッグで回転 / 右ドラッグで移動 / ホイールでズーム / ダブルクリックでリセット</div>
      </div>
      <div ref={hostRef} className="sd-3d-preview-stage" />
    </section>
  )
}
