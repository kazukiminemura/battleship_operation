import { HAYATE_HULL, HAYATE_WEAPONS } from '../game/data/hayate'
import type { ShipDesignerPreviewConfig } from '../game/rendering/three-ship-designer-renderer'
import { ShipModelPreview } from './Ship3DPreview'
import type { PrepResult } from './types'
import './HayateDock.css'

// Ship geometry includes the fixed battery. Do not add editable gun meshes.
const preview: ShipDesignerPreviewConfig = {
  hull: HAYATE_HULL, weapons: [], towerMount: { x: 0, y: 0 }, armorBonus: 0,
}

interface Props {
  onBack: () => void
  onConfirm?: (result: PrepResult) => void
}

export function HayateDock({ onBack, onConfirm }: Props) {
  return (
    <div className="sd-root sd-hayate">
      <header className="sd-header">
        <button type="button" className="sd-btn" onClick={onBack}>設計に戻る</button>
        <strong>{HAYATE_HULL.name}</strong>
        {onConfirm && <button type="button" className="sd-btn sd-btn-deploy" onClick={() => onConfirm({
          templateId: HAYATE_HULL.templateId, shipType: HAYATE_HULL.shipType,
          loadout: HAYATE_WEAPONS, armorBonus: preview.armorBonus, towerMount: preview.towerMount,
        })}>出撃</button>}
      </header>
      <ShipModelPreview config={preview} subtitle="固定装備" />
      <footer>
        <strong>固定装備</strong>
        {HAYATE_WEAPONS.map((weapon, slot) => (
          <span key={weapon.id}><kbd>{slot + 1}</kbd> {weapon.name}　残弾 {weapon.ammo}</span>
        ))}
        <p>数字キーか兵装欄で選択し、狙う位置をクリックまたはタップして発射</p>
      </footer>
    </div>
  )
}
