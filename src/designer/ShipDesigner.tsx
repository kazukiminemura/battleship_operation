import { aviationArea, layoutIssue, preparePlacement, auxiliaryConflict } from './hlg-placement'
import { gallerySection } from '../game/data/yamato-aa'
import { fitsHullClass, galleryOptions } from './hlg-parts'
import { armamentQuote, buyArmaments } from './armament-cost'
import {
  placementTargets,
  previewDesignMove,
  COPY_PREVIEW_ID,
  type ComponentMovePreview,
} from './design-preview'
import { drawingFrame, refitDrawing } from './drawing-frame'
import { VitalPartBadge } from './VitalPartGuide'
import { adjustGunHeights } from './adjust-gun-heights'
import { gunObstructions } from './gun-obstructions'
import { GUN_MOUNT_HEIGHTS, isGunMount, normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { CaliberPicker } from './CaliberPicker'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Ship3DPreview } from './Ship3DPreview'
import { availableHulls, canUseHull } from '../game/campaign/hull-research'
import { HomePort } from './HomePort'
import { PortGuide, usePortGuide } from './PortGuide'
import { StationNav, type Destination } from './StationNav'
import { DesignSaves } from './DesignSaves'
import { ArmamentStockroom } from './ArmamentStockroom'
import { CampaignPanel } from './CampaignPanel'
import { designResearchLocks, neededResearch } from './equipment-access'
import { isStarterPart } from './equipment-catalog'
import { initialProgress, type CampaignProgress } from '../game/campaign/progress'
import { WeightGauge } from './WeightGauge'
import { ShipBlueprint, PartSymbol } from './ShipBlueprint'
import { footprintLabel } from './PartDrawing'
import { useDesignHistory } from './design-history'
import {
  designerLayerForPart,
  makePlacementComponents,
  mirroredPlacementCell,
  mirroredRotation,
  mirrorWeaponEdit,
  oppositeWeapon,
} from './design-placement'
import {
  calcStats,
  enlargeDesign,
  createDesignForHull,
  createDesignFromPrepResult,
  type DesignSaveSlot,
  designToLoadout,
  designTowerMount,
  loadDesignerState,
  savedHullIndex,
} from './data'
import {
  HLG_PARTS,
  HLG_PART_BY_ID,
  blankDesign,
  canPlaceHLGPart,
  placementIssue,
  auxiliarySlots,
  MAX_AUX_SLOTS,
  equipAuxiliary,
  mountCount,
  slotBarrels,
  equipmentCategory,
  modelRestriction,
  cloneHLGDesign,
  componentRect,
  depthMount,
  turretRing,
  defaultHLGDesign,
  findNearestValidCell,
  hlgCellIsInsideHull,
  hlgCellZones,
  placementRotation,
  makeComponent,
  rotateFootprint,
  type HLGCell,
  type HLGComponentCategory,
  type HLGComponentInstance,
  type HLGDesign,
  type HLGPartDefinition,
  type HLGRotation,
  type ArmorDefenseKey,
} from './hlg-system'
import type { PlayerShipType } from '../game/data/masterdata'
import { systemRows } from './research-stats'
import { partRatings } from '../game/data/system-ratings'
import { MAX_WEAPON_SLOTS } from '../game/simulation/types'
import type { PrepResult } from './types'
import './ShipDesigner.css'
import './ShipWorkbench.css'
import './CompactWorkbench.css'
import { ShipPicker } from './ShipPicker'
import './LargeScreen.css'
import './DesignArea.css'
import { inDesignArea, isSharedDeckPart } from './design-area'
import { MachineryAdvice, PartShortcuts, QuickStatus, SpeedPreview } from './QuickDesign'
import type { QuickRole, QuickOutfitResult } from './quick-outfit'
import { usesNuclearOnly } from './funnel-stock'
import { EngineUpgradeDialog } from './EngineUpgradeDialog'
import { engineUpgrades } from './engine-refit'
import { fastMachinery } from './fast-machinery'
import { optimalOutfit, type OutfitMode } from './optimal-outfit'
import { type PaletteDragState, type PaletteDropState, HLGGrid } from './HLGGrid'
import {
  CATEGORY_LABEL,
  WEAPON_TYPE_LABEL,
  partSystemMeta,
  groupPaletteParts,
  normalizePartSearch,
  paletteKind,
  matchesPalette,
} from './part-palette'
import { HLGStatsPanel, ArmorPlanPanel, armorSelectValue, EngineBalancePanel } from './ShipStats'
import { GroupedLoadoutPanel, WeaponSlotStrip } from './LoadoutPanel'
import { adjustableMount, BarrelPicker, barrelLabel, refitName, ArmamentPrice, GunSpread, RefitDialog } from './WeaponRefit'
import { type WeaponSlotItem, availableSlot, weaponSlotItems, preferredCellForGroupedPart } from './weapon-slots'
import { componentAtCell, deckOccupancy, nextRotation } from './grid-selection'

interface Props {
  onPlaced?: () => void
  onRemoved?: () => void
  move: (destination: Destination, changeScreen: () => void) => void
  onClose?: () => void
  onConfirm?: (result: PrepResult) => void
  initialResult?: PrepResult | null
  startAtPort?: boolean
  stage?: number
  campaign?: CampaignProgress
  onCampaignChange?: (progress: CampaignProgress) => boolean
}

const outfitLabels: Record<OutfitMode, string> = {
  balanced: '均衡', mine: '機雷重視', gun: '主砲重視', aa: '対空重視', torpedo: '魚雷重視', basic: '基本配置',
}

const SHIP_OPTIONS = ['destroyer', 'cruiser', 'battleship'] as const

function PartRatings({ part }: { part: HLGPartDefinition }) {
  const rows = systemRows(partRatings(part.partId))
  return <span className="sd-part-ratings">{rows.map(row => `${row.label} ${row.bonus}`).join(' ／ ')}</span>
}

export function ShipDesigner({ move, onPlaced, onRemoved, onClose, onConfirm, initialResult = null, startAtPort = true, stage: initialStage = 1, campaign, onCampaignChange }: Props) {
  const [progress, setProgress] = useState(() => campaign ?? { ...initialProgress(), stage: initialStage, unlocked: initialStage })
  const [saveFailed, setSaveFailed] = useState(false)
  const changeCampaign = (next: CampaignProgress) => {
    const failed = onCampaignChange?.(next) === false
    setSaveFailed(failed)
    if (!failed || next.escortStock === progress.escortStock) setProgress(next)
  }
  // Replaying an earlier stage keeps all earned hulls and the current design.
  const [initialHull] = useState(() => {
    const options = SHIP_OPTIONS.flatMap(type => availableHulls(progress, type))
    return options.find(h => h.templateId === initialResult?.templateId && h.shipType === initialResult.shipType)
      ?? options[savedHullIndex(options, 1)] ?? options[0]!
  })
  const initialShipType = initialHull.shipType
  const [initialDesign] = useState(() => {
    const canResume = initialHull.templateId === initialResult?.templateId && initialResult.shipType === initialShipType
    const saved = canResume ? createDesignFromPrepResult(initialResult) : loadDesignerState(initialHull, 1, progress).design
    return createDesignForHull(initialHull, saved)
  })

  const [step, setStep] = useState<Destination>(startAtPort ? 'port' : 'design')
  const previousStep = useRef(step)
  useLayoutEffect(() => {
    const from = previousStep.current
    previousStep.current = step
    if (from === step) return
    if (step === 'port') document.querySelector<HTMLElement>(`.home-port [data-panel="${from}"]`)?.focus()
    else document.getElementById('sd-station-title')?.focus()
  }, [step])

  const [shipType, setShipType] = useState<PlayerShipType>(initialShipType)
  const hullDrafts = useRef(new Map<string, { design: HLGDesign; mode?: OutfitMode }>())
  const { design, mode: outfitMode, setDesign, resetDesign, undo, redo, canUndo, canRedo } = useDesignHistory(initialDesign)
  const [sideTab, setSideTab] = useState<'quick' | 'add' | 'parts' | 'loadout' | 'stats' | 'armor'>('quick')
  const quick = sideTab === 'quick'
  const [notice, setNotice] = useState('')

  const [partSearch, setPartSearch] = useState('')
  const [movePreview, setMovePreview] = useState<ComponentMovePreview | null>(null)
  const [ctrlCopyMode, setCtrlCopyMode] = useState(false)
  const [drawingView, setDrawingView] = useState<'plan' | 'dock'>('plan')
  const [expandPlan, setExpandPlan] = useState(false)
  const expanded = drawingView === 'plan' && expandPlan
  const [machinery, setMachinery] = useState(false)
  const [mirrorPlacement, setMirrorPlacement] = useState(true)
  const [placeWithAA, setPlaceWithAA] = useState(false)
  const [placementHeight, setPlacementHeight] = useState(0)
  const [sideLayer, setSideLayer] = useState<SVGGElement | null>(null)
  const [placement, setPlacement] = useState<{ partId: string; copyRotation?: HLGRotation; copyOnce?: boolean } | null>(null)
  const selectedPartId = placement?.partId ?? null
  const copyRotation = placement?.copyRotation
  const copying = copyRotation !== undefined
  const copyLabel = placement?.copyOnce ? 'コピー' : '連続コピー'
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null)
  const [selectedWeaponSlot, setSelectedWeaponSlot] = useState<number | null>(null)
  const [partFilter, setPartFilter] = useState<HLGComponentCategory | 'all'>('all')
  const [collapsedFamilies, setCollapsedFamilies] = useState(() => {
    const collapsed = new Set(HLG_PARTS.flatMap(part =>
      part.weaponFamily && !Object.values(WEAPON_TYPE_LABEL).includes(part.weaponFamily) ? [part.weaponFamily] : []))
    for (const part of HLG_PARTS) {
      if (part.weaponFamily && isStarterPart(part.partId, shipType)) collapsed.delete(part.weaponFamily)
    }
    return collapsed
  })
  const [collapsedResults, setCollapsedResults] = useState<Set<string>>(() => new Set())
  const [paletteDrag, setPaletteDrag] = useState<PaletteDragState | null>(null)
  const [paletteDrop, setPaletteDrop] = useState<PaletteDropState | null>(null)
  const draggingPartId = paletteDrag?.partId
  const paletteDropIdRef = useRef(0)
  const [saveSlot, setSaveSlot] = useState<DesignSaveSlot>(initialResult?.saveSlot ?? 1)
  const deployRequest = useRef<(() => void) | null>(null)

  const shipChoices = useMemo(() => SHIP_OPTIONS.map(type => ({
    type, hulls: availableHulls(progress, type),
  })), [progress])
  const hulls = shipChoices.find(option => option.type === shipType)!.hulls
  const hull = hulls.find(h => h.templateId === design.hullTemplateId) ?? hulls[0]!
  const standard = useMemo(() => defaultHLGDesign(hull), [hull])
  const quote = useMemo(() => armamentQuote(design, standard, progress.armaments), [design, standard, progress.armaments])
  const { stats, lockedSlot } = useMemo(() => {
    const base = calcStats(design, hull)
    const locked = designResearchLocks(design, progress, standard).map(({ id, requirement }) => ({
      id, message: `${HLG_PART_BY_ID[id]?.name}は「${requirement}」で解禁`,
    }))
    const first = locked[0]
    if (!first) return { stats: base, lockedSlot: undefined }
    return {
      stats: { ...base, canDeploy: false, warnings: [...locked.map(item => item.message), ...base.warnings] },
      lockedSlot: design.components.find(item => item.partId === first.id)?.weaponSlot,
    }
  }, [design, hull, progress, standard])
  const query = normalizePartSearch(partSearch)
  const collapsedPaletteGroups = query ? collapsedResults : collapsedFamilies
  const { availableParts, baseParts, aaByBase } = useMemo(() => {
    const available = (part: HLGPartDefinition) =>
      fitsHullClass(part, hull) && !neededResearch(part.partId, hull.shipType, progress)
    const baseParts = HLG_PARTS.filter(available)
    const armed = galleryOptions.filter(available)
    const aaByBase = new Map(armed.map(part => [part.partId.slice(0, -3), part]))
    return { availableParts: baseParts.concat(armed), baseParts, aaByBase }
  }, [hull, progress])
  const canMirror = useCallback((component: HLGComponentInstance) => {
    const part = HLG_PART_BY_ID[component.partId]
    return !!part?.type && availableParts.includes(part)
  }, [availableParts])
  const mirrorMove = useCallback((source: HLGComponentInstance, cell: HLGCell) =>
    mirrorPlacement && (!!oppositeWeapon(hull, design, source) ||
      (canMirror(source) && source.cell.c !== cell.c)),
  [mirrorPlacement, canMirror, hull, design])
  const { spec, sideHeight, planHeight } = useMemo(() => drawingFrame(hull), [hull])
  const drawingDesign = useMemo(() => {
    if (movePreview && !movePreview.copying) {
      const source = design.components.find(c => c.instanceId === movePreview.instanceId)
      if (source && mirrorMove(source, movePreview.cell)) {
        return mirrorWeaponEdit(hull, design, source, movePreview.cell, true).design
      }
    }
    return previewDesignMove(design, movePreview, spec)
  }, [design, movePreview, hull, spec, mirrorMove])
  const refitLines = useMemo(() => refitDrawing(hull, drawingDesign, progress.refits), [hull, drawingDesign, progress.refits])
  const blocked = useMemo(() => gunObstructions(hull, drawingDesign), [hull, drawingDesign])
  const blockedIds = [...blocked.keys()]
  const activeId = movePreview?.copying ? COPY_PREVIEW_ID : selectedComponentId
  const blockedIndex = blockedIds.indexOf(activeId ?? '')
  const obstruction = blocked.get(blockedIds[Math.max(0, blockedIndex)] ?? '')
  const areaParts = useMemo(() => {
    const parts = baseParts.filter(part => inDesignArea(part.category, machinery))
    return placeWithAA ? parts.map(part => aaByBase.get(part.partId) ?? part) : parts
  }, [baseParts, machinery, placeWithAA, aaByBase])
  const visibleParts = useMemo(
    () => areaParts.filter(part => matchesPalette(part, partFilter, query)),
    [areaParts, partFilter, query],
  )
  const lockedMatch = query && !visibleParts.length && HLG_PARTS.find(part =>
    inDesignArea(part.category, machinery) && fitsHullClass(part, hull) && matchesPalette(part, partFilter, query))
  const auxiliaryOnly = partFilter === 'aux' || (visibleParts.length > 0 && visibleParts.every(part => part.category === 'aux'))
  const paletteGroups = useMemo(() => groupPaletteParts(visibleParts), [visibleParts])
  const selectedPart = selectedPartId ? HLG_PART_BY_ID[selectedPartId] : undefined
  const placementPart = draggingPartId ? HLG_PART_BY_ID[draggingPartId] ?? selectedPart : selectedPart
  const { centerC, topR, cols } = spec
  const placedParts = useMemo(() => design.components.filter(item => item.category !== 'aux' && inDesignArea(item.category, machinery))
    .sort((a, b) => a.cell.r - b.cell.r || a.cell.c - b.cell.c), [design.components, machinery])
  const selectedComponent = design.components.find(component => component.instanceId === selectedComponentId) ?? null
  // The engine view switches to the deck for both shared structures.
  const areaCategory = placementPart?.category ?? selectedComponent?.category ?? partFilter
  const layer = machinery && !isSharedDeckPart(areaCategory) ? 'internal' : 'deck'
  const selectedDefinition = selectedComponent && HLG_PART_BY_ID[selectedComponent.partId]
  const activePart = placementPart ?? selectedDefinition
  const weaponSlots = useMemo(() => weaponSlotItems(design), [design])
  const selectedPlacementSlot = placementPart?.type ? selectedWeaponSlot ?? availableSlot(weaponSlots, placementPart) : null
  const sidePlacement = placementPart && placementPart.category !== 'aux' ? {
    instanceId: 'side-preview', partId: placementPart.partId, category: placementPart.category,
    cell: { c: centerC, r: topR }, rotation: copyRotation ?? placementPart.fixedRotation ?? 0,
    mountHeight: placementHeight, barrels: slotBarrels(design, placementPart, selectedPlacementSlot ?? undefined),
  } satisfies HLGComponentInstance : undefined
  const ctrlTarget = ctrlCopyMode && selectedComponent && !placementPart && !movePreview?.copying
    ? selectedComponent : null
  const movePreviewCopy = !!movePreview?.copying || !!ctrlTarget
  const aimTarget = selectedDefinition?.type && !depthMount(selectedDefinition) ? selectedComponent
    : obstruction && design.components.find(item => item.instanceId === obstruction.gun.component.instanceId)
  const aimPart = aimTarget && HLG_PART_BY_ID[aimTarget.partId]
  const aimHeight = normalizedMountHeight(aimTarget?.mountHeight)
  const partner = selectedComponent && oppositeWeapon(hull, design, selectedComponent)
  const selectedMate = mirrorPlacement && !movePreviewCopy && !placementPart ? partner : null
  const mateId = selectedMate?.instanceId
  const placementRestriction = placementPart && modelRestriction(design, placementPart)
  // A history edit changes the design identity. Keep only recent selections on this layout.
  const placementCache = useMemo(() => new Map<string, Set<number>>(), [hull, design])
  // Pointer movement changes the ghost, not the set of legal cells.
  const legalCells = useMemo(() => {
    const valid = new Set<number>()
    const source = placementPart ? null : selectedComponent
    const part = activePart
    if (!part || placementRestriction || part.category === 'aux' || (!source && part.type && selectedPlacementSlot == null)) return valid
    const key = JSON.stringify([part.partId, source?.instanceId, mateId, movePreviewCopy, selectedPlacementSlot, placementHeight, copyRotation])
    const cached = placementCache.get(key)
    if (cached) return cached
    const base = source && !movePreviewCopy
      ? { ...design, components: design.components.filter(item => item !== source && item !== selectedMate) }
      : design
    const slot = source ? source.weaponSlot : selectedPlacementSlot ?? undefined
    const height = source ? source.mountHeight : placementHeight
    const barrels = source?.barrels ?? slotBarrels(design, part, slot)
    const mirror = selectedMate ? (rotation: HLGRotation) => mirroredRotation(part, rotation) : undefined
    const accepts = preparePlacement(hull, base, part, slot, height, barrels, !movePreviewCopy && source?.factoryGallery, mirror)
    for (let r = 0; r < spec.rows; r++) {
      for (let c = 0; c < spec.cols; c++) {
        const cell = { c, r }
        if (!hlgCellIsInsideHull(hull, cell)) continue
        const rotation = placementRotation(spec, part, cell, source?.rotation ?? copyRotation)
        // An unmoved pair retains its manually set facing, even on a cell that normally auto-rotates.
        if (selectedMate && source && cell.r === source.cell.r && cell.c === source.cell.c && rotation !== source.rotation) {
          if (!canPlaceHLGPart(hull, base, part, cell, rotation, slot, height, barrels, source.factoryGallery) ||
            mirrorWeaponEdit(hull, design, source, cell, true).status === 'blocked') continue
        } else if (!accepts(cell, rotation)) continue
        valid.add(r * spec.cols + c)
      }
    }
    if (placementCache.size >= 8) placementCache.delete(placementCache.keys().next().value!)
    placementCache.set(key, valid)
    return valid
  }, [hull, design, placementPart, placementRestriction, selectedComponent, activePart, spec, selectedPlacementSlot, placementHeight, selectedMate, movePreviewCopy, copyRotation, mateId, placementCache])

  // Empty space is only a visual guide. Snapping always uses the selected part's legal cells.
  const vacantCells = useMemo(() => {
    if (!machinery && activePart) return
    if (machinery && activePart && isSharedDeckPart(activePart.category)) {
      // Tubes and barrels can extend past the occupied deck cells.
      const rotation = placementRotation(spec, activePart, { c: spec.centerC, r: 0 }, selectedComponent?.rotation ?? copyRotation)
      return new Set(placementTargets(legalCells, spec.cols, rotateFootprint(activePart.footprint, rotation)).keys())
    }
    const reserved = machinery ? undefined : aviationArea(hull, spec)
    const free = new Set<number>()
    for (let r = 0; r < spec.rows; r++) {
      if (machinery && !hlgCellZones(hull, { c: spec.centerC, r }).includes('mid')) continue
      for (let c = 0; c < spec.cols; c++) {
        if (hlgCellIsInsideHull(hull, { c, r }, machinery) && !reserved?.(c, r, 1, 1)) free.add(r * spec.cols + c)
      }
    }
    for (const component of design.components) {
      if ((component === selectedComponent || component === selectedMate) && !movePreviewCopy) continue
      const part = HLG_PART_BY_ID[component.partId]
      if (!part || part.category === 'aux') continue
      const occupied = []
      if (designerLayerForPart(part) === layer) {
        if (machinery) occupied.push(componentRect(component, part))
        else occupied.push(...deckOccupancy(component, part, hull))
      } else if (layer === 'internal') {
        const ring = turretRing(component, part)
        if (ring) occupied.push(ring)
      }
      for (const rect of occupied) {
        const endRow = Math.min(spec.rows, rect.top + rect.h)
        const endCol = Math.min(spec.cols, rect.left + rect.w)
        for (let r = Math.max(0, Math.floor(rect.top)); r < endRow; r++) {
          for (let c = Math.max(0, Math.floor(rect.left)); c < endCol; c++) {
            free.delete(r * spec.cols + c)
          }
        }
      }
    }
    return free
  }, [activePart, spec, selectedComponent, selectedMate, movePreviewCopy, hull, design, layer, machinery, legalCells, copyRotation])
  const centreTrack = legalCells.size > 0 && Array.from(legalCells).every(index => index % cols === centerC)
  const placementHint = !selectedPart ? '' : placementRestriction ? placementRestriction
    : legalCells.size && copying ? `${copyLabel}中　緑のマスをクリック`
    : legalCells.size && depthMount(selectedPart) === 'stern' ? '投射方向に障害物のない艦尾に配置'
    : legalCells.size && depthMount(selectedPart) === 'rocket' ? '投射方向に障害物のない艦首・舷側に配置'
    : centreTrack ? '中心線に吸着して連続配置'
    : legalCells.size ? (selectedPart.type ? '緑のマスに連続配置' : '枠が緑の区画に収まる位置に配置')
    : selectedPart.category === 'bridge' ? '空きなし。搭載中の艦橋を選んで換装できます'
    : selectedPart.type && selectedPlacementSlot == null ? '兵装枠が満杯です'
    : stats.totalWeight + selectedPart.weight > stats.maxWeight ? '重量超過。軽い部品を選択'
    : isGunMount(selectedPart.type) ? '空きなし。砲台高を変更' : '空きなし。別の部品を選択'
  const togglePaletteGroup = (label: string) => {
    const setCollapsedPaletteGroups = query ? setCollapsedResults : setCollapsedFamilies
    setCollapsedPaletteGroups(current => {
      const next = new Set(current)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  useEffect(() => {
    if (!draggingPartId) return
    let frame = 0
    let x = 0, y = 0
    const handlePointerMove = (event: PointerEvent) => {
      x = event.clientX
      y = event.clientY
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        setPaletteDrag(current => current && (current.x !== x || current.y !== y) ? { ...current, x, y } : current)
      })
    }
    const finishPaletteDrag = (event: PointerEvent) => {
      if (event.type === 'pointerup') {
        setPaletteDrop({ partId: draggingPartId, x: event.clientX, y: event.clientY, id: ++paletteDropIdRef.current })
      }
      setPaletteDrag(null)
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', finishPaletteDrag, { once: true })
    window.addEventListener('pointercancel', finishPaletteDrag, { once: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', finishPaletteDrag)
      window.removeEventListener('pointercancel', finishPaletteDrag)
    }
  }, [draggingPartId])

  const selectComponent = useCallback((instanceId: string | null) => {
    setMovePreview(null)
    setNotice('')
    setSelectedComponentId(instanceId)
    setPlacement(null)
    const component = instanceId ? design.components.find(item => item.instanceId === instanceId) : null
    setSelectedWeaponSlot(component?.weaponSlot ?? null)
  }, [design.components])

  const clearSelection = useCallback(() => selectComponent(null), [selectComponent])

  const replaceDesign = useCallback((next: HLGDesign, clearHistory = false, mode?: OutfitMode) => {
    clearSelection()
    if (clearHistory) resetDesign(next, mode)
    else setDesign(next, mode)
  }, [clearSelection, resetDesign, setDesign])

  const changeMode = (tab: typeof sideTab) => {
    clearSelection()
    setSideTab(tab)
    if (tab === 'parts' || tab === 'quick') {
      setPartSearch('')
      setPartFilter('all')
    }
  }

  const switchArea = (engine: boolean) => {
    changeMode(quick || sideTab === 'add' ? sideTab : 'parts')
    if (selectedComponent && isSharedDeckPart(selectedComponent.category)) selectComponent(selectedComponent.instanceId)
    setMachinery(engine)
    if (drawingView === 'dock') setDrawingView('plan')
    setPlacementHeight(0)
  }

  const outfitTurn = useRef(0)
  const autoOutfit = () => {
    if (machinery) {
      const next = fastMachinery(hull, design, availableParts)
      if (!next || next === design) clearSelection()
      if (!next) {
        setNotice('機関を配置できません。空きスペースと重量、開発状況を確認してください。')
        return
      }
      if (next === design) {
        setNotice(`現在の機関を維持します（${stats.speed.toFixed(1)} kt）`)
        return
      }
      onPlaced?.()
      replaceDesign(next, false, outfitMode)
      setDrawingView('plan')
      const engines = new Set(next.components.filter(c => c.category === 'boiler' || c.category === 'turbine')
        .map(c => HLG_PART_BY_ID[c.partId]!.name))
      setNotice(`おまかせ配置完了（${[...engines].join('＋')}） ${stats.speed.toFixed(1)} → ${calcStats(next, hull).speed.toFixed(1)} kt`)
      return
    }
    const result = optimalOutfit(hull, design, availableParts, outfitTurn.current)
    if (!result) {
      setNotice('配置できませんでした。装甲と補助兵装の重量・配置・開発状況を確認してください。')
      return
    }
    const { design: next, mode } = result
    outfitTurn.current++
    onPlaced?.()
    replaceDesign(next, false, mode)
    setDrawingView('plan')
    setMachinery(false)
    const after = calcStats(next, hull)
    const auxCount = auxiliarySlots(next).filter(Boolean).length
    setNotice(`おまかせ配置完了（${outfitLabels[mode]}） 補助兵装 ${auxCount}基 ／ 火力 ${after.totalFirepower} ／ 対空力 ${after.totalAntiAir}`)
  }

  const addQuick = (role: QuickRole, result: QuickOutfitResult) => {
    if ('reason' in result) {
      setNotice(result.reason + '。別の兵装を選ぶか、直前の変更を取り消してください。')
      return
    }
    onPlaced?.()
    replaceDesign(result.design)
    setSelectedComponentId(result.added.instanceId)
    setSelectedWeaponSlot(result.added.weaponSlot ?? null)
    setDrawingView('plan')
    setMachinery(false)
    const after = calcStats(result.design, hull)
    const name = HLG_PART_BY_ID[result.added.partId]!.name
    const metric = role === 'aa' ? 'totalAntiAir' : 'totalFirepower'
    const change = (after[metric] - stats[metric]).toFixed(0)
    setNotice(name + 'を1基追加。' + (role === 'aa' ? '対空力' : '火力') + ' +' + change +
      ' ／ 重量 +' + Math.round(after.totalWeight - stats.totalWeight) + ' t')
  }

  const [comparingEngines, setComparingEngines] = useState(false)
  const [editing, setEditing] = useState<{ slot: number } | { aux: number } | null>(null)
  const auxSlots = useMemo(() => auxiliarySlots(design), [design])
  const auxCount = auxSlots.filter(Boolean).length
  const auxOverflow = auxCount > MAX_AUX_SLOTS
  const auxiliaries = useMemo(() => {
    const groups = new Map<HLGPartDefinition, HLGComponentInstance[]>()
    for (const item of design.components) {
      const part = HLG_PART_BY_ID[item.partId]
      if (part?.category !== 'aux') continue
      const group = groups.get(part)
      if (group) group.push(item)
      else groups.set(part, [item])
    }
    return groups
  }, [design])
  const auxiliaryCard = (part: HLGPartDefinition) => {
    const conflict = auxiliaryConflict(auxSlots, part)
    const equipped = auxiliaries.get(part) ?? []
    const last = equipped.at(-1)
    const previous = part.seriesId && !last && [...auxiliaries.keys()].find(p => p.seriesId === part.seriesId)
    const replacing = !!previous
    const full = auxOverflow || (!replacing && auxCount >= MAX_AUX_SLOTS && !(part.seriesId && last))
    const equip = () => {
      if (previous && auxiliaries.get(previous)!.length > 1) {
        showToast('同じ型の装備を1基まで減らしてから換装してください')
        return
      }
      const next = equipAuxiliary(hull, design, part)
      if (next === design) {
        showToast(stats.totalWeight + part.weight > stats.maxWeight ? '重量超過です。軽い部品を選んでください' : '設計を確認してください')
        return
      }
      replaceDesign(next)
      showToast(part.name + (replacing ? 'に換装しました' : 'を装備しました'))
    }
    const remove = () => {
      if (!last) return
      removeComponent(last)
      showToast(part.name + 'を1基外しました')
    }
    return <div className="sd-aux-card" key={part.partId}>
      <button type="button" className="sd-hlg-part" data-equip-aux={part.partId}
        aria-label={part.name + (replacing ? 'に換装' : 'を装備')} title={conflict} disabled={!!conflict || full || !availableParts.includes(part) || !!(part.seriesId && last)} onClick={equip}>
        <PartSymbol part={part} />
        <span className="sd-hlg-part-kind"><VitalPartBadge part={part} />{conflict ? '併用不可' : full ? '補助兵装の空きなし' : replacing ? '換装' : last ? (part.seriesId ? '' : '＋ 装備　') + equipped.length + '基搭載中' : '＋ 装備　未装備'}</span>
        <span className="sd-hlg-part-name">{part.name}</span>
        <PartRatings part={part} />
        <span className="sd-hlg-part-meta">内装 ／ {part.weight}t{partSystemMeta(part)}<ArmamentPrice part={part} /></span>
      </button>
      {last && sideTab === 'loadout' && <button type="button" data-remove-aux={part.partId} aria-label={part.name + 'を1基外す'} onClick={remove}>外す</button>}
    </div>
  }

  const startSlotPlacement = (part: HLGPartDefinition, slot: number, height = 0) => {
    clearSelection()
    setDrawingView('plan')
    setSelectedWeaponSlot(slot)
    setPlacementHeight(height)
    setPlacement({ partId: part.partId })
  }

  const choosePart = (part: HLGPartDefinition) => {
    setDrawingView('plan')
    if (selectedWeaponSlot != null && weaponSlots[selectedWeaponSlot]?.part) setSelectedWeaponSlot(null)
    setPlacement({ partId: part.partId })
    setSelectedComponentId(null)
  }

  const handleSelectHull = (templateId: string) => {
    const options = shipChoices.flatMap(option => option.hulls)
    const nextHull = options.find(item => item.templateId === templateId)
    if (!nextHull || nextHull === hull) return
    hullDrafts.current.set(hull.templateId, { design, mode: outfitMode })
    const draft = hullDrafts.current.get(nextHull.templateId)
    const saved = options[savedHullIndex(options, saveSlot)]
    setShipType(nextHull.shipType)
    const candidate = !draft && saved !== nextHull ? enlargeDesign(hull, nextHull, design) : null
    const enlarged = candidate && !designResearchLocks(candidate, progress).length ? candidate : null
    replaceDesign(draft?.design ?? enlarged ?? loadDesignerState(nextHull, saveSlot, progress).design, true, draft?.mode)
    if (enlarged) setNotice('船体を大型化し、現在の装備を引き継ぎました。')
    else if (!draft && saved !== nextHull) setNotice('標準配置を表示中。「艦船選択」で元の艦に戻ると編集を続けられます。')
    setMachinery(false)
    setPlacementHeight(0)
    setPartSearch('')
    setPartFilter('all')
    setSideTab(quick ? 'quick' : 'parts')
  }

  const isGreenCell = ({ c, r }: HLGCell) => {
    return c >= 0 && c < cols && legalCells.has(r * cols + c)
  }

  const handleGridClick = (cell: HLGCell) => {
    if (ctrlTarget) {
      if (!handleCopyComponent(ctrlTarget.instanceId, cell)) clearSelection()
      return
    }
    if (!selectedPart) {
      if (selectedComponent && isGreenCell(cell)) {
        handleMoveComponent(selectedComponent.instanceId, cell)
        return
      }
      const hit = componentAtCell(design, cell, layer)
      selectComponent(hit && inDesignArea(hit.category, machinery) ? hit.instanceId : null)
      return
    }
    if (!handlePlacePart(selectedPart.partId, cell, 'click')) clearSelection()
  }

  const suggestedCell = useMemo(() => {
    if (!selectedPart || !legalCells.size) return
    const preferred = preferredCellForGroupedPart(hull, selectedPart)
    if (copying) {
      for (const item of design.components) {
        if (item.partId !== selectedPart.partId) continue
        const mate = mirroredPlacementCell(hull, item.cell)
        if (mate && legalCells.has(mate.r * spec.cols + mate.c)) return mate
      }
    }
    let best = Infinity
    let candidate = preferred
    for (const index of legalCells) {
      const c = index % spec.cols, r = Math.floor(index / spec.cols)
      const distance = Math.hypot(c - preferred.c, r - preferred.r)
      if (distance < best) {
        best = distance
        candidate = { c, r }
      }
    }
    return candidate
  }, [selectedPart, legalCells, hull, copying, design, spec])

  const placeSuggested = () => {
    if (suggestedCell) handleGridClick(suggestedCell)
  }

  const handlePlacePart = (partId: string, cell: HLGCell, intent: 'click' | 'drop' | 'auto' = 'drop'): boolean => {
    const part = HLG_PART_BY_ID[partId]
    if (!part || part.category === 'aux' || !availableParts.includes(part)) return false
    const isCopy = copying && selectedPartId === partId
    const rotation = placementRotation(spec, part, cell, isCopy ? copyRotation : undefined)
    const weaponSlot = resolveWeaponSlotForPart(part)
    if (weaponSlot === null) return false
    const allowed = intent === 'auto' || (placementPart?.partId === partId && isGreenCell(cell))
    const components = allowed
      ? makePlacementComponents(hull, design, part, cell, rotation, weaponSlot, intent !== 'auto' && mirrorPlacement && !isSharedDeckPart(part.category), placementHeight)
      : []
    const component = components[0]
    if (!component) {
      showToast(placementIssue(hull, design, part, cell, rotation, weaponSlot, placementHeight) ?? '緑のマスに配置してください')
      return false
    }
    setDesign(prev => ({
      ...prev,
      components: [...prev.components, ...components],
    }))
    if (!isCopy) {
      const single = intent === 'auto'
      setPlacement(single ? null : { partId })
      setSelectedComponentId(single ? component.instanceId : null)
    }
    onPlaced?.()
    const returned = part.engineType === 'nuclear' && !stats.smokeRequired && !usesNuclearOnly(design)
      ? design.components.filter(c => c.category === 'funnel').length : 0
    showToast(`${part.name}を${components.length}基${isCopy ? 'コピー' : '追加'}しました` +
      (returned ? `。煙突${returned}基を装備倉庫に戻しました` : ''))
    if (isCopy && placement?.copyOnce) clearSelection()
    else if (weaponSlot != null) setSelectedWeaponSlot(weaponSlot)
    return true
  }

  const automaticCell = useCallback((part: HLGPartDefinition) => {
    // Leave room amidships for the other AA fitting on the narrow cruiser deck.
    const section = hull.shipType === 'cruiser' && gallerySection(part.partId)
    const position = section === 'bridge' ? .4 : section === 'funnel' ? .55 : .5
    const preferred = { c: spec.centerC, r: spec.topR + Math.round(spec.lengthCells * position) }
    const rotation = part.fixedRotation ?? 0
    const mate = !isSharedDeckPart(part.category) ? design.components.filter(item => item.partId === part.partId)
      .map(item => mirroredPlacementCell(hull, item.cell))
      .find(cell => cell && canPlaceHLGPart(hull, design, part, cell, rotation)) : undefined
    let cell = mate ?? findNearestValidCell(hull, design, part, preferred)
    if (cell && !mate && !isSharedDeckPart(part.category)) {
      const offset = Math.ceil(rotateFootprint(part.footprint, rotation).w / 2)
      const port = { c: spec.centerC - offset, r: cell.r }
      const starboard = { c: spec.centerC + offset, r: cell.r }
      if (canPlaceHLGPart(hull, design, part, port, rotation) && canPlaceHLGPart(hull, design, part, starboard, rotation)) cell = port
    }
    return cell
  }, [design, hull, spec])

  const addStructure = (part: HLGPartDefinition) => {
    const restriction = modelRestriction(design, part)
    if (restriction) {
      setNotice(restriction)
      return
    }
    const cell = automaticCell(part)
    if (!cell || !handlePlacePart(part.partId, cell, 'auto')) {
      setNotice(stats.totalWeight + part.weight > stats.maxWeight ? '重量超過です。軽い部品を選んでください。' : '配置できる空きがありません。手動設計で配置を調整してください。')
      return
    }
    setNotice(`${part.name}を1基追加しました。`)
    setDrawingView('plan')
  }

  const resolveWeaponSlotForPart = (part: HLGPartDefinition): number | undefined | null => {
    if (!part.type) return undefined
    if (selectedWeaponSlot != null) {
      const slot = weaponSlots[selectedWeaponSlot]
      if (!slot) return null
      if (slot.part && slot.part.partId !== part.partId) {
        showToast(`スロット${selectedWeaponSlot + 1}は${slot.part.name}用です`)
        return null
      }
      return selectedWeaponSlot
    }
    const slot = availableSlot(weaponSlots, part)
    if (slot == null) showToast(`兵装スロットは${MAX_WEAPON_SLOTS}枠までです`)
    return slot
  }

  const handlePartPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, part: HLGPartDefinition) => {
    // A finger scrolling the parts list must not start a drag. Tap selects via onClick.
    if (event.button !== 0 || event.pointerType === 'touch') return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    choosePart(part)
    setPaletteDrop(null)
    setPaletteDrag({ partId: part.partId, x: event.clientX, y: event.clientY })
  }

  const upgrades = useMemo(() => selectedDefinition?.engineType ? engineUpgrades(selectedDefinition, availableParts) : [], [selectedDefinition, availableParts])
  const engineCount = selectedDefinition?.engineType
    ? design.components.filter(item => HLG_PART_BY_ID[item.partId]?.engineType === selectedDefinition.engineType).length : 0
  const upgradeEngine = (target: HLGPartDefinition, next: HLGDesign, result: ReturnType<typeof calcStats>) => {
    setComparingEngines(false)
    setDesign(next)
    onPlaced?.()
    showToast(target.name + 'に' + engineCount + '基換装　' + stats.speed.toFixed(1) + ' → ' + result.speed.toFixed(1) + ' kt' +
      (result.smokeRequired > result.smokeProvided ? '　排煙不足' : ''))
  }

  const refitStructure = (partId: string) => {
    const part = HLG_PART_BY_ID[partId]
    if (!selectedComponent || !['bridge', 'funnel'].includes(selectedComponent.category) || part?.category !== selectedComponent.category || !availableParts.includes(part)) return
    const without = { ...design, components: design.components.filter(item => item !== selectedComponent) }
    const issue = placementIssue(hull, without, part, selectedComponent.cell, selectedComponent.rotation)
    if (issue) return showToast(issue)
    setDesign({ ...design, components: design.components.map(item => item === selectedComponent ? { ...item, partId, factoryGallery: false } : item) })
    onPlaced?.()
    showToast(part.name + 'に換装しました')
  }

  const tryAdjustSelection = (change: { rotation: HLGRotation } | { mountHeight: number }, target = selectedComponent) => {
    if (!target) return
    const definition = HLG_PART_BY_ID[target.partId]!
    const paired = target === selectedComponent ? selectedMate : mirrorPlacement && oppositeWeapon(hull, design, target)
    const first = { ...target, ...change }
    const mate = paired && { ...paired, ...('rotation' in change
      ? { rotation: mirroredRotation(definition, change.rotation) }
      : change) }
    const components = design.components.map(item => {
      if (item === target) return first
      if (mate && item === paired) return mate
      return item
    })
    const next = { ...design, components }
    const issue = layoutIssue(hull, next)
    if (issue) return issue
    setDesign(next)
  }

  const changeBearing = (target: HLGComponentInstance, rotation: HLGRotation) => {
    selectComponent(target.instanceId)
    if (rotation === target.rotation) return
    const issue = tryAdjustSelection({ rotation }, target)
    if (issue) showToast(issue)
  }

  const handleRotate = () => {
    if (!selectedComponent || !selectedDefinition || selectedDefinition.fixedRotation != null) return
    // Drive the pair from starboard so picking either mount cycles the same poses.
    const fromPort = selectedMate && selectedComponent.cell.c < centerC
    let angle = fromPort ? selectedMate.rotation : selectedComponent.rotation
    let issue: string | undefined
    for (let step = 0; step < (selectedMate ? 3 : 1); step++) {
      angle = nextRotation(angle)
      issue = tryAdjustSelection({ rotation: fromPort ? mirroredRotation(selectedDefinition, angle) : angle })
      if (!issue) return
    }
    if (issue) showToast(issue)
  }

  const handleAutoHeight = () => {
    const next = adjustGunHeights(hull, design, mirrorPlacement)
    if (!next) {
      showToast('自動調整できません。向きや位置、部品の干渉を確認してください')
      return
    }
    setDesign(next)
    showToast('砲台高を調整し、射線遮蔽を解消しました')
  }

  const handleHeightChange = (value: number) => {
    if (!aimTarget || !isGunMount(aimPart?.type)) return
    selectComponent(aimTarget.instanceId)
    const issue = tryAdjustSelection({ mountHeight: normalizedMountHeight(value) }, aimTarget)
    if (issue) showToast(issue)
  }

  const removeComponent = (component: HLGComponentInstance, mate?: HLGComponentInstance | null) => {
    setNotice('')
    setDesign(prev => ({
      ...prev,
      components: prev.components.filter(item => item.instanceId !== component.instanceId && item.instanceId !== mate?.instanceId),
    }))
    onRemoved?.()
    if (selectedComponentId === component.instanceId) selectComponent(null)
  }

  const handleDeleteComponent = (instanceId: string) => {
    const component = design.components.find(item => item.instanceId === instanceId)
    if (!component) return
    const mate = component === selectedComponent ? selectedMate : null
    removeComponent(component, mate)
    showToast(mate ? '左右の2基を削除しました' : '船体外へ移動したパーツを削除しました')
  }

  const startCopy = (source: HLGComponentInstance, copyOnce = false) => {
    if (!availableParts.includes(HLG_PART_BY_ID[source.partId]!)) return
    setMovePreview(null)
    setDrawingView('plan')
    setSelectedComponentId(null)
    setPlacement({ partId: source.partId, copyRotation: source.rotation, copyOnce })
    setPlacementHeight(normalizedMountHeight(source.mountHeight))
    setSelectedWeaponSlot(source.weaponSlot ?? null)
  }

  const applyMirror = (source: HLGComponentInstance, cell?: HLGCell) => {
    const result = mirrorWeaponEdit(hull, design, source, cell ?? source.cell)
    if (result.status === 'blocked') {
      showToast('反対舷に配置できません。空き・干渉・重量を確認してください')
      if (result.design === design) return false
    }
    if (result.status === 'added') {
      showToast('反対舷に同じ兵装を1基複製しました')
      if (!cell) startCopy(source)
    }
    onPlaced?.()
    setDesign(result.design)
    return true
  }

  const handleMoveComponent = (instanceId: string, cell: HLGCell): boolean => {
    const component = design.components.find(item => item.instanceId === instanceId)
    const part = component ? HLG_PART_BY_ID[component.partId] : undefined
    if (!component || !part || (component.cell.c === cell.c && component.cell.r === cell.r)) return false
    const without = { ...design, components: design.components.filter(item => item !== component && item !== selectedMate) }
    const rotation = placementRotation(spec, part, cell, component.rotation)
    const issue = placementIssue(hull, without, part, cell, rotation, component.weaponSlot, component.mountHeight, component.barrels, component.factoryGallery)
    if (issue) {
      showToast(issue)
      return false
    }
    if (selectedComponent !== component || placementPart || movePreviewCopy || !isGreenCell(cell)) return false
    if (mirrorMove(component, cell)) {
      if (!applyMirror(component, cell)) return false
    } else {
      onPlaced?.()
      setDesign({ ...design, components: design.components.map(item => item === component ? { ...item, cell, rotation } : item) })
    }
    if (part.type) clearSelection()
    else selectComponent(instanceId)
    return true
  }

  const handleNudge = (dc: number, dr: number) => {
    if (!selectedComponent) return
    const { c, r } = selectedComponent.cell
    handleMoveComponent(selectedComponent.instanceId, { c: c + dc, r: r + dr })
  }
  const handleCopyComponent = (instanceId: string, cell: HLGCell): boolean => {
    const component = selectedComponent
    const part = selectedDefinition
    if (component?.instanceId !== instanceId || !part || !availableParts.includes(part)) return false
    if (placementPart || !movePreviewCopy || !isGreenCell(cell)) return false
    const rotation = placementRotation(spec, part, cell, component.rotation)
    const copies = makePlacementComponents(hull, design, part, cell, rotation, component.weaponSlot,
      mirrorPlacement && !isSharedDeckPart(part.category), component.mountHeight)
    if (!copies.length) return false
    setDesign(prev => ({ ...prev, components: [...prev.components, ...copies] }))
    onPlaced?.()
    if (ctrlTarget) clearSelection()
    else startCopy(copies[0]!)
    showToast(`${part.name}を${copies.length}基コピーしました`)
    return true
  }

  const handleAddGroupedPart = (slotIndex: number) => {
    const slot = weaponSlots[slotIndex]
    const partId = slot?.part?.partId
    if (!partId) return
    const part = HLG_PART_BY_ID[partId]
    if (!part) return
    const existing = design.components.filter(component => component.weaponSlot === slotIndex)
    const preferred = preferredCellForGroupedPart(hull, part, existing.at(-1))
    const height = isGunMount(part.type) ? existing.at(-1)?.mountHeight ?? placementHeight : 0
    const cell = findNearestValidCell(hull, design, part, preferred, undefined, slotIndex, height)
    if (!cell) {
      showToast('追加できる空き位置がありません')
      return
    }
    const component = { ...makeComponent(part, cell, placementRotation(spec, part, cell), slotIndex), barrels: slotBarrels(design, part, slotIndex), mountHeight: height }
    onPlaced?.()
    setDesign(prev => ({ ...prev, components: [...prev.components, component] }))
    setPlacement(null)
    setSelectedWeaponSlot(slotIndex)
    setSelectedComponentId(component.instanceId)
  }

  const handleRemoveGroupedPart = (slotIndex: number) => {
    const target = weaponSlots[slotIndex]?.components.at(-1)
    if (!target) return
    removeComponent(target)
  }

  const handleSelectGroupedPart = (slotIndex: number) => {
    const target = weaponSlots[slotIndex]?.components.at(-1)
    setSelectedWeaponSlot(slotIndex)
    setMachinery(false)
    setPlacement(null)
    setSelectedComponentId(target?.instanceId ?? null)
  }

  const handleSelectWeaponSlot = (slotIndex: number) => {
    setEditing({ slot: slotIndex })
    handleSelectGroupedPart(slotIndex)
  }

  const editedSlot = editing && 'slot' in editing ? weaponSlots[editing.slot] : undefined
  const auxIndex = editing && 'aux' in editing ? editing.aux : undefined
  const editedAux = auxIndex == null ? undefined : auxSlots[auxIndex]
  const refitConflict = (part: HLGPartDefinition) => auxiliaryConflict(auxSlots, part, editedAux)
  const targets = editedSlot?.components ?? (editedAux ? [editedAux] : [])
  const refitWeapon = (slot: WeaponSlotItem, part: HLGPartDefinition, requestedBarrels?: number, inline = false): string => {
    if (!availableParts.includes(part)) return 'この艦に搭載できない装備です'
    let next: HLGDesign
    const barrels = adjustableMount(part) ? mountCount(part, requestedBarrels) : part.barrels
    if (slot.components.length) {
      next = { ...design, components: design.components.map(item => slot.components.includes(item) ? {
        ...item, partId: part.partId, category: part.category, barrels,
        rotation: inline || part.partId === item.partId ? item.rotation : placementRotation(spec, part, item.cell),
        mountHeight: isGunMount(part.type) ? item.mountHeight ?? 0 : 0,
      } : item) }
    } else {
      const cell = findNearestValidCell(hull, design, part, preferredCellForGroupedPart(hull, part), undefined, slot.slot, 0, barrels)
      if (!cell) return '重量または配置に余裕がありません'
      next = { ...design, components: [...design.components, { ...makeComponent(part, cell, placementRotation(spec, part, cell), slot.slot), barrels }] }
    }
    const issue = layoutIssue(hull, next, '重量超過です。軽い兵装を選んでください')
    if (issue) return issue
    if (inline) {
      setDesign(next)
      setNotice('')
      const label = slot.part === part ? barrelLabel(barrels ?? 1) : refitName(part, barrels)
      showToast(`スロット${slot.slot + 1}の${slot.count}基を${label}に変更しました`)
    } else {
      replaceDesign(next)
      startSlotPlacement(part, slot.slot, slot.components.at(-1)?.mountHeight)
      if (!slot.count) onPlaced?.()
      showToast(part.name + (slot.count ? 'に換装しました' : 'を装備しました'))
    }
    return ''
  }
  const selectedSlot = selectedComponent?.weaponSlot == null ? undefined : weaponSlots[selectedComponent.weaponSlot]
  const changeBarrels = (part: HLGPartDefinition, count: number) => {
    if (!selectedSlot) return
    const error = refitWeapon(selectedSlot, part, count, true)
    if (error) showToast(error)
  }
  const applyRefit = (part: HLGPartDefinition | null, all = false, requestedBarrels?: number): string => {
    if (editedSlot && part?.type) return refitWeapon(editedSlot, part, requestedBarrels)
    const removed = all ? targets : targets.slice(-1)
    const base = { ...design, components: design.components.filter(item => !removed.includes(item)) }
    let next = base
    if (part) {
      if (!availableParts.includes(part)) return 'この艦に搭載できない装備です'
      if (auxIndex != null && part.category === 'aux') {
        if (auxOverflow) return '補助兵装を8基まで減らしてください'
        const conflict = refitConflict(part)
        if (conflict) return conflict
        if (part.seriesId && base.components.some(item => HLG_PART_BY_ID[item.partId]?.seriesId === part.seriesId)) {
          return '同じ系列の補助兵装は1基までです。装備中の項目から換装してください'
        }
        next = equipAuxiliary(hull, base, part, auxIndex)
        if (next === base) return '重量超過です。軽い補助兵装を選んでください'
      } else return '装備の種類が一致しません'
    }
    replaceDesign(next)
    if (!part && removed.length) onRemoved?.()
    showToast(part ? part.name + (targets.length ? 'に換装しました' : 'を装備しました') : removed.length + '基外しました')
    return ''
  }

  const handleReset = () => {
    replaceDesign(defaultHLGDesign(hull))
    showToast(`${hull.name}の設計を初期化しました。「取り消し」で戻せます`)
  }
  const handleRemoveAll = () => {
    onRemoved?.()
    replaceDesign(blankDesign(hull))
    showToast('全装備を外しました。「取り消し」で戻せます')
  }
  const handleArmorChange = (field: 'belt' | 'deck', value: ArmorDefenseKey) => {
    if (value === 'none' && armorSelectValue(design.armorPlan[field]) !== 'none') onRemoved?.()
    setDesign(prev => ({ ...prev, armorPlan: { ...prev.armorPlan, [field]: value } }))
  }
  const handleResetWeapons = () => {
    if (weaponSlots.some(slot => slot.count)) onRemoved?.()
    setDesign(prev => ({
      ...prev,
      components: prev.components.filter(component => component.category !== 'weapon'),
    }))
    setSelectedComponentId(null)
    setPlacement(null)
    setSelectedWeaponSlot(null)
    showToast('兵装をすべてリセットしました')
  }
  const loadBlueprint = (next: HLGDesign) => {
    hullDrafts.current.clear()
    setShipType(next.shipClass)
    replaceDesign(next, true)
    setMachinery(false)
    changeMode('quick')
    setPlacementHeight(0)
  }

  const guide = usePortGuide(progress)
  const visit = (destination: Destination) => move(destination, () => {
    guide.enter(destination)
    setStep(destination)
  })
  const handleDeploy = useCallback(() => {
    if (!onConfirm || !canUseHull(progress, hull) || design.hullTemplateId !== hull.templateId) return
    if (!stats.canDeploy) {
      const showWarnings = () => {
        setStep('design')
        clearSelection()
        setSideTab('stats')
        showToast(stats.warnings[0] ?? '設計を確認してください')
      }
      if (step === 'design') showWarnings()
      else move('design', showWarnings)
      return
    }
    deployRequest.current?.()
  }, [design, hull, onConfirm, stats, clearSelection, progress, step, move])

  const saveTrade = (next: CampaignProgress) => {
    if (onCampaignChange?.(next) === false) return false
    setProgress(next)
    setSaveFailed(false)
    return true
  }

  const confirmDeploy = () => {
    const purchased = buyArmaments(progress, quote)
    if (!purchased) return '資金不足です。兵装を減らしてください。'
    if (purchased !== progress && !saveTrade(purchased)) return '購入情報を保存できません。資金は引き落としていません。'
    guide.finish()
    onConfirm?.({
      saveSlot,
      templateId: hull.templateId,
      shipType: hull.shipType,
      loadout: designToLoadout(design, hull),
      armorBonus: stats.armorDefense,
      hlgDesign: cloneHLGDesign(design),
      towerMount: designTowerMount(hull, design),
    })
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('.sd-root :popover-open')) return
      if (event.defaultPrevented || event.repeat || isTextEntryTarget(event.target) || document.querySelector('dialog[open]:not(.sd-campaign)')) return
      if (step !== 'design' && event.code !== 'Space') return
      if (quick && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
          /^[1-9]$/.test(event.key) && Number(event.key) <= MAX_WEAPON_SLOTS) {
        event.preventDefault()
        handleSelectWeaponSlot(Number(event.key) - 1)
        return
      }
      if ((event.ctrlKey || event.metaKey) && (event.code === 'KeyZ' || event.code === 'KeyY')) {
        event.preventDefault()
        clearSelection()
        if (event.code === 'KeyY' || event.shiftKey) redo()
        else undo()
        return
      }
      if (event.code === 'Escape') {
        event.preventDefault()
        clearSelection()
        return
      }
      if (!onConfirm || event.code !== 'Space' || (event.target instanceof HTMLElement && event.target.closest('button, summary'))) return
      event.preventDefault()
      handleDeploy()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleDeploy, handleSelectWeaponSlot, quick, machinery, onConfirm, step, undo, redo, clearSelection])

  const tip = <PortGuide step={step} guide={guide} visit={visit} ready={stats.canDeploy} progress={progress} />
  const deployButton = onConfirm && <button type="button" className="sd-btn sd-btn-deploy"
    data-ready={stats.canDeploy} onClick={handleDeploy}>{stats.canDeploy ? '出撃' : '要修正'}</button>
  const saves = <DesignSaves design={design} progress={progress} slot={saveSlot} quote={quote}
    onSlot={slot => { if (slot !== saveSlot) hullDrafts.current.clear(); setSaveSlot(slot) }}
    onLoad={loadBlueprint} onDeploy={confirmDeploy} onMessage={showToast} deployRequest={deployRequest} />

  if (step !== 'design') {
    return <div className="sd-root">
      <HomePort progress={progress} ship={hull.name}
        guide={step === 'port' && tip} recommended={guide.next?.[0]}
        flagship={<Ship3DPreview inPort hull={hull} design={design} refits={progress.refits} armorBonus={stats.armorDefense} />}
        speed={stats.speed} ready={stats.canDeploy}
        saves={saves} onSelect={visit} onDeploy={step === 'port' ? handleDeploy : undefined} onTitle={onClose} />
      {step !== 'port' && <CampaignPanel key={step} panel={step} onSelect={visit} guide={tip} deployButton={deployButton}
        design={design} shipType={shipType} progress={progress} onChange={changeCampaign} saveFailed={saveFailed} />}
      <div key={hull.templateId} id="sd-toast" className="sd-toast" aria-live="polite" />
    </div>
  }

  const installedEngines = sideTab === 'loadout' && machinery && <section className="sd-installed-engines" aria-label="搭載機関">
        <strong>機関・艦橋　{placedParts.length}基</strong>
        <div>
          {placedParts.map(item => <button type="button" key={item.instanceId} aria-pressed={item.instanceId === selectedComponentId || item.instanceId === mateId}
            onClick={() => selectComponent(item.instanceId)}>
            {HLG_PART_BY_ID[item.partId]?.name} <small>艦首から{item.cell.r - topR + 1}列目</small>
          </button>)}
          {!placedParts.length && <span>主缶・主機・煙突・艦橋を追加してください。</span>}
        </div>
      </section>
  const mountedEquipment = <section className="sd-mounted" aria-label="搭載状況">
        <WeaponSlotStrip shortcuts={quick} slots={weaponSlots} selectedWeaponSlot={selectedWeaponSlot} onSelect={handleSelectWeaponSlot} />
        <div className="sd-loadout-slots sd-mounted-aux">
          <div className="sd-loadout-slots-title">補助兵装 {auxCount}/{MAX_AUX_SLOTS}
            {auxOverflow && <small role="alert">超過分を外してください</small>}
          </div>
          <ul className="sd-loadout-slot-grid" aria-label="補助兵装一覧">
            {auxSlots.map((item, index) => {
              const name = item ? HLG_PART_BY_ID[item.partId]?.name ?? item.partId : '空'
              const slotName = `補助兵装スロット${index + 1}`
              const label = `${slotName} ${name}`
              return <li key={slotName} data-overflow={index >= MAX_AUX_SLOTS || undefined}>
                <button type="button" className={item ? 'sd-loadout-slot-cell sd-loadout-slot-cell--filled' : 'sd-loadout-slot-cell'}
                  aria-label={label} aria-haspopup="dialog" title={label} onClick={() => setEditing({ aux: index })}>
                  <span className="sd-loadout-slot-index">{index + 1}</span>
                  <span className="sd-loadout-slot-name">{name}</span>
                </button>
              </li>
            })}
          </ul>
        </div>
      </section>

  return (
    <div className="sd-root sd-root--design" data-component-count={design.components.length}>
      <header className="sd-header">
        <StationNav current="design" onSelect={visit} />
        <div className="sd-design-status" aria-label="設計概要">
          <span className="sd-armament-total" data-short={quote.total > progress.credits} aria-live="polite">
            装備費 {quote.total.toLocaleString()} ／ 資金 {progress.credits.toLocaleString()}
            {quote.total > progress.credits && `　あと ${(quote.total - progress.credits).toLocaleString()} 必要`}
          </span>
          <span className="sd-weight" data-over={stats.totalWeight > stats.maxWeight}>
            重量 {Math.round(stats.totalWeight).toLocaleString()} / {stats.maxWeight.toLocaleString()}t
            {stats.totalWeight > stats.maxWeight && ' 超過'}
            <meter aria-label="搭載重量" value={stats.totalWeight} max={stats.maxWeight} />
          </span><span>{stats.speed.toFixed(1)}kt · 火力 {stats.totalFirepower.toFixed(0)}</span>
        </div>
        <div className="sd-header-actions">
          <ArmamentStockroom design={design} standard={standard} progress={progress} catalog={availableParts} save={saveTrade} />
          {saves}
          {deployButton}
        </div>
      </header>

      <nav className="sd-workshop-nav sd-mode-nav" aria-label="設計モード">
        <button type="button" className={quick ? 'is-active' : ''} aria-pressed={quick} onClick={() => changeMode('quick')}>かんたん設計</button>
        <button type="button" className={!quick ? 'is-active' : ''} aria-pressed={!quick} onClick={() => changeMode('parts')}>手動設計</button>
        <span className="sd-workshop-nav-spacer" />
        <button type="button" onClick={() => { clearSelection(); undo() }} disabled={!canUndo}><span aria-hidden="true">↶ </span>取り消し</button>
        <button type="button" onClick={() => { clearSelection(); redo() }} disabled={!canRedo}><span aria-hidden="true">↷ </span>やり直し</button>
        <button type="button" className="sd-reset-trigger" popoverTarget="sd-reset-options">一括操作</button>
        <div id="sd-reset-options" popover="auto" onClick={event => {
          if (event.target instanceof HTMLButtonElement) event.currentTarget.hidePopover()
        }}>
          <button type="button" onClick={handleReset} title="選択中の艦を標準設計に戻す">初期化</button>
          <button type="button" className="sd-strip-remove" onClick={handleResetWeapons} disabled={!weaponSlots.some(slot => slot.count)}>兵装だけ外す</button>
          <button type="button" className="sd-strip-remove" onClick={handleRemoveAll} title="機関・装甲も外して船体だけにする"
            disabled={!design.components.length && armorSelectValue(design.armorPlan.belt) === 'none' &&
              armorSelectValue(design.armorPlan.deck) === 'none' && !design.armorPlan.bulkhead}>全装備を外す</button>
        </div>
      </nav>
      {tip}
      <div className="sd-body sd-workbench" data-quick={quick}>

        <main className="sd-center">
          <div className="sd-drawing-toolbar">
            <div className="sd-design-area" role="group" aria-label="設計対象">
              <button type="button" aria-pressed={!machinery} onClick={() => switchArea(false)}>兵装設計</button>
              <button type="button" aria-pressed={machinery} onClick={() => switchArea(true)}>機関設計</button>
            </div>
            <ShipPicker choices={shipChoices} current={hull} onSelect={handleSelectHull} />
            <div role="group" aria-label="表示切替">
              <button type="button" aria-pressed={drawingView === 'plan' && !expanded} onClick={() => { setDrawingView('plan'); setExpandPlan(false) }}>配置図</button>
              <button type="button" className="sd-expand-plan" aria-pressed={expanded}
                onClick={() => { setDrawingView('plan'); setExpandPlan(true) }}>上面拡大</button>
              <button type="button" aria-pressed={drawingView === 'dock'} onClick={() => { clearSelection(); setDrawingView('dock') }}>3Dドック</button>
            </div>
            {quick && <button type="button" className="sd-quick-auto" data-placement-action="" onClick={autoOutfit}
              aria-label="おまかせ" aria-description={machinery ? '原子炉＋蒸気タービン、ガスタービン、ボイラー＋蒸気タービンの順で各方式の最新型を優先' : outfitMode ? '適用中のモードは' + outfitLabels[outfitMode] : undefined}>
              おまかせ{(machinery || outfitMode) && <span className="sd-outfit-mode">{machinery ? '最新型優先' : outfitMode && outfitLabels[outfitMode]}</span>}
            </button>}
            {selectedPart && isGunMount(selectedPart.type) && <label>新規砲台高 <select aria-label="新規砲台高" value={placementHeight} onChange={event => setPlacementHeight(Number(event.target.value))}>{GUN_MOUNT_HEIGHTS.map(height => <option key={height} value={height}>{height} m</option>)}</select></label>}
            {((selectedPart && !isSharedDeckPart(selectedPart.category)) || (selectedComponent && (partner || canMirror(selectedComponent)))) && <label><input type="checkbox" checked={mirrorPlacement} onChange={event => setMirrorPlacement(event.target.checked)} /> 左右対称配置</label>}
            {selectedComponent && canMirror(selectedComponent) && mirroredPlacementCell(hull, selectedComponent.cell) &&
              !partner &&
              <button type="button" data-placement-action="" onClick={() => applyMirror(selectedComponent)}>反対舷に複製</button>}
          </div>
          {drawingView === 'dock' && (
            <Ship3DPreview hull={hull} design={design} refits={progress.refits} armorBonus={stats.armorDefense} />
          )}
          {/* Keep the placement cursor tracking pointer-down when returning from the dock. */}
          <div className="sd-drawing-tools" hidden={drawingView === 'dock'}>
          <div className={selectedPart && !selectedComponent ? "sd-selection-toolbar sd-placing" : "sd-selection-toolbar"} aria-label="選択部品の調整">
            {selectedComponent ? <>
              <strong>{quick && selectedSlot && <b className="sd-slot-number">{selectedSlot.slot + 1}</b>}{selectedDefinition?.name}{selectedComponent.factoryGallery && '（原型・対空砲付き）'}{selectedMate && ' ×2'}</strong>
              {selectedDefinition && availableParts.includes(selectedDefinition) && <button type="button" className="sd-copy-button"
                title="緑のマスをクリックして連続コピー。Ctrl＋ドラッグでもコピーできます"
                onClick={() => startCopy(selectedComponent)}>コピー</button>}
              {selectedSlot && selectedDefinition && <>
                {quick && <button type="button" className="sd-spec-trigger" popoverTarget="sd-spec-options">兵装設定</button>}
                <div key={selectedComponent.instanceId} id="sd-spec-options" popover={quick ? 'auto' : undefined}>
                  <CaliberPicker part={selectedDefinition} available={availableParts}
                    onChange={model => {
                      const error = refitWeapon(selectedSlot, model, selectedComponent.barrels, true)
                      if (error) showToast(error)
                    }} />
                  <BarrelPicker slot={selectedSlot} part={selectedDefinition} available={availableParts} onChange={changeBarrels} />
                </div>
                {quick && <BarrelPicker shortcuts slot={selectedSlot} part={selectedDefinition}
                  available={availableParts} onChange={changeBarrels} />}
              </>}
              <div className="sd-selection-actions">
                {selectedDefinition?.engineType &&
                  <button type="button" aria-label="機関の一括換装" aria-haspopup="dialog" disabled={!upgrades.length}
                    onClick={() => setComparingEngines(true)}>
                    {upgrades.length ? '全' + engineCount + '基を換装' : '上位型なし'}
                  </button>}
                {(selectedDefinition?.category === 'bridge' || selectedDefinition?.category === 'funnel') &&
                  <select aria-label={selectedDefinition.category === 'bridge' ? '艦橋の換装' : '煙突の換装'} value="" onChange={event => refitStructure(event.target.value)}>
                    <option value="" disabled>{selectedDefinition.category === 'bridge' ? '艦橋' : '煙突'}を換装</option>
                    {availableParts.filter(p => p.category === selectedDefinition.category && (selectedComponent.factoryGallery || p !== selectedDefinition)).map(p =>
                      <option key={p.partId} value={p.partId}>{p.name}{p === selectedDefinition && '（通常型）'}</option>)}
                  </select>}
                {selectedDefinition && selectedDefinition.fixedRotation == null && !depthMount(selectedDefinition) && <button type="button" onClick={handleRotate}><span className="sd-direction" aria-hidden="true">↻ </span>回転</button>}
                <button type="button" data-placement-action="" onClick={() => handleNudge(0, 1)} aria-label="艦尾へ移動">←<span className="sd-direction">艦尾</span></button>
                <button type="button" data-placement-action="" onClick={() => handleNudge(0, -1)} aria-label="艦首へ移動">→<span className="sd-direction">艦首</span></button>
                <button type="button" data-placement-action="" onClick={() => handleNudge(-1, 0)} aria-label="左舷へ移動">↑<span className="sd-direction">左舷</span></button>
                <button type="button" data-placement-action="" onClick={() => handleNudge(1, 0)} aria-label="右舷へ移動">↓<span className="sd-direction">右舷</span></button>
                <button type="button" className="sd-selection-delete" onClick={() => removeComponent(selectedComponent, selectedMate)}>{selectedMate ? '2基を削除' : '削除'}</button>
              </div>
            </> : selectedPart ? <><strong>{selectedPart.name}　{placementHint}</strong>{legalCells.size > 0 && <button type="button" data-placement-action="" onClick={placeSuggested}>{copying ? '候補にコピー' : '候補に置く'}</button>}<button type="button" onClick={clearSelection}>{copying ? 'コピーを終了' : '配置を終了'}</button></> : quick ? <QuickStatus stats={stats} cost={quote.total} credits={progress.credits}
              lockedSlot={lockedSlot} onRefit={handleSelectWeaponSlot} feedback={notice} /> : <><strong className="sd-context">{machinery ? '主缶・主機は船内、煙突・艦橋は中央甲板。後艦橋は後部も可' : sideTab === 'parts' && auxiliaryOnly ? '補助兵装は選ぶだけで装備できます。配置は不要です' : '① 部品を選ぶ　② 上面図の緑のマスに置く'}</strong></>}
          </div>
          <div className="sd-fire-status" role="status">
          <VitalPartBadge part={activePart} />
          {machinery && selectedPart?.engineType && suggestedCell && <SpeedPreview
            design={design} hull={hull} part={selectedPart} cell={suggestedCell}
            current={stats.speed} mirror={mirrorPlacement} rotation={copyRotation} />}
          {activePart && <GunSpread selected part={activePart} barrels={sidePlacement ? sidePlacement.barrels : selectedComponent?.barrels} />}
          {!machinery && aimTarget && aimPart && (aimPart.fixedRotation == null || isGunMount(aimPart.type)) &&
            <div className="sd-bearing" role="group" aria-label="射線変更">
              {aimPart.fixedRotation == null && <>
                {aimTarget === selectedComponent ? '射線' : '遮蔽砲の射線'}
                {([0, 90, 180, 270] as const).map((angle, index) =>
                  <button key={angle} type="button" aria-pressed={aimTarget.rotation === angle}
                    onClick={() => changeBearing(aimTarget, angle)}>{['前方', '右舷', '後方', '左舷'][index]}</button>)}
              </>}
              {isGunMount(aimPart.type) && <>
                <span>砲台高</span>
                <button type="button" aria-label="砲台を2m下げる" disabled={aimHeight === 0} onClick={() => handleHeightChange(aimHeight - 2)}>−</button>
                <select aria-label={aimTarget === selectedComponent ? '選択砲台の高さ' : '遮蔽砲の高さ'} value={aimHeight}
                  onChange={event => handleHeightChange(Number(event.target.value))}>
                  {GUN_MOUNT_HEIGHTS.map(height => <option key={height} value={height}>{height}m</option>)}
                </select>
                <button type="button" aria-label="砲台を2m上げる" disabled={aimHeight === 8} onClick={() => handleHeightChange(aimHeight + 2)}>＋</button>
              </>}
            </div>}
          {machinery && <MachineryAdvice hull={hull} design={design} areaParts={areaParts} automaticCell={automaticCell} stats={stats} />}
          {machinery ? <span className="sd-plant-status">供給 {stats.powerProvided} / 必要 {stats.powerRequired}　推進力 {stats.shaftPower.toFixed(1)}　{stats.smokeRequired ? `排煙 ${stats.smokeProvided} / 必要 ${stats.smokeRequired}` : '煙突不要'}　速力 {stats.speed.toFixed(1)} kt</span>
          : obstruction ? <div className="sd-fire-warning">
            <button type="button" onClick={() => selectComponent(blockedIds[(blockedIndex + 1) % blocked.size]!)}>
              射線遮蔽 × {blocked.size}基　{blockedIndex < 0 ? '選択' : blocked.size > 1 ? '次の砲' : '選択中'}
            </button>
            <button type="button" onClick={handleAutoHeight} disabled={!!movePreview}>砲台高を自動調整</button>
            <span>{obstruction.gun.name}（{obstruction.gun.height}m）　{obstruction.blockers.map(({ direction, target }) => direction + "を" + target.name + "（" + target.height + "m）が遮蔽").join(" ／ ")}　向き・砲台高・位置を調整</span>
          </div> : <span className="sd-clear-fire">主砲・副砲　射線遮蔽なし</span>}
          </div>
          <div className="sd-hlg-stage" style={{ '--sd-side-share': sideHeight / (sideHeight + planHeight) } as CSSProperties}
            data-expanded={expanded} onClick={activePart ? clearSelection : undefined}>
            <ShipBlueprint legalCells={legalCells} vacantCells={vacantCells} machinery={machinery} hull={hull} design={drawingDesign} refitSide={refitLines.side}
                mateId={mateId} planLayer={setSideLayer} placement={sidePlacement} onPlace={handleGridClick}
                selectedId={activeId} onSelect={selectComponent} onMovePreview={setMovePreview} onMove={handleMoveComponent}
                onStartCopy={startCopy} onCopy={handleCopyComponent} />
            <div className="sd-drawing-caption"><span>PLAN / {layer === 'deck' ? (machinery ? '甲板・煙突・艦橋' : '上面・上部構造') : '船内機関　◎ 砲塔旋回部'}</span>{vacantCells && !legalCells.size && <span className="sd-legal-key">空きマス {vacantCells.size}</span>}{legalCells.size > 0 && <span className="sd-legal-key">{copying ? copyLabel : placementPart ? '連続配置' : movePreviewCopy ? '複製先' : '移動先'} {legalCells.size}か所{centreTrack ? '・中心線' : ''}</span>}<span>← 艦尾　左舷 ↑ / 右舷 ↓　艦首 →</span></div>
            <div className="sd-plan-viewport"><HLGGrid
              sideLayer={sideLayer}
              hull={hull}
              design={design}
              drawingDesign={drawingDesign}
              hoverCell={movePreview?.hovering ? movePreview.cell : undefined}
              blocked={blocked}
              refitPlan={refitLines.plan}
              layer={layer}
              machinery={machinery}
              mirrorPlacement={mirrorPlacement}
              ctrlCopyMode={ctrlCopyMode}
              setCtrlCopyMode={setCtrlCopyMode}
              onStartCopy={startCopy}
              copyRotation={ctrlTarget?.rotation ?? copyRotation}
              placementHeight={ctrlTarget?.mountHeight ?? placementHeight}
              selectedPart={ctrlTarget ? selectedDefinition ?? undefined : placementPart && designerLayerForPart(placementPart) === layer ? placementPart : undefined}
              paletteDrag={paletteDrag}
              paletteDrop={paletteDrop}
              legalCells={legalCells}
              vacantCells={vacantCells}
              selectedWeaponSlot={ctrlTarget?.weaponSlot ?? selectedPlacementSlot}
              mateId={mateId}
              selectedComponentId={selectedComponentId}
              onCellClick={handleGridClick}
              onPartDrop={handlePlacePart}
              onSelectComponent={selectComponent}
              onMoveComponent={handleMoveComponent}
              onCopyComponent={handleCopyComponent}
              onDeleteComponent={handleDeleteComponent}
              onMovePreview={setMovePreview}
              onPaletteDropHandled={() => setPaletteDrop(null)}
            /></div>

          </div>
          <div className="sd-hull-hint">{copying ? '緑のマスをクリックして' + copyLabel + '　／　Escで終了'
            : ctrlTarget ? '緑のマスをクリックしてコピー　／　元の部品は残ります'
            : machinery && (selectedComponent || selectedPart) ? '明るい緑のマスに吸着　／　Ctrlでコピー先を選択　／　外すときは「削除」'
            : selectedPart ? '緑のマスに自動吸着　／　クリックで連続配置　／　配置できない場所をクリック・Escで終了'
            : selectedComponent ? 'クリックで移動　／　Ctrlでコピー先を選択　／　Escで中止'
            : quick ? 'クリックで編集　／　ドラッグで移動　／　Ctrl＋クリックでコピー'
            : '緑のマスに配置　／　赤枠は干渉　／　ドラッグで移動　／　Escで中止'}</div>
          </div>
        </main>

        {!quick && <aside key={machinery ? 'machinery' : 'weapons'} className="sd-inspector" aria-label="設計パネル">
          <div className="sd-inspector-tabs" role="group" aria-label="設計パネル切替">
            {([['parts', '部品'], ['add', '追加'], ['loadout', machinery ? '出力' : '搭載'], ['stats', '性能'], ['armor', '防御']] as const).map(([key, label]) => <button type="button" key={key} id={`sd-tab-${key}`} aria-pressed={sideTab === key} aria-controls="sd-inspector-content" onClick={() => { clearSelection(); setSideTab(key) }}>{label}{key === 'stats' && stats.warnings.length > 0 ? ` (${stats.warnings.length})` : ''}</button>)}
          </div>
          <div className="sd-inspector-content" id="sd-inspector-content" role="region" aria-labelledby={`sd-tab-${sideTab}`}>
            {(sideTab === 'add' || sideTab === 'parts') && aaByBase.size > 0 &&
              <label className="sd-part-search" data-placement-action="">
                前艦橋・大型煙突
                <select aria-label="配置時の仕様" value={placeWithAA ? 'aa' : 'normal'} onChange={event => {
                  const armed = event.target.value === 'aa'
                  setPlaceWithAA(armed)
                  if (!selectedPart || copying) return
                  const base = selectedPart.partId.replace(/\.aa$/, '')
                  const option = aaByBase.get(base)
                  if (option) choosePart(armed ? option : HLG_PART_BY_ID[base]!)
                }}>
                  <option value="normal">通常</option>
                  <option value="aa">対空仕様</option>
                </select>
              </label>}
            {sideTab === 'add' && <PartShortcuts hull={hull} design={design} stats={stats} feedback={notice}
              machinery={machinery} areaParts={areaParts} selectedId={copying ? null : selectedPartId}
              onAdd={addQuick} onAddPart={addStructure} automaticCell={automaticCell}
              onPick={(part, event, height, slot) => {
                if (event && (event.button !== 0 || event.pointerType === 'touch')) return
                if (event) handlePartPointerDown(event, part)
                else choosePart(part)
                setNotice('')
                setMovePreview(null)
                setDrawingView('plan')
                setSelectedWeaponSlot(slot ?? null)
                setPlacementHeight(height ?? 0)
              }} />}
            {sideTab === 'parts' && (<div className="sd-parts-pane">
          <div className="sd-part-search">
            <select aria-label="部品の分類" value={partFilter} onChange={event => {
              clearSelection()
              const category = event.target.value as keyof typeof CATEGORY_LABEL
              setPartFilter(category)
              setPartSearch('')
            }}>
              {Object.entries(CATEGORY_LABEL).map(([key, label]) =>
                (key === 'all' || areaParts.some(part => equipmentCategory(part) === key)) &&
                  <option key={key} value={key}>{label}</option>)}
            </select>
            <input aria-label="部品を探す" type="search" value={partSearch} onChange={event => {
              setPartSearch(event.target.value)
              setCollapsedResults(new Set())
            }} placeholder={machinery ? '主缶・主機・煙突・艦橋' : '兵装・煙突・艦橋・補助兵装'} />
          </div>
          <div className="sd-hlg-part-list">{paletteGroups.length === 0 && <div className="sd-empty-parts">
            <p role="status">{lockedMatch ? `${lockedMatch.name}は「技術開発 → ${neededResearch(lockedMatch.partId, shipType, progress)}」で解禁` : '該当する部品はありません'}</p>
            <button type="button" onClick={() => {
              setPartFilter('all')
              setPartSearch('')
              setCollapsedResults(new Set())
            }}>すべての部品を表示</button>
          </div>}
            {paletteGroups.map(group => (
              <div className={`sd-hlg-part-group${collapsedPaletteGroups.has(group.label) ? ' sd-hlg-part-group--collapsed' : ''}`} key={group.label}>
                <button className="sd-hlg-part-group-title" type="button" aria-expanded={!collapsedPaletteGroups.has(group.label)} onClick={() => togglePaletteGroup(group.label)}>
                  <span className="sd-hlg-tree-arrow">{collapsedPaletteGroups.has(group.label) ? '▶' : '▼'}</span>
                  <span>{group.label}</span>
                  <span className="sd-hlg-tree-count">{group.parts.length}</span>
                </button>
                {!collapsedPaletteGroups.has(group.label) && group.parts.map(part => part.category === 'aux' ? auxiliaryCard(part) : (
                  <button
                    key={part.partId}
                    aria-pressed={selectedPartId === part.partId}
                    title={part.weaponDescription}
                    className={`sd-hlg-part${selectedPartId === part.partId ? ' sd-hlg-part--active' : ''}${draggingPartId === part.partId ? ' sd-hlg-part--dragging' : ''}`}
                    onPointerDown={(event) => handlePartPointerDown(event, part)}
                    onClick={() => choosePart(part)}
                  >
                    <PartSymbol part={part} />
                    <span className="sd-hlg-part-kind"><VitalPartBadge part={part} />{paletteKind(part)}{isStarterPart(part.partId, shipType) && ' · 初期開発済'}</span>
                    <span className="sd-hlg-part-name">{part.name}</span>
                    {part.category === 'bridge' && <PartRatings part={part} />}
                    <span className="sd-hlg-part-meta">{part.engineType || isSharedDeckPart(part.category) ? footprintLabel(part) + 'マス' : `${part.footprint.w}x${part.footprint.h}`} / {part.weight}t{partSystemMeta(part)}
                      <ArmamentPrice part={part} barrels={slotBarrels(design, part,
                        selectedWeaponSlot != null && !weaponSlots[selectedWeaponSlot]?.part
                          ? selectedWeaponSlot : weaponSlots.find(slot => slot.part === part)?.slot)} />
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
)}
            {installedEngines}
            {sideTab === 'loadout' && (machinery ? <EngineBalancePanel stats={stats} /> : <section className="sd-equipment-dock" aria-label="搭載兵装表">
          <div className="sd-equipment-heading"><strong>{hull.name}</strong><span>搭載 {design.components.length} 基 ／ 重量 {Math.round(stats.totalWeight).toLocaleString()} / {stats.maxWeight.toLocaleString()} t ／ {stats.speed.toFixed(1)} kt</span></div>
            <GroupedLoadoutPanel
              weaponSlots={weaponSlots}
              selectedPartId={selectedComponent?.partId ?? selectedPart?.partId ?? null}
              onSelect={handleSelectGroupedPart}
              onAdd={handleAddGroupedPart}
              onRemove={handleRemoveGroupedPart}
              auxiliaryCards={[...auxiliaries.keys()].map(auxiliaryCard)}
            />
        </section>
)}
            {sideTab === 'stats' && <><WeightGauge totalWeight={stats.totalWeight} maxWeight={stats.maxWeight} /><HLGStatsPanel hull={hull} stats={stats} totalScore={progress.totalScore} /></>}
            {sideTab === 'armor' && <ArmorPlanPanel design={design} stats={stats} onChange={handleArmorChange} />}
          </div>
        </aside>}
      </div>

      {mountedEquipment}
      {comparingEngines && selectedDefinition?.engineType && <EngineUpgradeDialog
        hull={hull} design={design} current={selectedDefinition} count={engineCount} stats={stats}
        choices={upgrades} onApply={upgradeEngine} onClose={() => setComparingEngines(false)} />}
      {editing && <RefitDialog
        title={editedSlot ? `兵装スロット${editedSlot.slot + 1}` : `補助兵装スロット${(auxIndex ?? 0) + 1}`}
        current={editedSlot?.part ?? (editedAux ? HLG_PART_BY_ID[editedAux.partId] ?? null : null)}
        count={targets.length}
        currentBarrels={targets[0]?.barrels}
        choices={availableParts.filter(part => editedSlot ? !!part.type : !auxOverflow && part.category === 'aux')}
        disabledReason={editedSlot ? undefined : refitConflict}
        onApply={applyRefit}
        onAdd={editedSlot?.part && availableParts.includes(editedSlot.part)
          ? part => startSlotPlacement(part, editedSlot.slot, editedSlot.components.at(-1)?.mountHeight)
          : undefined}
        onClose={() => setEditing(null)}
      />}
      <div id="sd-toast" className="sd-toast" aria-live="polite" />
    </div>
  )
}

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tagName = target.tagName.toLowerCase()
  return tagName === 'input' || tagName === 'textarea' || tagName === 'select'
}

function showToast(msg: string) {
  const el = document.getElementById('sd-toast')
  if (!el) return
  el.textContent = msg
  el.classList.add('sd-toast--visible')
  setTimeout(() => el.classList.remove('sd-toast--visible'), 2000)
}
