import { armamentQuote, buyArmaments } from './armament-cost'
import {
  placementTargets,
  symmetricCentres,
  previewDesignMove,
  COPY_PREVIEW_ID,
  type ComponentMovePreview,
} from './design-preview'
import { refitDrawing } from './drawing-frame'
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
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Ship3DPreview } from './Ship3DPreview'
import { availableHulls, canUseHull } from '../game/campaign/hull-research'
import { HomePort } from './HomePort'
import { PortGuide, usePortGuide } from './PortGuide'
import { StationNav, type Destination } from './StationNav'
import { DesignSaves } from './DesignSaves'
import { CampaignPanel } from './CampaignPanel'
import { neededResearch } from './equipment-access'
import { isStarterPart } from './equipment-catalog'
import { initialProgress, type CampaignProgress } from '../game/campaign/progress'
import { WeightGauge } from './WeightGauge'
import { ShipBlueprint, PartSymbol } from './ShipBlueprint'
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
  validateHLGDesign,
  cloneHLGDesign,
  componentRect,
  depthMount,
  turretRing,
  defaultHLGDesign,
  findNearestValidCell,
  hlgCellIsInsideHull,
  hlgCellZones,
  hlgGridSpec,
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
import './ShipPicker.css'
import './LargeScreen.css'
import './DesignArea.css'
import { inDesignArea, isSharedDeckPart } from './design-area'
import { QuickDesign } from './QuickDesign'
import { quickOutfit } from './quick-outfit'
import { optimalOutfit } from './optimal-outfit'
import { type PaletteDragState, type PaletteDropState, HLGGrid } from './HLGGrid'
import {
  CATEGORY_LABEL,
  WEAPON_TYPE_LABEL,
  partSystemMeta,
  groupPaletteParts,
  normalizePartSearch,
  partTypeLabel,
} from './part-palette'
import { HLGStatsPanel, ArmorPlanPanel, armorSelectValue, EngineBalancePanel } from './ShipStats'
import { GroupedLoadoutPanel, WeaponSlotStrip } from './LoadoutPanel'
import { adjustableMount, BarrelPicker, barrelLabel, refitName, ArmamentPrice, RefitDialog } from './WeaponRefit'
import { type WeaponSlotItem, availableSlot, weaponSlotItems, preferredCellForGroupedPart } from './weapon-slots'
import { componentAtCell, nextRotation } from './grid-selection'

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

const SHIP_OPTIONS: { type: PlayerShipType; name: string }[] = [
  { type: 'destroyer', name: '駆逐艦' },
  { type: 'cruiser', name: '巡洋艦' },
  { type: 'battleship', name: '戦艦' },
]

function PartRatings({ part }: { part: HLGPartDefinition }) {
  const rows = systemRows(partRatings(part.partId))
  return <span className="sd-part-ratings">{rows.map(row => `${row.label} ${row.bonus}`).join(' ／ ')}</span>
}

export function ShipDesigner({ move, onPlaced, onRemoved, onClose, onConfirm, initialResult = null, startAtPort = true, stage: initialStage = 1, campaign, onCampaignChange }: Props) {
  const [progress, setProgress] = useState(() => campaign ?? { ...initialProgress(), stage: initialStage, unlocked: initialStage })
  const [saveFailed, setSaveFailed] = useState(false)
  const changeCampaign = (next: CampaignProgress) => {
    setProgress(next)
    setSaveFailed(onCampaignChange?.(next) === false)
  }
  // Replaying an earlier stage keeps all earned hulls and the current design.
  const [initialHull] = useState(() => {
    const options = SHIP_OPTIONS.flatMap(({ type }) => availableHulls(progress, type))
    return options.find(h => h.templateId === initialResult?.templateId && h.shipType === initialResult.shipType)
      ?? options[savedHullIndex(options, 1)] ?? options[0]!
  })
  const initialShipType = initialHull.shipType
  const canResume = initialHull.templateId === initialResult?.templateId && initialResult.shipType === initialShipType
  const initialDesign = canResume
    ? createDesignFromPrepResult(initialResult) : loadDesignerState(initialHull, 1, progress).design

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
  const hullDrafts = useRef(new Map<string, HLGDesign>())
  const { design, setDesign, resetDesign, undo, redo, canUndo, canRedo } = useDesignHistory(createDesignForHull(initialHull, initialDesign))
  const [sideTab, setSideTab] = useState<'quick' | 'parts' | 'loadout' | 'stats' | 'armor'>('quick')
  const quick = sideTab === 'quick'
  const [notice, setNotice] = useState('')

  const [partSearch, setPartSearch] = useState('')
  const [movePreview, setMovePreview] = useState<ComponentMovePreview | null>(null)
  const [ctrlCopyMode, setCtrlCopyMode] = useState(false)
  const [drawingView, setDrawingView] = useState<'plan' | 'dock'>('plan')
  const [expandPlan, setExpandPlan] = useState(false)
  const expanded = quick && drawingView === 'plan' && expandPlan
  const [machinery, setMachinery] = useState(false)
  const [mirrorPlacement, setMirrorPlacement] = useState(true)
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
  const [draggingPartId, setDraggingPartId] = useState<string | null>(null)
  const [paletteDrag, setPaletteDrag] = useState<PaletteDragState | null>(null)
  const [paletteDrop, setPaletteDrop] = useState<PaletteDropState | null>(null)
  const paletteDragRef = useRef<PaletteDragState | null>(null)
  const paletteDropIdRef = useRef(0)
  const [saveSlot, setSaveSlot] = useState<DesignSaveSlot>(initialResult?.saveSlot ?? 1)
  const deployRequest = useRef<(() => void) | null>(null)

  const shipChoices = useMemo(() => SHIP_OPTIONS.map(option => {
    const hulls = availableHulls(progress, option.type)
    const groups = new Map<string, typeof hulls>()
    for (const item of hulls) {
      const label = item.national ? item.className : option.name
      const group = groups.get(label)
      if (group) group.push(item)
      else groups.set(label, [item])
    }
    return { ...option, hulls, groups }
  }), [progress])
  const hulls = shipChoices.find(option => option.type === shipType)!.hulls
  const hull = hulls.find(h => h.templateId === design.hullTemplateId) ?? hulls[0]!
  const standard = useMemo(() => defaultHLGDesign(hull), [hull])
  const quote = useMemo(() => armamentQuote(design, standard, progress.armaments), [design, standard, progress.armaments])
  const { stats, lockedSlot } = useMemo(() => {
    const base = calcStats(design, hull)
    const locked = [...new Set(design.components.map(c => c.partId))].flatMap(id => {
      const requirement = neededResearch(id, hull.shipType, progress)
      return requirement ? [{ id, message: `${HLG_PART_BY_ID[id]?.name}は「${requirement}」で解禁` }] : []
    })
    const first = locked[0]
    if (!first) return { stats: base, lockedSlot: undefined }
    return {
      stats: { ...base, canDeploy: false, warnings: [...locked.map(item => item.message), ...base.warnings] },
      lockedSlot: design.components.find(item => item.partId === first.id)?.weaponSlot,
    }
  }, [design, hull, progress])
  const query = normalizePartSearch(partSearch)
  const collapsedPaletteGroups = query ? collapsedResults : collapsedFamilies
  const availableParts = useMemo(
    () => HLG_PARTS.filter(part => part.allowedShipClasses.includes(shipType) && !neededResearch(part.partId, shipType, progress)),
    [shipType, progress],
  )
  const canMirror = useCallback((component: HLGComponentInstance) => {
    const part = HLG_PART_BY_ID[component.partId]
    return !!part?.type && availableParts.includes(part)
  }, [availableParts])
  const mirrorMove = useCallback((source: HLGComponentInstance, cell: HLGCell) =>
    mirrorPlacement && (!!oppositeWeapon(hull, design, source) ||
      (canMirror(source) && source.cell.c !== cell.c)),
  [mirrorPlacement, canMirror, hull, design])
  const drawingDesign = useMemo(() => {
    if (movePreview && !movePreview.copying) {
      const source = design.components.find(c => c.instanceId === movePreview.instanceId)
      if (source && mirrorMove(source, movePreview.cell)) {
        return mirrorWeaponEdit(hull, design, source, movePreview.cell, true).design
      }
    }
    return previewDesignMove(design, movePreview, hlgGridSpec(hull))
  }, [design, movePreview, hull, mirrorMove])
  const refitLines = useMemo(() => refitDrawing(hull, drawingDesign, progress.refits), [hull, drawingDesign, progress.refits])
  const blocked = useMemo(() => gunObstructions(hull, drawingDesign), [hull, drawingDesign])
  const blockedIds = [...blocked.keys()]
  const activeId = movePreview?.copying ? COPY_PREVIEW_ID : selectedComponentId
  const blockedIndex = blockedIds.indexOf(activeId ?? '')
  const obstruction = blocked.get(blockedIds[Math.max(0, blockedIndex)] ?? '')
  const areaParts = useMemo(() => availableParts.filter(part => inDesignArea(part.category, machinery)),
    [availableParts, machinery])
  const visibleParts = useMemo(
    () => areaParts.filter(part => (partFilter === 'all' || part.category === partFilter) &&
      (!query ||
        [part.name, part.weaponFamily, partTypeLabel(part)].some(value => value && normalizePartSearch(value).includes(query)))),
    [areaParts, partFilter, query],
  )
  const lockedMatch = query && !visibleParts.length && HLG_PARTS.find(part =>
    inDesignArea(part.category, machinery) && part.allowedShipClasses.includes(shipType) && (partFilter === 'all' || part.category === partFilter) &&
    [part.name, part.weaponFamily, partTypeLabel(part)].some(value => value && normalizePartSearch(value).includes(query)))
  const auxiliaryOnly = partFilter === 'aux' || (visibleParts.length > 0 && visibleParts.every(part => part.category === 'aux'))
  const paletteGroups = useMemo(() => groupPaletteParts(visibleParts), [visibleParts])
  const selectedPart = selectedPartId ? HLG_PART_BY_ID[selectedPartId] : undefined
  const placementPart = draggingPartId ? HLG_PART_BY_ID[draggingPartId] ?? selectedPart : selectedPart
  const { centerC, topR, cols } = hlgGridSpec(hull)
  const placedParts = useMemo(() => design.components.filter(item => item.category !== 'aux' && inDesignArea(item.category, machinery))
    .sort((a, b) => a.cell.r - b.cell.r || a.cell.c - b.cell.c), [design.components, machinery])
  const selectedComponent = design.components.find(component => component.instanceId === selectedComponentId) ?? null
  // The engine view switches to the deck for both shared structures.
  const areaCategory = placementPart?.category ?? selectedComponent?.category ?? partFilter
  const layer = machinery && !isSharedDeckPart(areaCategory) ? 'internal' : 'deck'
  const selectedDefinition = selectedComponent && HLG_PART_BY_ID[selectedComponent.partId]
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
  const partner = selectedComponent && oppositeWeapon(hull, design, selectedComponent)
  const selectedMate = mirrorPlacement && !movePreviewCopy && !placementPart ? partner : null
  const mateId = selectedMate?.instanceId
  // Pointer movement changes the ghost, not the set of legal cells.
  const validCells = useMemo(() => {
    const valid = new Set<number>()
    const source = placementPart ? null : selectedComponent
    const part = placementPart ?? selectedDefinition
    if (!part || part.category === 'aux' || (!source && part.type && selectedPlacementSlot == null)) return valid
    const spec = hlgGridSpec(hull)
    const base = source && !movePreviewCopy
      ? { ...design, components: design.components.filter(item => item !== source && item !== selectedMate) }
      : design
    const slot = source ? source.weaponSlot : selectedPlacementSlot ?? undefined
    const height = source ? source.mountHeight : placementHeight
    const barrels = source?.barrels ?? slotBarrels(design, part, slot)
    for (let r = 0; r < spec.rows; r++) {
      for (let c = 0; c < spec.cols; c++) {
        const cell = { c, r }
        if (!hlgCellIsInsideHull(hull, cell)) continue
        const rotation = placementRotation(spec, part, cell, source?.rotation ?? copyRotation)
        if (!canPlaceHLGPart(hull, base, part, cell, rotation, slot, height, barrels)) continue
        if (selectedMate && source && mirrorWeaponEdit(hull, design, source, cell, true).status === 'blocked') continue
        valid.add(r * spec.cols + c)
      }
    }
    return valid
  }, [hull, design, placementPart, selectedComponent, selectedDefinition, selectedPlacementSlot, placementHeight, selectedMate, movePreviewCopy, copyRotation])

  const legalCells = useMemo(() => {
    const part = placementPart ?? selectedDefinition
    if (!part?.type || !validCells.size || !mirrorPlacement) return validCells
    const spec = hlgGridSpec(hull)
    const rotation = placementRotation(spec, part, { c: centerC, r: 0 }, selectedComponent?.rotation ?? copyRotation)
    const footprint = rotateFootprint(part.footprint, rotation)
    const installed = design.components.filter(item => item.partId === part.partId &&
      ((item !== selectedComponent && item !== selectedMate) || movePreviewCopy)).map(item => item.cell)
    return symmetricCentres(validCells, spec, footprint, installed, !!part.type)
  }, [placementPart, selectedDefinition, validCells, mirrorPlacement, hull, centerC, selectedComponent, selectedMate, copyRotation, design, movePreviewCopy])
  // Empty space is only a visual guide. Snapping always uses the selected part's legal cells.
  const vacantCells = useMemo(() => {
    if (!machinery && (placementPart || selectedDefinition)) return
    const spec = hlgGridSpec(hull)
    const active = placementPart ?? selectedDefinition
    if (machinery && active && isSharedDeckPart(active.category)) {
      // Tubes and barrels can extend past the occupied deck cells.
      const rotation = placementRotation(spec, active, { c: spec.centerC, r: 0 }, selectedComponent?.rotation ?? copyRotation)
      return new Set(placementTargets(legalCells, spec.cols, rotateFootprint(active.footprint, rotation)).keys())
    }
    const free = new Set<number>()
    for (let r = 0; r < spec.rows; r++) {
      if (machinery && !hlgCellZones(hull, { c: spec.centerC, r }).includes('mid')) continue
      for (let c = 0; c < spec.cols; c++) {
        if (hlgCellIsInsideHull(hull, { c, r })) free.add(r * spec.cols + c)
      }
    }
    for (const component of design.components) {
      if ((component === selectedComponent || component === selectedMate) && !movePreviewCopy) continue
      const part = HLG_PART_BY_ID[component.partId]
      if (!part || part.category === 'aux') continue
      const rect = designerLayerForPart(part) === layer ? componentRect(component, part)
        : layer === 'internal' ? turretRing(component, part) : null
      if (!rect) continue
      for (let r = Math.floor(rect.top); r < rect.top + rect.h; r++) {
        for (let c = Math.max(0, Math.floor(rect.left)); c < Math.min(spec.cols, rect.left + rect.w); c++) {
          free.delete(r * spec.cols + c)
        }
      }
    }
    return free
  }, [placementPart, selectedDefinition, selectedComponent, selectedMate, movePreviewCopy, hull, design, layer, machinery, legalCells, copyRotation])
  const centreTrack = legalCells.size > 0 && Array.from(legalCells).every(index => index % cols === centerC)
  const placementHint = !selectedPart ? ''
    : legalCells.size && copying ? `${copyLabel}中　緑のマスをクリック`
    : legalCells.size && depthMount(selectedPart) === 'stern' ? '投射方向に障害物のない艦尾に配置'
    : legalCells.size && depthMount(selectedPart) === 'rocket' ? '投射方向に障害物のない艦首・舷側に配置'
    : centreTrack ? '中心線に吸着して連続配置'
    : legalCells.size ? (selectedPart.type ? '緑のマスに連続配置' : '枠が緑の区画に収まる位置に配置')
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
    paletteDragRef.current = paletteDrag
  }, [paletteDrag])

  useEffect(() => {
    if (!paletteDrag) return
    const handlePointerMove = (event: PointerEvent) => {
      setPaletteDrag(current => current ? { ...current, x: event.clientX, y: event.clientY } : null)
    }
    const finishPaletteDrag = (event: PointerEvent) => {
      const current = paletteDragRef.current
      if (current && event.type === 'pointerup') {
        setPaletteDrop({ partId: current.partId, x: event.clientX, y: event.clientY, id: ++paletteDropIdRef.current })
      }
      setPaletteDrag(null)
      setDraggingPartId(null)
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', finishPaletteDrag, { once: true })
    window.addEventListener('pointercancel', finishPaletteDrag, { once: true })
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', finishPaletteDrag)
      window.removeEventListener('pointercancel', finishPaletteDrag)
    }
  }, [paletteDrag])

  const selectComponent = (instanceId: string | null) => {
    setMovePreview(null)
    setNotice('')
    setSelectedComponentId(instanceId)
    setPlacement(null)
    const component = instanceId ? design.components.find(item => item.instanceId === instanceId) : null
    setSelectedWeaponSlot(component?.weaponSlot ?? null)
  }

  const clearSelection = useCallback(() => {
    setSelectedComponentId(null)
    setPlacement(null)
    setSelectedWeaponSlot(null)
    setMovePreview(null)
    setNotice('')
  }, [])

  const replaceDesign = useCallback((next: HLGDesign, clearHistory = false) => {
    clearSelection()
    if (clearHistory) resetDesign(next)
    else setDesign(cloneHLGDesign(next))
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
    changeMode(quick ? 'quick' : 'parts')
    if (selectedComponent && isSharedDeckPart(selectedComponent.category)) selectComponent(selectedComponent.instanceId)
    setMachinery(engine)
    setDrawingView('plan')
    setPlacementHeight(0)
  }

  const autoOutfit = () => {
    const next = optimalOutfit(hull, design, availableParts)
    if (!next) {
      setNotice('配置できませんでした。装甲と補助兵装の重量・配置・開発状況を確認してください。')
      return
    }
    onPlaced?.()
    replaceDesign(next)
    setDrawingView('plan')
    setMachinery(false)
    const after = calcStats(next, hull)
    setNotice(`おまかせ配置完了。火力 ${after.totalFirepower} ／ 対空力 ${after.totalAntiAir} ／ 速力 ${after.speed.toFixed(1)} kt`)
  }

  const addQuick = (role: Parameters<typeof quickOutfit>[2]) => {
    if (!stats.canDeploy) {
      setNotice('先に設計を修正してください。標準配置にも戻せます。')
      return
    }
    const result = quickOutfit(hull, design, role)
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
        aria-label={part.name + (replacing ? 'に換装' : 'を装備')} disabled={full || !availableParts.includes(part) || !!(part.seriesId && last)} onClick={equip}>
        <PartSymbol part={part} />
        <span className="sd-hlg-part-kind">{full ? '補助兵装の空きなし' : replacing ? '換装' : last ? (part.seriesId ? '' : '＋ 装備　') + equipped.length + '基搭載中' : '＋ 装備　未装備'}</span>
        <span className="sd-hlg-part-name">{part.name}</span>
        <PartRatings part={part} />
        <span className="sd-hlg-part-meta">内装 ／ {part.weight}t{partSystemMeta(part)}<ArmamentPrice part={part} /></span>
      </button>
      {last && sideTab === 'loadout' && <button type="button" data-remove-aux={part.partId} aria-label={part.name + 'を1基外す'} onClick={remove}>外す</button>}
    </div>
  }

  const choosePart = (part: HLGPartDefinition) => {
    if (selectedWeaponSlot != null && weaponSlots[selectedWeaponSlot]?.part) setSelectedWeaponSlot(null)
    setPlacement({ partId: part.partId })
    setSelectedComponentId(null)
  }

  const handleSelectHull = (templateId: string) => {
    const options = shipChoices.flatMap(option => option.hulls)
    const nextHull = options.find(item => item.templateId === templateId)
    if (!nextHull || nextHull === hull) return
    hullDrafts.current.set(hull.templateId, design)
    const draft = hullDrafts.current.get(nextHull.templateId)
    const saved = options[savedHullIndex(options, saveSlot)]
    setShipType(nextHull.shipType)
    const enlarged = !draft && saved !== nextHull ? enlargeDesign(hull, nextHull, design) : null
    replaceDesign(draft ?? enlarged ?? loadDesignerState(nextHull, saveSlot, progress).design, true)
    if (enlarged) setNotice('船体を大型化し、現在の装備を引き継ぎました。')
    else if (!draft && saved !== nextHull) setNotice('標準配置を表示中。「艦船選択」で元の艦に戻ると編集を続けられます。')
    setMachinery(false)
    setPlacementHeight(0)
    setPartSearch('')
    setPartFilter('all')
    setSideTab(quick ? 'quick' : 'parts')
  }

  const isGreenCell = ({ c, r }: HLGCell, cells = legalCells) => {
    return c >= 0 && c < cols && cells.has(r * cols + c)
  }

  const handleGridClick = (cell: HLGCell) => {
    if (ctrlTarget) {
      handleCopyComponent(ctrlTarget.instanceId, cell)
      return
    }
    if (!selectedPart) {
      if (selectedComponent && isGreenCell(cell)) {
        handleMoveComponent(selectedComponent.instanceId, cell)
        return
      }
      const hit = componentAtCell(design, cell, undefined, layer)
      selectComponent(hit && inDesignArea(hit.category, machinery) ? hit.instanceId : null)
      return
    }
    handlePlacePart(selectedPart.partId, cell, 'click')
  }

  const placeSuggested = () => {
    if (!selectedPart || !legalCells.size) return
    const spec = hlgGridSpec(hull)
    const preferred = preferredCellForGroupedPart(hull, selectedPart)
    if (copying) {
      for (const item of design.components) {
        if (item.partId !== selectedPart.partId) continue
        const mate = mirroredPlacementCell(hull, item.cell)
        if (mate && isGreenCell(mate)) return handleGridClick(mate)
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
    handleGridClick(candidate)
  }

  const handlePlacePart = (partId: string, cell: HLGCell, intent: 'click' | 'drop' | 'auto' = 'drop'): boolean => {
    const part = HLG_PART_BY_ID[partId]
    if (!part || part.category === 'aux' || !availableParts.includes(part)) return false
    const isCopy = copying && selectedPartId === partId
    const rotation = placementRotation(hlgGridSpec(hull), part, cell, isCopy ? copyRotation : undefined)
    const weaponSlot = resolveWeaponSlotForPart(part)
    if (weaponSlot === null) return false
    const allowed = intent === 'auto' || (placementPart?.partId === partId && isGreenCell(cell))
    const components = allowed
      ? makePlacementComponents(hull, design, part, cell, rotation, weaponSlot, intent !== 'auto' && mirrorPlacement && !isSharedDeckPart(part.category), placementHeight)
      : []
    const component = components[0]
    if (!component) {
      const existing = !isCopy && intent === 'click' && componentAtCell(design, cell, undefined, layer)
      if (existing && inDesignArea(existing.category, machinery)) selectComponent(existing.instanceId)
      else showToast(placementIssue(hull, design, part, cell, rotation, weaponSlot, placementHeight) ?? '緑のマスに配置してください')
      return false
    }
    setDesign(prev => ({
      ...prev,
      components: [...prev.components, ...components],
    }))
    if (!isCopy) {
      const single = quick && intent === 'auto'
      setPlacement(single ? null : { partId })
      setSelectedComponentId(single ? component.instanceId : null)
    }
    onPlaced?.()
    showToast(`${part.name}を${components.length}基${isCopy ? 'コピー' : '追加'}しました`)
    if (isCopy && placement?.copyOnce) clearSelection()
    else if (weaponSlot != null) setSelectedWeaponSlot(weaponSlot)
    return true
  }

  const addStructure = (part: HLGPartDefinition) => {
    const spec = hlgGridSpec(hull)
    const preferred = { c: spec.centerC, r: spec.topR + Math.round(spec.lengthCells / 2) }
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
    setDraggingPartId(part.partId)
    setPaletteDrop(null)
    setPaletteDrag({ partId: part.partId, x: event.clientX, y: event.clientY })
  }

  const tryAdjustSelection = (change: { rotation: HLGRotation } | { mountHeight: number }) => {
    if (!selectedComponent || !selectedDefinition) return
    const first = { ...selectedComponent, ...change }
    const mate = selectedMate && { ...selectedMate, ...('rotation' in change
      ? { rotation: mirroredRotation(selectedDefinition, change.rotation) }
      : change) }
    const components = design.components.map(item => {
      if (item === selectedComponent) return first
      if (mate && item === selectedMate) return mate
      return item
    })
    // Check each mount against the final pose of the other, never its previous pose.
    for (const item of mate ? [first, mate] : [first]) {
      const without = { ...design, components: components.filter(other => other !== item) }
      const issue = placementIssue(hull, without, selectedDefinition, item.cell, item.rotation,
        item.weaponSlot, item.mountHeight, item.barrels)
      if (issue) return issue
    }
    setDesign({ ...design, components })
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

  const handleHeightChange = (value: number) => {
    if (!isGunMount(selectedDefinition?.type)) return
    const issue = tryAdjustSelection({ mountHeight: normalizedMountHeight(value) })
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

  const handleMoveComponent = (instanceId: string, cell: HLGCell, nudge = false): boolean => {
    const component = design.components.find(item => item.instanceId === instanceId)
    const part = component ? HLG_PART_BY_ID[component.partId] : undefined
    if (!component || !part || (component.cell.c === cell.c && component.cell.r === cell.r)) return false
    const without = { ...design, components: design.components.filter(item => item !== component && item !== selectedMate) }
    const rotation = placementRotation(hlgGridSpec(hull), part, cell, component.rotation)
    const issue = placementIssue(hull, without, part, cell, rotation, component.weaponSlot, component.mountHeight, component.barrels)
    if (issue) {
      showToast(issue)
      return false
    }
    if (selectedComponent !== component || placementPart || movePreviewCopy || !isGreenCell(cell, nudge ? validCells : legalCells)) return false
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
    handleMoveComponent(selectedComponent.instanceId, { c: c + dc, r: r + dr }, true)
  }
  const handleCopyComponent = (instanceId: string, cell: HLGCell): boolean => {
    const component = design.components.find(item => item.instanceId === instanceId)
    const part = component ? HLG_PART_BY_ID[component.partId] : undefined
    if (!component || !part || !availableParts.includes(part)) return false
    const rotation = placementRotation(hlgGridSpec(hull), part, cell, component.rotation)
    if (selectedComponent !== component || placementPart || !movePreviewCopy || !isGreenCell(cell)) return false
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
    const component = { ...makeComponent(part, cell, placementRotation(hlgGridSpec(hull), part, cell), slotIndex), barrels: slotBarrels(design, part, slotIndex), mountHeight: height }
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
  const targets = editedSlot?.components ?? (editedAux ? [editedAux] : [])
  const refitWeapon = (slot: WeaponSlotItem, part: HLGPartDefinition, requestedBarrels?: number, inline = false): string => {
    if (!availableParts.includes(part)) return 'この艦に搭載できない装備です'
    let next: HLGDesign
    const spec = hlgGridSpec(hull)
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
    const issue = validateHLGDesign(hull, next)[0]
    if (issue) return issue
    if (calcStats(next, hull).totalWeight > stats.maxWeight) return '重量超過です。軽い兵装を選んでください'
    if (inline) {
      setDesign(next)
      setNotice('')
      const label = slot.part === part ? barrelLabel(barrels ?? 1) : refitName(part, barrels)
      showToast(`スロット${slot.slot + 1}の${slot.count}基を${label}に変更しました`)
    } else {
      replaceDesign(next)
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
    const weaponIds = new Set(HLG_PARTS.filter(part => part.type).map(part => part.partId))
    setDesign(prev => ({
      ...prev,
      components: prev.components.filter(component => !weaponIds.has(component.partId)),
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

  const confirmDeploy = () => {
    const purchased = buyArmaments(progress, quote)
    if (!purchased) return '資金不足です。兵装を減らしてください。'
    if (purchased !== progress) {
      if (onCampaignChange?.(purchased) === false) return '購入情報を保存できません。資金は引き落としていません。'
      setProgress(purchased)
      setSaveFailed(false)
    }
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
    if (step !== 'design' && step !== 'port') return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('.sd-root :popover-open')) return
      if (event.repeat || isTextEntryTarget(event.target) || document.querySelector('dialog[open]')) return
      if (step === 'port' && event.code !== 'Space') return
      if (quick && !machinery && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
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
  const saves = <DesignSaves design={design} progress={progress} slot={saveSlot} quote={quote}
    onSlot={slot => { if (slot !== saveSlot) hullDrafts.current.clear(); setSaveSlot(slot) }}
    onLoad={loadBlueprint} onDeploy={confirmDeploy} onMessage={showToast} deployRequest={deployRequest} />

  if (step !== 'design') {
    return <div className="sd-root">
      <HomePort progress={progress} ship={hull.name}
        guide={step === 'port' && tip} recommended={guide.next?.[0]}
        flagship={<Ship3DPreview inPort hull={hull} design={design} refits={progress.refits} armorBonus={stats.armorDefense} />}
        speed={stats.speed} ready={stats.canDeploy}
        saves={saves} onSelect={visit} onDeploy={handleDeploy} onTitle={onClose} />
      {step !== 'port' && <CampaignPanel key={step} panel={step} onSelect={visit} guide={tip}
        design={design} shipType={shipType} progress={progress} onChange={changeCampaign} saveFailed={saveFailed} />}
      <div key={hull.templateId} id="sd-toast" className="sd-toast" aria-live="polite" />
    </div>
  }

  return (
    <div className="sd-root sd-root--design">
      <header className="sd-header">
        <StationNav current="design" onSelect={visit} />
        <div className="sd-header-actions">
          {saves}
          {onConfirm && <button className="sd-btn sd-btn-deploy" data-ready={stats.canDeploy} onClick={handleDeploy}>{stats.canDeploy ? '出撃' : '要修正'}</button>}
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
            <label className="sd-ship-picker">艦船選択
              <select aria-label="艦船選択" value={hull.templateId} onChange={event => handleSelectHull(event.target.value)}>
                {shipChoices.map(option => option.hulls.length
                  ? [...option.groups].map(([label, items]) => <optgroup key={label} label={label}>
                      {items.map(item => <option key={item.templateId} value={item.templateId}>{item.name}</option>)}
                    </optgroup>)
                  : <option key={option.type} disabled value={option.type}>{option.name}（艦種開発で解禁）</option>)}
              </select>
            </label>
            <div role="group" aria-label="表示切替">
              <button type="button" aria-pressed={drawingView === 'plan' && !expanded} onClick={() => { setDrawingView('plan'); setExpandPlan(false) }}>配置図</button>
              {quick && <button type="button" className="sd-expand-plan" aria-pressed={expanded}
                onClick={() => { setDrawingView('plan'); setExpandPlan(true) }}>上面拡大</button>}
              <button type="button" aria-pressed={drawingView === 'dock'} onClick={() => setDrawingView('dock')}>3Dドック</button>
            </div>
            {quick && !selectedPart && !machinery && placedParts.length > 0 && (
              <label className="sd-part-picker">部品選択
                <select value={selectedComponent?.instanceId ?? ''} onChange={event => {
                  selectComponent(event.target.value || null)
                  setDrawingView('plan')
                }}>
                  <option value="">図から選ぶ</option>
                  {placedParts.map(item => {
                    const side = item.cell.c === centerC ? '中央' : item.cell.c < centerC ? '左舷' : '右舷'
                    return <option key={item.instanceId} value={item.instanceId}>
                      {HLG_PART_BY_ID[item.partId]?.name} ／ {side}・艦首から{item.cell.r - topR + 1}列目
                    </option>
                  })}
                </select>
              </label>
            )}
            {selectedPart && isGunMount(selectedPart.type) && <label>新規砲台高 <select aria-label="新規砲台高" value={placementHeight} onChange={event => setPlacementHeight(Number(event.target.value))}>{GUN_MOUNT_HEIGHTS.map(height => <option key={height} value={height}>{height} m</option>)}</select></label>}
            {((selectedPart && !isSharedDeckPart(selectedPart.category)) || (selectedComponent && (partner || canMirror(selectedComponent)))) && <label><input type="checkbox" checked={mirrorPlacement} onChange={event => setMirrorPlacement(event.target.checked)} /> 左右対称配置</label>}
            {selectedComponent && canMirror(selectedComponent) && mirroredPlacementCell(hull, selectedComponent.cell) &&
              !partner &&
              <button type="button" data-placement-action="" onClick={() => applyMirror(selectedComponent)}>反対舷に複製</button>}
          </div>
          <div className={selectedPart && !selectedComponent ? "sd-selection-toolbar sd-placing" : "sd-selection-toolbar"} aria-label="選択部品の調整">
            {selectedComponent ? <>
              <strong>{quick && selectedSlot && <b className="sd-slot-number">{selectedSlot.slot + 1}</b>}{selectedDefinition?.name}{selectedMate && ' ×2'}</strong>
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
                {selectedDefinition && selectedDefinition.fixedRotation == null && !depthMount(selectedDefinition) && <button type="button" onClick={handleRotate}><span className="sd-direction" aria-hidden="true">↻ </span>回転</button>}
                <button type="button" data-placement-action="" onClick={() => handleNudge(0, 1)} aria-label="艦尾へ移動">←<span className="sd-direction">艦尾</span></button>
                <button type="button" data-placement-action="" onClick={() => handleNudge(0, -1)} aria-label="艦首へ移動">→<span className="sd-direction">艦首</span></button>
                <button type="button" data-placement-action="" onClick={() => handleNudge(-1, 0)} aria-label="左舷へ移動">↑<span className="sd-direction">左舷</span></button>
                <button type="button" data-placement-action="" onClick={() => handleNudge(1, 0)} aria-label="右舷へ移動">↓<span className="sd-direction">右舷</span></button>
                {isGunMount(HLG_PART_BY_ID[selectedComponent.partId]?.type) && <label>高さ <select aria-label="選択砲台の高さ" value={normalizedMountHeight(selectedComponent.mountHeight)} onChange={event => handleHeightChange(Number(event.target.value))}>{GUN_MOUNT_HEIGHTS.map(height => <option key={height} value={height}>{height}m</option>)}</select></label>}
                <button type="button" className="sd-selection-delete" onClick={() => removeComponent(selectedComponent, selectedMate)}>{selectedMate ? '2基を削除' : '削除'}</button>
              </div>
            </> : selectedPart ? <><strong>{selectedPart.name}　{placementHint}</strong>{legalCells.size > 0 && <button type="button" data-placement-action="" onClick={placeSuggested}>{copying ? '候補にコピー' : '候補に置く'}</button>}<button type="button" onClick={clearSelection}>{copying ? 'コピーを終了' : '配置を終了'}</button></> : <><strong className="sd-context">{quick ? '① 部品を選ぶ　② 上面図の緑のマスに置く' : machinery ? '中央部のみ配置可　主缶・主機は船内、煙突・艦橋は甲板' : sideTab === 'parts' && auxiliaryOnly ? '補助兵装は選ぶだけで装備できます。配置は不要です' : '① 部品を選ぶ　② 上面図の緑のマスに置く'}</strong></>}
          </div>
          <div className="sd-fire-status" role="status">
          {machinery ? <span>機関出力 {stats.powerProvided} / 必要 {stats.powerRequired}　排煙 {stats.smokeProvided} / 必要 {stats.smokeRequired}　速力 {stats.speed.toFixed(1)} kt</span>
          : obstruction ? <div className="sd-fire-warning">
            <button type="button" onClick={() => selectComponent(blockedIds[(blockedIndex + 1) % blocked.size]!)}>
              射線遮蔽 × {blocked.size}基　{blockedIndex < 0 ? '選択' : blocked.size > 1 ? '次の砲' : '選択中'}
            </button>
            <span>{obstruction.gun.name}（{obstruction.gun.height}m）　{obstruction.blockers.map(({ direction, target }) => direction + "を" + target.name + "（" + target.height + "m）が遮蔽").join(" ／ ")}　砲台高・位置を調整</span>
          </div> : <span className="sd-clear-fire">主砲・副砲　前方・後方の射線遮蔽なし</span>}
          </div>
          <div className="sd-hlg-stage" data-expanded={expanded}>
            {drawingView === 'dock'
              ? <Ship3DPreview hull={hull} design={drawingDesign} refits={progress.refits} armorBonus={stats.armorDefense} />
              : <ShipBlueprint legalCells={legalCells} vacantCells={vacantCells} machinery={machinery} hull={hull} design={drawingDesign} refitSide={refitLines.side}
                mateId={mateId} planLayer={setSideLayer} placement={sidePlacement} onPlace={handleGridClick}
                selectedId={activeId} onSelect={selectComponent} onMovePreview={setMovePreview} onMove={handleMoveComponent}
                onStartCopy={startCopy} onCopy={handleCopyComponent} />}
            <div className="sd-drawing-caption"><span>PLAN / {layer === 'deck' ? (machinery ? '甲板・煙突・艦橋' : '上面・上部構造') : '船内機関　◎ 砲塔旋回部'}</span>{vacantCells && !legalCells.size && <span className="sd-legal-key">空きマス {vacantCells.size}</span>}{legalCells.size > 0 && <span className="sd-legal-key">{copying ? copyLabel : placementPart ? '連続配置' : movePreviewCopy ? '複製先' : '移動先'} {legalCells.size}か所{centreTrack ? '・中心線' : legalCells.size < validCells.size ? '・左右対称に吸着' : ''}</span>}<span>← 艦尾　左舷 ↑ / 右舷 ↓　艦首 →</span></div>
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
              validCells={validCells}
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
            : selectedPart ? '緑のマスに自動吸着　／　クリックで連続配置　／　Escで終了'
            : selectedComponent ? 'クリックで移動　／　Ctrlでコピー先を選択　／　Escで中止'
            : quick ? 'クリックで編集　／　ドラッグで移動　／　Ctrl＋クリックでコピー'
            : '緑のマスに配置　／　赤枠は干渉　／　ドラッグで移動　／　Escで中止'}</div>
        </main>

        <aside key={machinery ? 'machinery' : 'weapons'} className="sd-inspector" aria-label="設計パネル">
          {quick ? <QuickDesign stage={progress.stage} hull={hull} design={design} stats={stats} cost={quote.total} credits={progress.credits}
            lockedSlot={lockedSlot} onRefit={handleSelectWeaponSlot} feedback={notice}
            machinery={machinery} areaParts={areaParts} selectedId={copying ? null : selectedPartId}
            onAdd={addQuick} onAuto={autoOutfit} onAddPart={addStructure}
            onPick={(part, event, height, slot) => {
              if (event && (event.button !== 0 || event.pointerType === 'touch')) return
              if (event) handlePartPointerDown(event, part)
              else choosePart(part)
              setNotice('')
              setMovePreview(null)
              setDrawingView('plan')
              setSelectedWeaponSlot(slot ?? null)
              setPlacementHeight(height ?? 0)
            }} /> : <>
          <div className="sd-inspector-tabs" role="group" aria-label="設計パネル切替">
            {([['parts', '部品'], ['loadout', machinery ? '出力' : '搭載'], ['stats', '性能'], ['armor', '防御']] as const).map(([key, label]) => <button type="button" key={key} id={`sd-tab-${key}`} aria-pressed={sideTab === key} aria-controls="sd-inspector-content" onClick={() => { clearSelection(); setSideTab(key) }}>{label}{key === 'stats' && stats.warnings.length > 0 ? ` (${stats.warnings.length})` : ''}</button>)}
          </div>
          <div className="sd-inspector-content" id="sd-inspector-content" role="region" aria-labelledby={`sd-tab-${sideTab}`}>
            {sideTab === 'parts' && (<div className="sd-parts-pane">
          <div className="sd-part-search">
            <select aria-label="部品の分類" value={partFilter} onChange={event => {
              clearSelection()
              const category = event.target.value as keyof typeof CATEGORY_LABEL
              setPartFilter(category)
              setPartSearch('')
            }}>
              {Object.entries(CATEGORY_LABEL).map(([key, label]) =>
                (key === 'all' || areaParts.some(part => part.category === key)) &&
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
                    <span className="sd-hlg-part-kind">{partTypeLabel(part)}{isStarterPart(part.partId, shipType) && ' · 初期開発済'}</span>
                    <span className="sd-hlg-part-name">{part.name}</span>
                    {part.category === 'bridge' && <PartRatings part={part} />}
                    <span className="sd-hlg-part-meta">{part.footprint.w}x{part.footprint.h} / {part.weight}t{partSystemMeta(part)}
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
            {sideTab === 'stats' && <><WeightGauge totalWeight={stats.totalWeight} maxWeight={stats.maxWeight} /><HLGStatsPanel stats={stats} /></>}
            {sideTab === 'armor' && <ArmorPlanPanel design={design} stats={stats} onChange={handleArmorChange} />}
          </div>
          </>}
        </aside>
      </div>

      {machinery ? <section className="sd-installed-engines" aria-label="搭載機関">
        <strong>機関・艦橋　{placedParts.length}基</strong>
        <div>
          {placedParts.map(item => <button type="button" key={item.instanceId} aria-pressed={item.instanceId === selectedComponentId || item.instanceId === mateId}
            onClick={() => selectComponent(item.instanceId)}>
            {HLG_PART_BY_ID[item.partId]?.name} <small>艦首から{item.cell.r - topR + 1}列目</small>
          </button>)}
          {!placedParts.length && <span>主缶・主機・煙突・艦橋を追加してください。</span>}
        </div>
      </section> : <section className="sd-mounted" aria-label="搭載状況">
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
      </section>}
      {editing && <RefitDialog
        title={editedSlot ? `兵装スロット${editedSlot.slot + 1}` : `補助兵装スロット${(auxIndex ?? 0) + 1}`}
        current={editedSlot?.part ?? (editedAux ? HLG_PART_BY_ID[editedAux.partId] ?? null : null)}
        count={targets.length}
        currentBarrels={targets[0]?.barrels}
        choices={availableParts.filter(part => editedSlot ? !!part.type : !auxOverflow && part.category === 'aux')}
        onApply={applyRefit}
        onClose={() => setEditing(null)}
      />}
      <footer className="sd-design-status"><span>{hull.name} · {design.components.length}基</span>
        <span className="sd-armament-total" data-short={quote.total > progress.credits} aria-live="polite">
          装備費 {quote.total.toLocaleString()} ／ 資金 {progress.credits.toLocaleString()}
          {quote.total > progress.credits && `　あと ${(quote.total - progress.credits).toLocaleString()} 必要`}
        </span>
        <span className="sd-weight" data-over={stats.totalWeight > stats.maxWeight}>
          重量 {Math.round(stats.totalWeight).toLocaleString()} / {stats.maxWeight.toLocaleString()}t
          {stats.totalWeight > stats.maxWeight && ' 超過'}
          <meter aria-label="搭載重量" value={stats.totalWeight} max={stats.maxWeight} />
        </span><span>{stats.speed.toFixed(1)}kt · 火力 {stats.totalFirepower.toFixed(0)}</span></footer>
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
