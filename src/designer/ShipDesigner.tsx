import { machinegunGroup } from '../game/data/weapon-branches'
import { placementTargets, symmetricCentres, previewDesignMove, COPY_PREVIEW_ID, type ComponentMovePreview } from './design-preview'
import { drawingFrame, partDrawing, refitDrawing } from './drawing-frame'
import { cellToMount } from './gun-clearance'
import { gunObstructions } from './gun-obstructions'
import { HullPlanOutline } from './HullPlanOutline'
import { PartPlanDrawing } from './PartDrawing'
import { GUN_MOUNT_HEIGHTS, isGunMount, normalizedMountHeight } from '../game/data/gun-mount-geometry'
import { GunBarrelOverlay } from './GunBarrelOverlay'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Ship3DPreview } from './Ship3DPreview'
import { HayateDock } from './HayateDock'
import { HAYATE_ID } from '../game/data/hayate'
import { availableHulls, canUseHull } from '../game/campaign/hull-research'
import { HomePort } from './HomePort'
import { PortGuide, usePortGuide } from './PortGuide'
import { StationNav, type Station } from './StationNav'
import { DesignSaves } from './DesignSaves'
import { CampaignPanel } from './CampaignPanel'
import { neededResearch } from './equipment-access'
import { isStarterPart } from './equipment-catalog'
import { initialProgress, type CampaignProgress } from '../game/campaign/progress'
import { WeightGauge } from './WeightGauge'
import { ShipBlueprint, PartSymbol } from './ShipBlueprint'
import { useDesignHistory } from './design-history'
import { designerLayerForPart, makePlacementComponents, mirroredPlacementCell, mirroredRotation, mirrorWeaponEdit, oppositeWeapon } from './design-placement'
import {
  calcStats,
  enlargeDesign,
  createDesignForHull,
  createDesignFromPrepResult,
  type DesignSaveSlot,
  designToLoadout,
  designTowerMount,
  getHullsByClass,
  loadDesignerState,
  savedHullIndex,
} from './data'
import {
  HLG_PARTS,
  HLG_PART_BY_ID,
  ARMOR_DEFENSE_OPTIONS,
  blankDesign,
  canPlaceHLGPart,
  placementIssue,
  centerlineOnly,
  auxiliarySlots, MAX_AUX_SLOTS, equipAuxiliary, mainGunCount, mountedWeight, slotBarrels,
  validateHLGDesign,
  cloneHLGDesign,
  componentRect,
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
import { salvoSize } from '../game/simulation/weapons'
import { researchWeapon, systemRows } from './research-stats'
import { partRatings, systemEffect } from '../game/data/system-ratings'
import { TICKS_PER_SECOND } from '../game/simulation/ticker'
import { MAX_MAIN_GUN_BARRELS, MAX_WEAPON_SLOTS } from '../game/simulation/types'
import type { PrepResult } from './types'
import { firingArcForWeapon, firingArcLabel, type FiringArc } from '../game/simulation/firing-arcs'
import './ShipDesigner.css'
import './ShipWorkbench.css'
import './CompactWorkbench.css'
import './ShipPicker.css'
import './LargeScreen.css'
import './DesignArea.css'
import { isMachinery } from './design-area'
import { QuickDesign } from './QuickDesign'
import { quickOutfit } from './quick-outfit'
import { optimalOutfit } from './optimal-outfit'

interface Props {
  onPlaced?: () => void
  move: (destination: 'port' | Station, changeScreen: () => void) => void
  onClose?: () => void
  onConfirm?: (result: PrepResult) => void
  initialResult?: PrepResult | null
  startAtPort?: boolean
  stage?: number
  campaign?: CampaignProgress
  onCampaignChange?: (progress: CampaignProgress) => boolean
}

type Step = 'port' | Station | 'hayate'
type PaletteDragState = { partId: string; x: number; y: number }
type PaletteDropState = PaletteDragState & { id: number }

const SHIP_OPTIONS: { type: PlayerShipType; name: string }[] = [
  { type: 'destroyer', name: '駆逐艦' },
  { type: 'cruiser', name: '巡洋艦' },
  { type: 'battleship', name: '戦艦' },
]

const CATEGORY_LABEL: Record<HLGComponentCategory | 'all', string> = {
  all: '全部品',
  weapon: '兵装',
  bridge: '艦橋',
  funnel: '煙突',
  boiler: '主缶',
  turbine: '主機',
  aux: '補助兵装',
  armor: '装甲',
}

const WEAPON_TYPE_LABEL: Record<NonNullable<HLGPartDefinition['type']>, string> = {
  gun: '主砲',
  secondary: '副砲・速射砲',
  torpedo: '魚雷',
  aa: '対空兵装',
  missile: 'ミサイル・噴進砲',
}

function partSystemMeta(part: HLGPartDefinition): string {
  const notes: string[] = []
  if (part.provides?.power) {
    notes.push(part.engineType === 'turbine' ? `推進 +${part.provides.power}` : `出力 +${part.provides.power}`)
  }
  if (part.requires?.power) notes.push(`出力要求 ${part.requires.power}`)
  if (part.provides?.smokeExhaust) notes.push(`排煙 +${part.provides.smokeExhaust}`)
  if (part.requires?.funnelCapacity) notes.push(`排煙要求 ${part.requires.funnelCapacity}`)
  return notes.length ? ` / ${notes.join(' / ')}` : ''
}

function PartRatings({ part }: { part: HLGPartDefinition }) {
  const rows = systemRows(partRatings(part.partId))
  return <span className="sd-part-ratings">{rows.map(row => row.label + ' +' + row.value).join(' ／ ')}</span>
}

export function ShipDesigner({ move, onPlaced, onClose, onConfirm, initialResult = null, startAtPort = true, stage: initialStage = 1, campaign, onCampaignChange }: Props) {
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
    ? createDesignFromPrepResult(initialResult) : loadDesignerState(initialHull).design

  const [step, setStep] = useState<Step>(startAtPort ? 'port' : initialResult?.templateId === HAYATE_ID ? 'hayate' : 'design')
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
  const [drawingView, setDrawingView] = useState<'plan' | 'dock'>('plan')
  const [machinery, setMachinery] = useState(false)
  const [mirrorPlacement, setMirrorPlacement] = useState(true)
  const [placementHeight, setPlacementHeight] = useState(0)
  const [placement, setPlacement] = useState<{ partId: string; copyRotation?: HLGRotation } | null>(null)
  const selectedPartId = placement?.partId ?? null
  const copyRotation = placement?.copyRotation
  const repeatingCopy = copyRotation !== undefined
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
    mirrorPlacement && canMirror(source) &&
    (source.cell.c !== cell.c || !!oppositeWeapon(hull, design, source)),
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
  const areaParts = useMemo(() => availableParts.filter(part => isMachinery(part.category) === machinery),
    [availableParts, machinery])
  const visibleParts = useMemo(
    () => areaParts.filter(part => (partFilter === 'all' || part.category === partFilter) &&
      (!query ||
        [part.name, part.weaponFamily, partTypeLabel(part)].some(value => value && normalizePartSearch(value).includes(query)))),
    [areaParts, partFilter, query],
  )
  const lockedMatch = query && !visibleParts.length && HLG_PARTS.find(part =>
    isMachinery(part.category) === machinery && part.allowedShipClasses.includes(shipType) && (partFilter === 'all' || part.category === partFilter) &&
    [part.name, part.weaponFamily, partTypeLabel(part)].some(value => value && normalizePartSearch(value).includes(query)))
  const auxiliaryOnly = partFilter === 'aux' || (visibleParts.length > 0 && visibleParts.every(part => part.category === 'aux'))
  const paletteGroups = useMemo(() => groupPaletteParts(visibleParts), [visibleParts])
  const selectedPart = selectedPartId ? HLG_PART_BY_ID[selectedPartId] : undefined
  const placementPart = draggingPartId ? HLG_PART_BY_ID[draggingPartId] ?? selectedPart : selectedPart
  const { centerC, topR, cols } = hlgGridSpec(hull)
  const placedParts = useMemo(() => design.components.filter(item => item.category !== 'aux' && isMachinery(item.category) === machinery)
    .sort((a, b) => a.cell.r - b.cell.r || a.cell.c - b.cell.c), [design.components, machinery])
  const selectedComponent = design.components.find(component => component.instanceId === selectedComponentId) ?? null
  // Funnels belong to propulsion but occupy the deck, above the machinery room.
  const areaCategory = placementPart?.category ?? selectedComponent?.category ?? partFilter
  const layer = machinery && areaCategory !== 'funnel' ? 'internal' : 'deck'
  const selectedDefinition = selectedComponent && HLG_PART_BY_ID[selectedComponent.partId]
  const onCenterline = selectedDefinition && centerlineOnly(selectedDefinition)
  const selectedPlacementSlot = placementPart?.type ? selectedWeaponSlot ?? availableSlot(design, placementPart) : null
  const movePreviewCopy = !!movePreview?.copying
  // Pointer movement changes the ghost, not the set of legal cells.
  const validCells = useMemo(() => {
    const valid = new Set<number>()
    const source = placementPart ? null : selectedComponent
    const part = placementPart ?? selectedDefinition
    if (!part || part.category === 'aux' || (!source && part.type && selectedPlacementSlot == null)) return valid
    const spec = hlgGridSpec(hull)
    const base = source && !movePreviewCopy
      ? { ...design, components: design.components.filter(item => item !== source) }
      : design
    const paired = source && !movePreviewCopy && mirrorPlacement && canMirror(source) && oppositeWeapon(hull, design, source)
    const slot = source ? source.weaponSlot : selectedPlacementSlot ?? undefined
    const height = source ? source.mountHeight : placementHeight
    const barrels = source?.barrels ?? slotBarrels(design, part, slot)
    const center = centerlineOnly(part)
    const firstCol = center ? spec.centerC : 0
    const endCol = center ? spec.centerC + 1 : spec.cols
    for (let r = 0; r < spec.rows; r++) {
      for (let c = firstCol; c < endCol; c++) {
        const cell = { c, r }
        if (!hlgCellIsInsideHull(hull, cell)) continue
        const rotation = placementRotation(spec, part, cell, source?.rotation ?? copyRotation)
        if (!canPlaceHLGPart(hull, base, part, cell, rotation, slot, height, barrels)) continue
        if (paired && mirrorWeaponEdit(hull, design, source, cell, true).status === 'blocked') continue
        valid.add(r * spec.cols + c)
      }
    }
    return valid
  }, [hull, design, placementPart, selectedComponent, selectedDefinition, selectedPlacementSlot, placementHeight, mirrorPlacement, canMirror, movePreviewCopy, copyRotation])

  const legalCells = useMemo(() => {
    const part = placementPart ?? selectedDefinition
    if (!part || !validCells.size || centerlineOnly(part) || (!mirrorPlacement && !isMachinery(part.category))) return validCells
    const spec = hlgGridSpec(hull)
    const rotation = placementRotation(spec, part, { c: centerC, r: 0 }, selectedComponent?.rotation ?? copyRotation)
    const footprint = rotateFootprint(part.footprint, rotation)
    const installed = design.components.filter(item => item.partId === part.partId &&
      (item !== selectedComponent || movePreviewCopy)).map(item => item.cell)
    return symmetricCentres(validCells, spec, footprint, installed, !!part.type)
  }, [placementPart, selectedDefinition, validCells, mirrorPlacement, hull, centerC, selectedComponent, copyRotation, design, movePreviewCopy])
  const centreTrack = legalCells.size > 0 && Array.from(legalCells).every(index => index % cols === centerC)
  const placementHint = !selectedPart ? '' : legalCells.size && repeatingCopy ? '連続コピー中　緑のマスをクリック'
    : legalCells.size && selectedPart.category === 'bridge' ? '中央部の中心線上に連続配置'
    : centreTrack ? '中心線に吸着して連続配置'
    : legalCells.size && machinery ? '船体中央部の緑のマスに連続配置' : legalCells.size ? (centerlineOnly(selectedPart) ? '中心線の緑のマスに連続配置' : '緑のマスに連続配置')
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
    setNotice('')
    setSelectedComponentId(instanceId)
    setPlacement(null)
    const component = instanceId ? design.components.find(item => item.instanceId === instanceId) : null
    setSelectedWeaponSlot(component?.weaponSlot ?? null)
  }

  const replaceDesign = useCallback((next: HLGDesign, clearHistory = false) => {
    setMovePreview(null)
    setPlacement(null)
    setNotice('')
    if (clearHistory) resetDesign(next)
    else setDesign(cloneHLGDesign(next))
    setSelectedComponentId(null)
    setSelectedWeaponSlot(null)
  }, [resetDesign, setDesign])

  const clearSelection = useCallback(() => {
    setSelectedComponentId(null)
    setPlacement(null)
    setSelectedWeaponSlot(null)
    setMovePreview(null)
    setNotice('')
  }, [])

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
  const weaponSlots = useMemo(() => weaponSlotItems(design), [design])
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
      replaceDesign({ ...design, components: design.components.filter(item => item !== last) })
      showToast(part.name + 'を1基外しました')
    }
    return <div className="sd-aux-card" key={part.partId}>
      <button type="button" className="sd-hlg-part" data-equip-aux={part.partId}
        aria-label={part.name + (replacing ? 'に換装' : 'を装備')} disabled={full || !availableParts.includes(part) || !!(part.seriesId && last)} onClick={equip}>
        <PartSymbol part={part} />
        <span className="sd-hlg-part-kind">{full ? '補助兵装の空きなし' : replacing ? '換装' : last ? (part.seriesId ? '' : '＋ 装備　') + equipped.length + '基搭載中' : '＋ 装備　未装備'}</span>
        <span className="sd-hlg-part-name">{part.name}</span>
        <PartRatings part={part} />
        <span className="sd-hlg-part-meta">内装 ／ {part.weight}t{partSystemMeta(part)}</span>
      </button>
      {last && sideTab === 'loadout' && <button type="button" data-remove-aux={part.partId} aria-label={part.name + 'を1基外す'} onClick={remove}>外す</button>}
    </div>
  }

  const choosePart = (part: HLGPartDefinition) => {
    if (selectedWeaponSlot != null && weaponSlotItems(design)[selectedWeaponSlot]?.part) setSelectedWeaponSlot(null)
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
    replaceDesign(draft ?? enlarged ?? loadDesignerState(nextHull, saveSlot).design, true)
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
    if (!selectedPart) {
      if (selectedComponent && isGreenCell(cell)) {
        handleMoveComponent(selectedComponent.instanceId, cell)
        return
      }
      const hit = componentAtCell(design, cell, undefined, layer)
      selectComponent(hit && isMachinery(hit.category) === machinery ? hit.instanceId : null)
      return
    }
    handlePlacePart(selectedPart.partId, cell, 'click')
  }

  const placeSuggested = () => {
    if (!selectedPart || !legalCells.size) return
    const spec = hlgGridSpec(hull)
    const preferred = preferredCellForGroupedPart(hull, selectedPart)
    if (repeatingCopy) {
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
    const repeat = repeatingCopy && selectedPartId === partId
    const rotation = placementRotation(hlgGridSpec(hull), part, cell, repeat ? copyRotation : undefined)
    const weaponSlot = resolveWeaponSlotForPart(part)
    if (weaponSlot === null) return false
    const allowed = intent === 'auto' || (placementPart?.partId === partId && isGreenCell(cell))
    const components = allowed
      ? makePlacementComponents(hull, design, part, cell, rotation, weaponSlot, intent !== 'auto' && !repeat && mirrorPlacement, placementHeight)
      : []
    const component = components[0]
    if (!component) {
      const existing = intent === 'click' && componentAtCell(design, cell, undefined, layer)
      if (existing && isMachinery(existing.category) === machinery) selectComponent(existing.instanceId)
      else showToast(placementIssue(hull, design, part, cell, rotation, weaponSlot, placementHeight) ?? '緑のマスに配置してください')
      return false
    }
    setDesign(prev => ({
      ...prev,
      components: [...prev.components, ...components],
    }))
    if (!repeat) {
      setPlacement(quick ? null : { partId })
      setSelectedComponentId(quick ? component.instanceId : null)
    }
    onPlaced?.()
    showToast(`${part.name}を${components.length}基追加しました`)
    if (weaponSlot != null) setSelectedWeaponSlot(weaponSlot)
    return true
  }

  const addMachinery = (part: HLGPartDefinition) => {
    const spec = hlgGridSpec(hull)
    const preferred = { c: spec.centerC, r: spec.topR + Math.round(spec.lengthCells / 2) }
    const rotation = part.fixedRotation ?? 0
    const mate = design.components.filter(item => item.partId === part.partId)
      .map(item => mirroredPlacementCell(hull, item.cell))
      .find(cell => cell && canPlaceHLGPart(hull, design, part, cell, rotation))
    let cell = mate ?? findNearestValidCell(hull, design, part, preferred)
    if (cell && !mate && !centerlineOnly(part)) {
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
      const slot = weaponSlotItems(design)[selectedWeaponSlot]
      if (!slot) return null
      if (slot.part && slot.part.partId !== part.partId) {
        showToast(`スロット${selectedWeaponSlot + 1}は${slot.part.name}用です`)
        return null
      }
      return selectedWeaponSlot
    }
    const slot = availableSlot(design, part)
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

  const handleRotate = () => {
    if (!selectedComponent || selectedDefinition?.fixedRotation != null) return
    setDesign(prev => {
      const next = cloneHLGDesign(prev)
      const index = next.components.findIndex(component => component.instanceId === selectedComponent.instanceId)
      const component = next.components[index]
      const part = component ? HLG_PART_BY_ID[component.partId] : undefined
      if (!component || !part) return prev
      const rotation = nextRotation(component.rotation)
      const without = { ...next, components: next.components.filter(c => c.instanceId !== component.instanceId) }
      if (!canPlaceHLGPart(hull, without, part, component.cell, rotation, component.weaponSlot, component.mountHeight, component.barrels)) {
        showToast('回転後の配置が不正です')
        return prev
      }
      next.components[index] = { ...component, rotation }
      return next
    })
  }

  const handleHeightChange = (value: number) => {
    if (!selectedComponent) return
    const part = HLG_PART_BY_ID[selectedComponent.partId]
    if (!part?.type || !isGunMount(part.type)) return
    const raised = { ...selectedComponent, mountHeight: normalizedMountHeight(value) }
    const without = { ...design, components: design.components.filter(item => item.instanceId !== raised.instanceId) }
    if (!canPlaceHLGPart(hull, without, part, raised.cell, raised.rotation, raised.weaponSlot, raised.mountHeight, raised.barrels)) {
      showToast('兵装が干渉するため、この高さには変更できません')
      return
    }
    setDesign(prev => ({ ...prev, components: prev.components.map(item => item.instanceId === raised.instanceId ? raised : item) }))
  }

  const handleDelete = () => {
    setNotice('')
    if (!selectedComponent) return
    setDesign(prev => ({ ...prev, components: prev.components.filter(component => component.instanceId !== selectedComponent.instanceId) }))
    selectComponent(null)
  }

  const handleDeleteComponent = (instanceId: string) => {
    setNotice('')
    setDesign(prev => ({ ...prev, components: prev.components.filter(component => component.instanceId !== instanceId) }))
    if (selectedComponentId === instanceId) selectComponent(null)
    showToast('船体外へ移動したパーツを削除しました')
  }

  const continueCopy = (source: HLGComponentInstance) => {
    setDrawingView('plan')
    setSelectedComponentId(null)
    setPlacement({ partId: source.partId, copyRotation: source.rotation })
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
      if (!cell) continueCopy(source)
    }
    onPlaced?.()
    setDesign(result.design)
    return true
  }

  const handleMoveComponent = (instanceId: string, cell: HLGCell, nudge = false): boolean => {
    const component = design.components.find(item => item.instanceId === instanceId)
    const part = component ? HLG_PART_BY_ID[component.partId] : undefined
    if (!component || !part || (component.cell.c === cell.c && component.cell.r === cell.r)) return false
    const without = { ...design, components: design.components.filter(item => item.instanceId !== instanceId) }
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
    selectComponent(instanceId)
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
    if (!canPlaceHLGPart(hull, design, part, cell, rotation, component.weaponSlot, component.mountHeight, component.barrels)) return false
    if (selectedComponent !== component || placementPart || !movePreviewCopy || !isGreenCell(cell)) return false
    const copied = { ...makeComponent(part, cell, rotation, component.weaponSlot), barrels: component.barrels, mountHeight: component.mountHeight }
    setDesign(prev => ({
      ...prev,
      components: [...prev.components, copied],
    }))
    onPlaced?.()
    continueCopy(copied)
    showToast(`${part.name}を1基コピーしました`)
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
    const target = [...design.components].reverse().find(component => component.weaponSlot === slotIndex)
    if (!target) return
    setDesign(prev => ({ ...prev, components: prev.components.filter(component => component.instanceId !== target.instanceId) }))
    setSelectedComponentId(current => current === target.instanceId ? null : current)
  }

  const handleSelectGroupedPart = (slotIndex: number) => {
    const target = [...design.components].reverse().find(component => component.weaponSlot === slotIndex)
    setSelectedWeaponSlot(slotIndex)
    setMachinery(false)
    setPlacement(null)
    setSelectedComponentId(target?.instanceId ?? null)
  }

  const handleSelectWeaponSlot = (slotIndex: number) => {
    setEditing({ slot: slotIndex })
    const slot = weaponSlots[slotIndex]
    setSelectedWeaponSlot(slotIndex)
    setMachinery(false)
    setPlacement(null)
    setSelectedComponentId(slot?.components.at(-1)?.instanceId ?? null)
  }

  const editedSlot = editing && 'slot' in editing ? weaponSlots[editing.slot] : undefined
  const auxIndex = editing && 'aux' in editing ? editing.aux : undefined
  const editedAux = auxIndex == null ? undefined : auxSlots[auxIndex]
  const targets = editedSlot?.components ?? (editedAux ? [editedAux] : [])
  const refitWeapon = (slot: WeaponSlotItem, part: HLGPartDefinition, requestedBarrels?: number, inline = false): string => {
    if (!availableParts.includes(part)) return 'この艦に搭載できない装備です'
    let next: HLGDesign
    const spec = hlgGridSpec(hull)
    const barrels = part.type === 'gun' ? mainGunCount(part, requestedBarrels) : part.barrels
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
      showToast(`スロット${slot.slot + 1}の${slot.count}基を${barrelLabel(barrels ?? 1)}に変更しました`)
    } else {
      replaceDesign(next)
      if (!slot.count) onPlaced?.()
      showToast(part.name + (slot.count ? 'に換装しました' : 'を装備しました'))
    }
    return ''
  }
  const selectedSlot = selectedComponent?.weaponSlot == null ? undefined : weaponSlots[selectedComponent.weaponSlot]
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
    showToast(part ? part.name + (targets.length ? 'に換装しました' : 'を装備しました') : removed.length + '基外しました')
    return ''
  }

  const handleReset = () => {
    replaceDesign(defaultHLGDesign(hull))
    showToast(`${hull.name}の設計を初期化しました。「取り消し」で戻せます`)
  }
  const handleRemoveAll = () => {
    replaceDesign(blankDesign(hull))
    showToast('全装備を外しました。「取り消し」で戻せます')
  }
  const handleArmorChange = (field: 'belt' | 'deck', value: ArmorDefenseKey) => {
    setDesign(prev => ({ ...prev, armorPlan: { ...prev.armorPlan, [field]: value } }))
  }
  const handleResetWeapons = () => {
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
  const visit = (destination: 'port' | Station) => move(destination, () => {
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
      if (event.repeat || isTextEntryTarget(event.target) || document.querySelector('dialog[open]')) return
      if (step === 'port' && event.code !== 'Space') return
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
  }, [handleDeploy, onConfirm, step, undo, redo, clearSelection])

  if (step === 'hayate') {
    return <HayateDock onBack={() => visit('design')} onConfirm={onConfirm} />
  }

  const tip = <PortGuide step={step} guide={guide} visit={visit} ready={stats.canDeploy} progress={progress} />
  const saves = <DesignSaves design={design} progress={progress} slot={saveSlot}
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
        <button type="button" onClick={handleReset} title="選択中の艦を標準設計に戻す">初期化</button>
        <button type="button" className="sd-strip-remove" onClick={handleResetWeapons} disabled={!weaponSlots.some(slot => slot.count)}>兵装だけ外す</button>
        <button type="button" className="sd-strip-remove" onClick={handleRemoveAll} title="機関・装甲も外して船体だけにする"
          disabled={!design.components.length && armorSelectValue(design.armorPlan.belt) === 'none' &&
            armorSelectValue(design.armorPlan.deck) === 'none' && !design.armorPlan.bulkhead}>全装備を外す</button>
        <button type="button" onClick={() => { clearSelection(); undo() }} disabled={!canUndo}><span aria-hidden="true">↶ </span>取り消し</button>
        <button type="button" onClick={() => { clearSelection(); redo() }} disabled={!canRedo}><span aria-hidden="true">↷ </span>やり直し</button>
      </nav>
      {tip}
      <div className="sd-body sd-workbench">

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
              <button type="button" aria-pressed={drawingView === 'plan'} onClick={() => setDrawingView('plan')}>配置図</button>
              <button type="button" aria-pressed={drawingView === 'dock'} onClick={() => setDrawingView('dock')}>3Dドック</button>
            </div>
            {quick && !machinery && placedParts.length > 0 && (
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
            {((selectedPart && !repeatingCopy && !centerlineOnly(selectedPart)) || (selectedComponent && canMirror(selectedComponent))) && <label><input type="checkbox" checked={mirrorPlacement} onChange={event => setMirrorPlacement(event.target.checked)} /> 左右対称配置</label>}
            {selectedComponent && canMirror(selectedComponent) && mirroredPlacementCell(hull, selectedComponent.cell) &&
              !oppositeWeapon(hull, design, selectedComponent) &&
              <button type="button" data-placement-action="" onClick={() => applyMirror(selectedComponent)}>反対舷に複製</button>}
          </div>
          <div className={selectedPart && !selectedComponent ? "sd-selection-toolbar sd-placing" : "sd-selection-toolbar"} aria-label="選択部品の調整">
            {selectedComponent ? <>
              <strong>{selectedDefinition?.name}{onCenterline && '　中心線上のみ'}</strong>
              {selectedDefinition && availableParts.includes(selectedDefinition) && <button type="button" className="sd-copy-button"
                title="緑のマスをクリックして連続コピー。Ctrl＋ドラッグでもコピーできます"
                onClick={() => continueCopy(selectedComponent)}>コピー</button>}
              {selectedSlot && selectedDefinition && <BarrelPicker slot={selectedSlot} part={selectedDefinition}
                available={availableParts} onChange={(part, count) => {
                  const error = refitWeapon(selectedSlot, part, count, true)
                  if (error) showToast(error)
                }} />}
              <div className="sd-selection-actions">
                {selectedDefinition?.fixedRotation == null && <button type="button" onClick={handleRotate}><span className="sd-direction" aria-hidden="true">↻ </span>回転</button>}
                <button type="button" data-placement-action="" onClick={() => handleNudge(0, 1)} aria-label="艦尾へ移動">←<span className="sd-direction">艦尾</span></button>
                <button type="button" data-placement-action="" onClick={() => handleNudge(0, -1)} aria-label="艦首へ移動">→<span className="sd-direction">艦首</span></button>
                {!onCenterline && <>
                  <button type="button" data-placement-action="" onClick={() => handleNudge(-1, 0)} aria-label="左舷へ移動">↑<span className="sd-direction">左舷</span></button>
                  <button type="button" data-placement-action="" onClick={() => handleNudge(1, 0)} aria-label="右舷へ移動">↓<span className="sd-direction">右舷</span></button>
                </>}
                {isGunMount(HLG_PART_BY_ID[selectedComponent.partId]?.type) && <label>高さ <select aria-label="選択砲台の高さ" value={normalizedMountHeight(selectedComponent.mountHeight)} onChange={event => handleHeightChange(Number(event.target.value))}>{GUN_MOUNT_HEIGHTS.map(height => <option key={height} value={height}>{height}m</option>)}</select></label>}
                <button type="button" className="sd-selection-delete" onClick={handleDelete}>削除</button>
              </div>
            </> : selectedPart ? <><strong>{selectedPart.name}　{placementHint}</strong>{legalCells.size > 0 && <button type="button" data-placement-action="" onClick={placeSuggested}>{repeatingCopy ? '候補にコピー' : '候補に置く'}</button>}<button type="button" onClick={clearSelection}>{repeatingCopy ? 'コピーを終了' : '配置を終了'}</button></> : <><strong className="sd-context">{machinery ? '中央部のみ配置可　主缶・主機は船内、煙突は甲板' : quick ? '兵装・艦橋を図か一覧で選択　／　ドラッグで移動' : sideTab === 'parts' && auxiliaryOnly ? '補助兵装は選ぶだけで装備できます。配置は不要です' : '① 部品を選ぶ　② 上面図の緑のマスに置く'}</strong></>}
          </div>
          <div className="sd-fire-status" role="status">
          {machinery ? <span>機関出力 {stats.powerProvided} / 必要 {stats.powerRequired}　排煙 {stats.smokeProvided} / 必要 {stats.smokeRequired}　速力 {stats.speed.toFixed(1)} kt</span>
          : obstruction ? <div className="sd-fire-warning">
            <button type="button" onClick={() => selectComponent(blockedIds[(blockedIndex + 1) % blocked.size]!)}>
              射線遮蔽 × {blocked.size}基　{blockedIndex < 0 ? '選択' : blocked.size > 1 ? '次の砲' : '選択中'}
            </button>
            <span>{obstruction.gun.name}（{obstruction.gun.height}m）　{obstruction.blockers.map(({ direction, target }) => direction + "を" + target.name + "（" + target.height + "m）が遮蔽").join(" ／ ")}　砲台高・位置を調整</span>
          </div> : "主砲・副砲　前方・後方の射線遮蔽なし"}
          </div>
          <div className="sd-hlg-stage">
            {drawingView === 'dock'
              ? <Ship3DPreview hull={hull} design={drawingDesign} refits={progress.refits} armorBonus={stats.armorDefense} />
              : <ShipBlueprint legalCells={legalCells} machinery={machinery} hull={hull} design={drawingDesign} refitSide={refitLines.side} selectedId={movePreview?.copying ? COPY_PREVIEW_ID : selectedComponentId} onSelect={selectComponent} onMovePreview={setMovePreview} onMove={handleMoveComponent} />}
            <div className="sd-drawing-caption"><span>PLAN / {layer === 'deck' ? (machinery ? '甲板・煙突' : '上面・上部構造') : '船内機関　◎ 砲塔旋回部'}</span>{legalCells.size > 0 && <span className="sd-legal-key">{repeatingCopy ? '連続コピー' : placementPart ? '連続配置' : movePreviewCopy ? '複製先' : '移動先'} {legalCells.size}か所{centreTrack ? '・中心線' : legalCells.size < validCells.size ? '・左右対称に吸着' : ''}</span>}<span>← 艦尾　左舷 ↑ / 右舷 ↓　艦首 →</span></div>
            <div className="sd-plan-viewport"><HLGGrid
              hull={hull}
              design={design}
              drawingDesign={drawingDesign}
              blocked={blocked}
              refitPlan={refitLines.plan}
              layer={layer}
              machinery={machinery}
              mirrorPlacement={mirrorPlacement && !repeatingCopy}
              copyRotation={copyRotation}
              placementHeight={placementHeight}
              selectedPart={placementPart && designerLayerForPart(placementPart) === layer ? placementPart : undefined}
              paletteDrag={paletteDrag}
              paletteDrop={paletteDrop}
              legalCells={legalCells}
              validCells={validCells}
              selectedWeaponSlot={selectedPlacementSlot}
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
          <div className="sd-hull-hint">{repeatingCopy ? 'クリックごとに1基コピー　／　Esc で終了' : selectedPart ? '緑のマスに自動吸着　／　クリックで連続配置　／　Esc で終了' : selectedComponent ? 'ドラッグで移動　／　コピーを押して緑のマスをクリック　／　Ctrl＋ドラッグでもコピー' : quick ? '側面図で前後に移動　／　上面図で船体の外にドラッグすると削除　／　Esc で中止' : '緑のマスに配置 ／ 赤枠は干渉 ／ ドラッグで移動 ／ Escで中止'}</div>
        </main>

        <aside key={machinery ? 'machinery' : 'weapons'} className="sd-inspector" aria-label="設計パネル">
          {quick ? <QuickDesign stats={stats} lockedSlot={lockedSlot} onRefit={handleSelectWeaponSlot} feedback={notice || (design.components.length ? '' : '「おまかせ」で一括配置するか、「手動設計」で部品を選んでください。')} onAdd={addQuick} onAuto={autoOutfit}>
            {machinery && <>
              <h3>機関を自動で追加 <small>1回に1基</small></h3>
              <div className="sd-quick-choices">
                {areaParts.map(part => <button key={part.partId} type="button" data-placement-action="" onClick={() => addMachinery(part)} aria-label={`${part.name}を1基追加`}>
                  <b>{part.name}</b><span>{CATEGORY_LABEL[part.category]} ／ {part.weight} t</span><i aria-hidden="true">＋</i>
                </button>)}
              </div>
            </>}
          </QuickDesign> : <>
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
            }} placeholder={machinery ? '主缶・主機・煙突' : '兵装・艦橋・補助兵装'} />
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
                    <span className="sd-hlg-part-meta">{part.footprint.w}x{part.footprint.h} / {part.weight}t{partSystemMeta(part)}</span>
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
        <strong>搭載機関　{placedParts.length}基</strong>
        <div>
          {placedParts.map(item => <button type="button" key={item.instanceId} aria-pressed={item.instanceId === selectedComponentId}
            onClick={() => selectComponent(item.instanceId)}>
            {HLG_PART_BY_ID[item.partId]?.name} <small>艦首から{item.cell.r - topR + 1}列目</small>
          </button>)}
          {!placedParts.length && <span>主缶・主機・煙突を追加してください。</span>}
        </div>
      </section> : <section className="sd-mounted" aria-label="搭載状況">
        <WeaponSlotStrip slots={weaponSlots} selectedWeaponSlot={selectedWeaponSlot} onSelect={handleSelectWeaponSlot} />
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
      <footer className="sd-design-status"><span>{hull.name} · {design.components.length}基</span><span>重量 {Math.round(stats.totalWeight).toLocaleString()} / {stats.maxWeight.toLocaleString()}t</span><span>{stats.speed.toFixed(1)}kt · 火力 {stats.totalFirepower.toFixed(0)}</span></footer>
      <div id="sd-toast" className="sd-toast" aria-live="polite" />
    </div>
  )
}

function HLGGrid({
  blocked,
  legalCells,
  validCells,
  hull,
  design,
  drawingDesign,
  refitPlan,
  layer,
  machinery,
  mirrorPlacement,
  copyRotation,
  placementHeight,
  selectedPart,
  paletteDrag,
  paletteDrop,
  selectedWeaponSlot,
  selectedComponentId,
  onCellClick,
  onPartDrop,
  onSelectComponent,
  onMoveComponent,
  onCopyComponent,
  onDeleteComponent,
  onPaletteDropHandled,
  onMovePreview,
}: {
  hull: ReturnType<typeof getHullsByClass>[number]
  design: HLGDesign
  drawingDesign: HLGDesign
  blocked: ReturnType<typeof gunObstructions>
  refitPlan: string
  layer: 'deck' | 'internal'
  machinery: boolean
  mirrorPlacement: boolean
  copyRotation?: HLGRotation
  placementHeight: number
  legalCells: Set<number>
  validCells: Set<number>
  selectedPart?: HLGPartDefinition
  paletteDrag: PaletteDragState | null
  paletteDrop: PaletteDropState | null
  selectedWeaponSlot: number | null
  selectedComponentId: string | null
  onCellClick: (cell: HLGCell) => void
  onPartDrop: (partId: string, cell: HLGCell) => boolean
  onSelectComponent: (id: string) => void
  onMoveComponent: (id: string, cell: HLGCell) => boolean
  onCopyComponent: (id: string, cell: HLGCell) => boolean
  onDeleteComponent: (id: string) => void
  onPaletteDropHandled: () => void
  onMovePreview: (preview: ComponentMovePreview | null) => void
}) {
  const spec = useMemo(() => hlgGridSpec(hull), [hull])
  const gridRef = useRef<HTMLDivElement | null>(null)
  type DragState = { startX: number; startY: number; id: string; cell: HLGCell; moved: boolean; copying: boolean; deleteCandidate: boolean }
  const dragRef = useRef<DragState | null>(null)
  const suppressCopyClick = useRef(false)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [ctrlCopyMode, setCtrlCopyMode] = useState(false)
  const [pointerTile, setPointerTile] = useState<HLGCell | null>(null)
  const mounted = design.components.find(item => item.instanceId === selectedComponentId)
  const activePart = selectedPart ?? (mounted && HLG_PART_BY_ID[mounted.partId])
  const orientation = selectedPart ? copyRotation : mounted?.rotation
  const targets = useMemo(() => {
    if (!activePart || !legalCells.size) return new Map<number, HLGCell>()
    // Fore/aft orientation differs by 180 degrees, so the footprint is constant.
    const rotation = placementRotation(spec, activePart, { r: 0, c: spec.centerC }, orientation)
    const map = placementTargets(legalCells, spec.cols, rotateFootprint(activePart.footprint, rotation))
    // Let small mounts catch a neighbouring symmetric track without crossing
    // the centreline or accepting a tile that failed the placement checks.
    if (validCells !== legalCells) {
      const extra = new Map<number, HLGCell>()
      for (const index of validCells) {
        if (map.has(index)) continue
        const side = Math.sign(index % spec.cols - spec.centerC)
        const adjacent = map.get(index - side) ?? map.get(index + side)
        if (adjacent && adjacent.r === Math.floor(index / spec.cols) &&
          Math.sign(adjacent.c - spec.centerC) === side) extra.set(index, adjacent)
      }
      for (const [index, cell] of extra) map.set(index, cell)
    }
    return map
  }, [activePart, legalCells, validCells, spec, orientation])
  const snap = useCallback((cell: HLGCell) => targets.get(cell.r * spec.cols + cell.c) ?? cell, [targets, spec.cols])
  const placementPreviewCell = pointerTile && snap(pointerTile)
  const handledPaletteDropRef = useRef<number | null>(null)

  const setDragState = (next: typeof drag) => {
    dragRef.current = next
    setDrag(next)
    onMovePreview(next?.moved ? { instanceId: next.id, cell: next.cell, copying: next.copying } : null)
  }

  useEffect(() => {
    const handleBlur = () => { setCtrlCopyMode(false); setDragState(null) }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDragState(null)
      if (event.key === 'Control') {
        setCtrlCopyMode(true)
        if (dragRef.current) setDragState({ ...dragRef.current, copying: true })
      }
    }
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Control') {
        setCtrlCopyMode(false)
        if (dragRef.current) {
          const current = dragRef.current
          setDragState({ ...current, copying: false })
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [design, hull, onMovePreview])

  const cellFromClient = (clientX: number, clientY: number): { cell: HLGCell; outOfBounds: boolean } | null => {
    const grid = gridRef.current
    if (!grid) return null
    const rect = grid.getBoundingClientRect()
    const r = spec.rows - 1 - Math.floor(((clientX - rect.left) / rect.width) * spec.rows)
    const c = Math.floor(((clientY - rect.top) / rect.height) * spec.cols)
    if (!Number.isFinite(c) || !Number.isFinite(r)) return null
    const outOfBounds = c < 0 || c >= spec.cols || r < 0 || r >= spec.rows
    return {
      cell: {
        c: clamp(c, 0, spec.cols - 1),
        r: clamp(r, 0, spec.rows - 1),
      },
      outOfBounds,
    }
  }

  const cellFromPointer = (event: ReactPointerEvent): { cell: HLGCell; outOfBounds: boolean } | null => cellFromClient(event.clientX, event.clientY)

  useEffect(() => {
    if (!paletteDrag || !selectedPart) return
    const pointerCell = cellFromClient(paletteDrag.x, paletteDrag.y)
    if (!pointerCell || pointerCell.outOfBounds || !hlgCellIsInsideHull(hull, pointerCell.cell)) {
      setPointerTile(null)
      return
    }
    setPointerTile(pointerCell.cell)
  }, [paletteDrag?.x, paletteDrag?.y, paletteDrag?.partId, selectedPart?.partId, hull, spec.cols, spec.rows])

  useEffect(() => {
    if (!paletteDrop || handledPaletteDropRef.current === paletteDrop.id) return
    handledPaletteDropRef.current = paletteDrop.id
    const pointerCell = cellFromClient(paletteDrop.x, paletteDrop.y)
    if (pointerCell && !pointerCell.outOfBounds && hlgCellIsInsideHull(hull, pointerCell.cell)) {
      onPartDrop(paletteDrop.partId, snap(pointerCell.cell))
    }
    setPointerTile(null)
    onPaletteDropHandled()
  }, [paletteDrop, hull, onPartDrop, onPaletteDropHandled, spec.cols, spec.rows, snap])

  const dragValid = drag && (!drag.moved || legalCells.has(drag.cell.r * spec.cols + drag.cell.c))

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>, component: HLGComponentInstance) => {
    const pointerCell = cellFromPointer(event)
    if (!pointerCell) return
    suppressCopyClick.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
    event.stopPropagation()
    onSelectComponent(component.instanceId)
    setDragState({
      id: component.instanceId,
      startX: event.clientX, startY: event.clientY,
      cell: component.cell,
      moved: false,
      copying: event.ctrlKey || ctrlCopyMode,
      deleteCandidate: false,
    })
  }

  // The pointer targets the highlighted centre, even when grabbing a part by its edge.
  const dragAtPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current
    if (!current || (!current.moved && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 5)) return current
    const target = cellFromPointer(event)
    if (!target) return null
    return {
      ...current,
      cell: snap(target.cell),
      moved: true,
      copying: event.ctrlKey || ctrlCopyMode,
      deleteCandidate: target.outOfBounds || !hlgCellIsInsideHull(hull, target.cell),
    }
  }

  const updateDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const next = dragAtPointer(event)
    if (next !== dragRef.current) setDragState(next)
  }

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = dragAtPointer(event)
    if (!current) return setDragState(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    event.preventDefault()
    event.stopPropagation()
    if (current.deleteCandidate && current.moved && !current.copying) {
      onDeleteComponent(current.id)
    } else if (!current.deleteCandidate && current.moved) {
      // Captured pointers also click the source after drop. Keep the copy tool active.
      if (current.copying) suppressCopyClick.current = onCopyComponent(current.id, current.cell)
      else onMoveComponent(current.id, current.cell)
    }
    setDragState(null)
  }

  const dropPartOnCell = (event: ReactDragEvent<HTMLElement>, cell: HLGCell) => {
    const partId = event.dataTransfer.getData('application/x-battleship-part') || event.dataTransfer.getData('text/plain')
    if (!partId) return
    event.preventDefault()
    event.stopPropagation()
    setPointerTile(null)
    onPartDrop(partId, snap(cell))
  }

  const dragPartOverCell = (event: ReactDragEvent<HTMLElement>, cell: HLGCell) => {
    if (!hlgCellIsInsideHull(hull, cell)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setPointerTile(cell)
  }

  const dragPartOverPointer = (event: ReactDragEvent<HTMLElement>) => {
    const pointerCell = cellFromClient(event.clientX, event.clientY)
    if (!pointerCell) return
    dragPartOverCell(event, pointerCell.cell)
  }

  const dragPartOverPointerCapture = (event: ReactDragEvent<HTMLElement>) => {
    if (!isPalettePartDrag(event)) return
    dragPartOverPointer(event)
    event.stopPropagation()
  }

  const dropPartAtPointer = (event: ReactDragEvent<HTMLElement>) => {
    const pointerCell = cellFromClient(event.clientX, event.clientY)
    if (!pointerCell) return
    dropPartOnCell(event, pointerCell.cell)
  }

  const dropPartAtPointerCapture = (event: ReactDragEvent<HTMLElement>) => {
    if (!isPalettePartDrag(event)) return
    dropPartAtPointer(event)
  }

  const updatePlacementPreviewFromPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (!selectedPart || dragRef.current || paletteDrag) return
    const pointerCell = cellFromClient(event.clientX, event.clientY)
    if (!pointerCell || pointerCell.outOfBounds || !hlgCellIsInsideHull(hull, pointerCell.cell)) {
      setPointerTile(null)
      return
    }
    setPointerTile(pointerCell.cell)
  }

  const placeSelectedPartAtPointer = (event: ReactPointerEvent<HTMLElement> | ReactMouseEvent<HTMLElement>): boolean => {
    if (!selectedPart) return false
    const pointerCell = cellFromClient(event.clientX, event.clientY)
    if (!pointerCell || pointerCell.outOfBounds || !hlgCellIsInsideHull(hull, pointerCell.cell)) return false
    if (componentAtCell(design, pointerCell.cell, selectedPart)) return false
    onCellClick(snap(pointerCell.cell))
    return true
  }

  const frame = drawingFrame(hull)
  const overlayDesign = drawingDesign
  const cells = []
  for (let r = 0; r < spec.rows; r++) {
    for (let c = 0; c < spec.cols; c++) {
      const cell = { c, r }
      const inside = hlgCellIsInsideHull(hull, cell)
      const zones = hlgCellZones(hull, cell)
      const candidate = legalCells.has(r * spec.cols + c)
      const covered = targets.has(r * spec.cols + c)
      const cellAction = selectedPart ? '配置' : '移動'
      const edgeClass = inside ? [
        !hlgCellIsInsideHull(hull, { c, r: r - 1 }) ? ' sd-hlg-cell--edge-fore' : '',
        !hlgCellIsInsideHull(hull, { c, r: r + 1 }) ? ' sd-hlg-cell--edge-aft' : '',
        !hlgCellIsInsideHull(hull, { c: c - 1, r }) ? ' sd-hlg-cell--edge-port' : '',
        !hlgCellIsInsideHull(hull, { c: c + 1, r }) ? ' sd-hlg-cell--edge-starboard' : '',
      ].join('') : ''
      cells.push(
        <button
          key={`${c},${r}`}
          className={`sd-hlg-cell${inside ? ' sd-hlg-cell--inside' : ''}${zones.includes('side') ? ' sd-hlg-cell--side' : ''}${candidate ? selectedPart ? ' sd-hlg-cell--valid' : ' sd-hlg-cell--movable' : covered ? ' sd-hlg-cell--snap' : ''}${edgeClass}`}
          style={{ gridColumn: spec.rows - r, gridRow: c + 1 }}
          onMouseEnter={() => setPointerTile(cell)}
          onFocus={() => setPointerTile(cell)}
          onClick={() => {
            setPointerTile(cell)
            onCellClick(snap(cell))
          }}
          onDragOver={(event) => {
            if (inside) {
              event.preventDefault()
              event.dataTransfer.dropEffect = 'copy'
              setPointerTile(cell)
            }
          }}
          onDrop={(event) => dropPartOnCell(event, cell)}
          type="button"
          aria-label={`${c},${r}`}
          aria-description={covered ? `${cellAction}できます` : undefined}
        />,
      )
    }
  }

  return (
    <div className="sd-hlg-grid-wrap" style={{ width: `min(100cqw, ${100000 / (frame.beam + 70)}cqh)`, aspectRatio: `1000 / ${frame.beam + 70}` }}>
      <div
        ref={gridRef}
        className="sd-hlg-grid"
        style={{
          gridTemplateColumns: `repeat(${spec.rows}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${spec.cols}, minmax(0, 1fr))`,
          position: 'absolute', width: `${frame.width / 10}%`, left: `${frame.left / 10}%`,
          top: '50%', transform: 'translateY(-50%)', aspectRatio: `${frame.width} / ${frame.height}`,
        }}
        onMouseLeave={() => setPointerTile(null)}
        onDragOverCapture={dragPartOverPointerCapture}
        onDropCapture={dropPartAtPointerCapture}
        onDragOver={dragPartOverPointer}
        onDrop={dropPartAtPointer}
        onPointerMove={updatePlacementPreviewFromPointer}
      >
        <HullPlanOutline hull={hull} design={overlayDesign} refitPlan={refitPlan} selectedId={selectedComponentId} showMachinery={layer === 'deck'} />
        {cells}
        {layer === 'deck' && <GunBarrelOverlay hull={hull} design={overlayDesign} selectedId={selectedComponentId}
          preview={selectedPart && placementPreviewCell && !componentAtCell(design, placementPreviewCell, selectedPart) ? { partId: selectedPart.partId, category: selectedPart.category, cell: placementPreviewCell, rotation: placementRotation(spec, selectedPart, placementPreviewCell, copyRotation), barrels: slotBarrels(design, selectedPart, selectedWeaponSlot ?? undefined), instanceId: 'barrel-preview', mountHeight: placementHeight } : undefined} />}
        <div
          className="sd-hlg-centerline"
          style={{ gridColumn: `1 / span ${spec.rows}`, gridRow: `${spec.centerC + 1}` }}
        />
        {selectedPart && placementPreviewCell && !componentAtCell(design, placementPreviewCell, selectedPart) && (() => {
          const rotation = placementRotation(spec, selectedPart, placementPreviewCell, copyRotation)
          const footprint = rotateFootprint(selectedPart.footprint, rotation)
          const previewComponent: HLGComponentInstance = {
            instanceId: 'placement-preview',
            mountHeight: placementHeight,
            partId: selectedPart.partId,
            category: selectedPart.category,
            cell: placementPreviewCell,
            rotation,
            barrels: slotBarrels(design, selectedPart, selectedWeaponSlot ?? undefined),
            weaponSlot: selectedPart.type ? selectedWeaponSlot ?? undefined : undefined,
          }
          const rect = componentRect(previewComponent, selectedPart)
          const valid = legalCells.has(placementPreviewCell.r * spec.cols + placementPreviewCell.c)
          const mirroredCell = mirrorPlacement ? mirroredPlacementCell(hull, placementPreviewCell) : null
          const mirrorPreview = mirroredCell && valid ? (() => {
            const withOriginal = { ...design, components: [...design.components, previewComponent] }
            const opposite = mirroredRotation(selectedPart, rotation)
            const mirrorValid = canPlaceHLGPart(hull, withOriginal, selectedPart, mirroredCell, opposite, selectedWeaponSlot ?? undefined, placementHeight)
            const mirroredComponent = { ...previewComponent, instanceId: 'placement-preview-mirror', cell: mirroredCell, rotation: opposite }
            return { rect: componentRect(mirroredComponent, selectedPart), valid: mirrorValid, component: mirroredComponent }
          })() : null
          const ghost = (item: HLGComponentInstance, legal: boolean) => {
            const { x, y } = frame.origin(item)
            const lines = partDrawing(frame, item, selectedPart)
            return <svg className="sd-hull-plan-outline" viewBox={`${frame.left} ${-frame.height / 2} ${frame.width} ${frame.height}`} aria-hidden="true">
              <path d={lines.plan + (lines.battery?.plan ?? '')} transform={`translate(${x} ${y})`}
                fill="none" stroke={legal ? '#9cffb0' : '#ff7272'} strokeWidth="1" />
            </svg>
          }
          return (
            <>
              {layer === 'deck' && ghost(previewComponent, valid)}
              {layer === 'deck' && mirrorPreview && ghost(mirrorPreview.component, mirrorPreview.valid)}
              <div
                className={`sd-hlg-placement-ghost sd-hlg-component--${selectedPart.category}${valid ? ' sd-hlg-placement-ghost--valid' : ' sd-hlg-placement-ghost--invalid'}`}
                style={{
                  gridColumn: `${spec.rows - Math.floor(rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
                  gridRow: `${Math.floor(rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
                }}
              >
                {layer === 'internal' && <PartPlanDrawing part={selectedPart} rotation={rotation} />}<span className="sd-plan-part-label">{shortPartName(selectedPart)}</span>
              </div>
              {mirrorPreview && (
                <div
                  className={`sd-hlg-placement-ghost sd-hlg-placement-ghost--mirror sd-hlg-component--${selectedPart.category}${mirrorPreview.valid ? ' sd-hlg-placement-ghost--valid' : ' sd-hlg-placement-ghost--invalid'}`}
                  style={{
                    gridColumn: `${spec.rows - Math.floor(mirrorPreview.rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
                    gridRow: `${Math.floor(mirrorPreview.rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
                  }}
                >
                  {layer === 'internal' && <PartPlanDrawing part={selectedPart} rotation={mirrorPreview.component.rotation} />}<span className="sd-plan-part-label">対称</span>
                </div>
              )}
            </>
          )
        })()}
        {design.components.map(component => {
          const part = HLG_PART_BY_ID[component.partId]
          if (!part || part.category === 'aux' || isMachinery(part.category) !== machinery || designerLayerForPart(part) !== layer) return null
          const displayedComponent = drawingDesign.components.find(item => item.instanceId === component.instanceId) ?? component
          const footprint = rotateFootprint(part.footprint, displayedComponent.rotation)
          const rect = componentRect(displayedComponent, part)
          return (
            <button
              key={component.instanceId}
              className={`sd-hlg-component sd-hlg-component--${component.category}${selectedComponentId === component.instanceId ? ' sd-hlg-component--selected' : ''}${drag?.id === component.instanceId ? ' sd-hlg-component--dragging' : ''}${drag?.id === component.instanceId && drag.copying ? ' sd-hlg-component--copying' : ''}${drag?.id === component.instanceId && drag.deleteCandidate ? ' sd-hlg-component--delete' : ''}${drag?.id === component.instanceId && !dragValid && !drag.deleteCandidate ? ' sd-hlg-component--invalid' : ''}`}
              style={{
                gridColumn: `${spec.rows - Math.floor(rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
                gridRow: `${Math.floor(rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
              }}
              onPointerDown={(event) => beginDrag(event, component)}
              onPointerMove={updateDrag}
              onPointerUp={finishDrag}
              onPointerCancel={() => setDragState(null)}
              onLostPointerCapture={() => setDragState(null)}
              onClick={(event) => {
                event.stopPropagation()
                if (event.detail && suppressCopyClick.current) {
                  suppressCopyClick.current = false
                  return
                }
                if (placeSelectedPartAtPointer(event)) return
                onSelectComponent(component.instanceId)
              }}
              type="button"
              aria-pressed={selectedComponentId === component.instanceId}
              data-blocked={blocked.has(component.instanceId) || undefined}
              aria-label={`${part.name}、砲台高${normalizedMountHeight(component.mountHeight)}m、${component.rotation}度${blocked.has(component.instanceId) ? '、' + blocked.get(component.instanceId)!.blockers.map(b => b.direction).join('・') + '射線が遮られています' : ''}`}
              title={`${part.name} / ${component.rotation}°${isGunMount(part.type) ? ` / 砲台高 ${normalizedMountHeight(component.mountHeight)}m` : ''}`}
            >
              {layer === 'internal' && <PartPlanDrawing part={part} rotation={component.rotation} barrels={component.barrels} />}<span className="sd-plan-part-label">{shortPartName(part)}</span>
            </button>
          )
        })}
        {drag?.copying && (() => {
          const source = design.components.find(component => component.instanceId === drag.id)
          const part = source ? HLG_PART_BY_ID[source.partId] : undefined
          if (!source || !part) return null
          const rotation = placementRotation(spec, part, drag.cell, source.rotation)
          const footprint = rotateFootprint(part.footprint, rotation)
          const rect = componentRect({ ...source, cell: drag.cell, rotation }, part)
          return (
            <div
              className={`sd-hlg-copy-ghost sd-hlg-component--${source.category}${drag.deleteCandidate ? ' sd-hlg-copy-ghost--delete' : ''}${!dragValid && !drag.deleteCandidate ? ' sd-hlg-copy-ghost--invalid' : ''}`}
              style={{
                gridColumn: `${spec.rows - Math.floor(rect.top) - Math.ceil(footprint.h) + 1} / span ${Math.ceil(footprint.h)}`,
                gridRow: `${Math.floor(rect.left) + 1} / span ${Math.ceil(footprint.w)}`,
              }}
            >
              {layer === 'internal' && <PartPlanDrawing part={part} rotation={source.rotation} barrels={source.barrels} />}<span className="sd-plan-part-label">コピー</span>
            </div>
          )
        })()}
        {selectedComponentId && (() => {
          const component = drawingDesign.components.find(item => item.instanceId === selectedComponentId)
          const part = component ? HLG_PART_BY_ID[component.partId] : undefined
          return component && part?.type
            ? <FiringArcOverlay component={component} part={part} frame={frame} blockers={blocked.get(component.instanceId)?.blockers.map(b => b.target.component)} />
            : null
        })()}
        {(ctrlCopyMode || drag?.copying) && <div className="sd-hlg-copy-mode">コピー中</div>}
      </div>
    </div>
  )
}

function FiringArcOverlay({
  component,
  part,
  frame,
  blockers,
}: {
  blockers?: HLGComponentInstance[]
  component: HLGComponentInstance
  part: HLGPartDefinition
  frame: ReturnType<typeof drawingFrame>
}) {
  if (!part.type) return null
  const mount = cellToMount(component.cell.c, component.cell.r, frame.spec)
  const arc = firingArcForWeapon(part.type, mount)
  const { x: cx, y: cy } = frame.origin(component)
  const arcRadius = 65
  const safePath = arcPath(cx, cy, arcRadius, arc)
  const dangerPath = circlePath(cx, cy, arcRadius)
  return (
    <svg className="sd-hlg-arc-overlay" viewBox={`${frame.left} ${-frame.height / 2} ${frame.width} ${frame.height}`} aria-hidden="true">
      <path d={dangerPath} className="sd-hlg-arc-danger" />
      <path d={safePath} className="sd-hlg-arc-safe" />
      <path d={safePath} className="sd-hlg-arc-line" />
      {blockers?.map(blocker => <path key={blocker.instanceId} data-blocked-line="" d={`M${cx} ${cy} H${frame.origin(blocker).x}`} stroke="#ff8467" strokeWidth="2.5" strokeDasharray="5 3" />)}
      <circle cx={cx} cy={cy} r="2" className="sd-hlg-arc-origin" />
      <text x={cx + 8} y={cy - 10} className="sd-hlg-arc-label">{firingArcLabel(arc)}</text>
    </svg>
  )
}

function arcPath(cx: number, cy: number, radius: number, arc: FiringArc): string {
  if (arc.width >= Math.PI * 2 - 0.001) {
    return circlePath(cx, cy, radius)
  }
  const start = arc.center - arc.width / 2
  const end = arc.center + arc.width / 2
  const p1 = arcPoint(cx, cy, radius, start)
  const p2 = arcPoint(cx, cy, radius, end)
  const large = arc.width > Math.PI ? 1 : 0
  return `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${radius} ${radius} 0 ${large} 1 ${p2.x} ${p2.y} Z`
}

function circlePath(cx: number, cy: number, radius: number): string {
  return [
    `M ${cx} ${cy}`,
    `m ${-radius} 0`,
    `a ${radius} ${radius} 0 1 0 ${radius * 2} 0`,
    `a ${radius} ${radius} 0 1 0 ${-radius * 2} 0`,
    'Z',
  ].join(' ')
}

function arcPoint(cx: number, cy: number, radius: number, angle: number): { x: number; y: number } {
  return {
    x: cx + Math.cos(angle) * radius,
    y: cy + Math.sin(angle) * radius,
  }
}

function HLGStatsPanel({ stats }: { stats: ReturnType<typeof calcStats> }) {
  return (
    <div className="sd-stats">
      <div className="sd-section-title">性能パラメータ</div>
      <div className="sd-stats-grid">
        <StatRow label="総火力" value={stats.totalFirepower.toFixed(0)} color="#f97316" />
        <StatRow label="対空力" value={stats.totalAntiAir.toFixed(0)} color="#4ade80" />
        {stats.galleryPower > 0 && <StatRow label="うち自動対空" value={String(stats.galleryPower)} color="#4ade80" />}
        <StatRow label="砲の散布角縮小" value={`${stats.systems.accuracy / 2}%`} color="#38bdf8" />
        <StatRow label="推定速力" value={`${stats.speed.toFixed(1)} kt`} color="#a78bfa" />
        <StatRow label="旋回性能" value={stats.turnRate.toFixed(1)} color="#fb923c" />
        <StatRow label="機関出力" value={`${stats.powerProvided}/${stats.powerRequired}`} color="#22c55e" />
        <StatRow label="排煙能力" value={`${stats.smokeProvided}/${stats.smokeRequired}`} color="#eab308" />
        <StatRow label="装甲防御" value={`${stats.armorDefense}%`} color="#facc15" />
        <StatRow label="水中防御" value={`${stats.underwaterDefense}%`} color="#38bdf8" />
      </div>

      <section className="sd-system-totals" aria-label="艦船設備の合計">
        <div className="sd-section-title">艦船設備の合計</div>
        <p>各能力は100で上限。項目を開くと現在の効果と上限を確認できます。</p>
        {systemRows(stats.systems).map(row => <details key={row.key} data-system={row.key}>
          <summary>
            <span>{row.label}</span>
            <b>{row.value} / 100</b>
            <span className="sd-system-meter" aria-hidden="true"><i style={{ width: row.value + '%' }} /></span>
          </summary>
          <p>{row.value ? '現在　' + systemEffect(row.key, row.value) : '現在は効果なし'}
            {row.value < 100 && <><br />100で{row.effect}</>}</p>
        </details>)}
      </section>

      <EngineBalancePanel stats={stats} />

      <div className="sd-section-title" style={{ marginTop: 16 }}>検証</div>
      {stats.warnings.length === 0 ? (
        <div className="sd-hlg-ok">出撃可能</div>
      ) : (
        <ul className="sd-hlg-warnings">
          {stats.warnings.slice(0, 8).map(warning => <li key={warning}>{warning}</li>)}
        </ul>
      )}
    </div>
  )
}

function ArmorPlanPanel({
  design,
  stats,
  onChange,
}: {
  design: HLGDesign
  stats: ReturnType<typeof calcStats>
  onChange: (field: 'belt' | 'deck', value: ArmorDefenseKey) => void
}) {
  return (
    <div className="sd-armor-panel">
      <div className="sd-section-title">防御設定</div>
      <label className="sd-armor-field">
        <span>舷側防御</span>
        <select value={armorSelectValue(design.armorPlan.belt)} onChange={event => onChange('belt', event.target.value as ArmorDefenseKey)}>
          {ARMOR_DEFENSE_OPTIONS.map(option => (
            <option key={option.key} value={option.key}>{option.label}</option>
          ))}
        </select>
      </label>
      <label className="sd-armor-field">
        <span>甲板防御</span>
        <select value={armorSelectValue(design.armorPlan.deck)} onChange={event => onChange('deck', event.target.value as ArmorDefenseKey)}>
          {ARMOR_DEFENSE_OPTIONS.map(option => (
            <option key={option.key} value={option.key}>{option.label}</option>
          ))}
        </select>
      </label>
      <div className="sd-armor-summary">
        <div><span>VP</span><strong>{stats.vitalPartRatio.toFixed(1)}%</strong></div>
        <div><span>形式</span><strong>{stats.defenseScheme}</strong></div>
        <div><span>装甲重量</span><strong>{stats.armorWeight.toLocaleString()}t</strong></div>
        <div><span>甲板</span><strong>{stats.deckDefense}%</strong></div>
      </div>
      <div className="sd-armor-note">
        VPは重要部品の最前端から最後端まで。54%未満なら集中防御になります。
      </div>
    </div>
  )
}

function armorSelectValue(value: HLGDesign['armorPlan']['belt']): ArmorDefenseKey {
  if (typeof value === 'string') return value
  if (value <= 0) return 'none'
  if (value <= 3) return '10cm'
  if (value <= 6) return '12cm'
  if (value <= 8) return '14cm'
  if (value <= 10) return '15cm'
  if (value <= 15) return '20cm'
  if (value <= 20) return '25cm'
  if (value <= 25) return '31cm'
  if (value <= 30) return '36cm'
  if (value <= 38) return '38cm'
  if (value <= 47) return '41cm'
  if (value <= 58) return '43cm'
  if (value <= 70) return '46cm'
  if (value <= 77) return '51cm'
  if (value <= 83) return '56cm'
  return '61cm'
}

function EngineBalancePanel({ stats }: { stats: ReturnType<typeof calcStats> }) {
  const boilerBalance = stats.boilerPowerProvided - stats.turbinePowerRequired - stats.auxPowerRequired
  const smokeBalance = stats.smokeProvided - stats.smokeRequired
  const boilerDemand = Math.max(1, stats.turbinePowerRequired + stats.auxPowerRequired)
  const smokeDemand = Math.max(1, stats.smokeRequired)
  return (
    <div className="sd-engine-balance">
      <div className="sd-section-title">機関バランス</div>
      <EngineBalanceRow
        label="機関出力"
        value={`${stats.boilerPowerProvided} / 要求 ${stats.turbinePowerRequired + stats.auxPowerRequired}`}
        balance={boilerBalance}
        ratio={stats.boilerPowerProvided / boilerDemand}
      />
      <EngineBalanceRow
        label="蒸気タービン"
        value={`要求 ${stats.turbinePowerRequired} / 推進 +${stats.turbinePowerProvided}`}
        balance={stats.boilerPowerProvided - stats.turbinePowerRequired}
        ratio={stats.turbinePowerRequired ? stats.boilerPowerProvided / stats.turbinePowerRequired : 1}
      />
      <EngineBalanceRow
        label="煙突排煙"
        value={`${stats.smokeProvided} / 要求 ${stats.smokeRequired}`}
        balance={smokeBalance}
        ratio={stats.smokeProvided / smokeDemand}
      />
      <div className="sd-engine-note">
        蒸気タービンにはボイラーが必要です。ガスタービンと原子力は主缶・主機を兼ねます。
      </div>
    </div>
  )
}

function EngineBalanceRow({
  label,
  value,
  balance,
  ratio,
}: {
  label: string
  value: string
  balance: number
  ratio: number
}) {
  const ok = balance >= 0
  return (
    <div className={`sd-engine-row${ok ? ' sd-engine-row--ok' : ' sd-engine-row--bad'}`}>
      <div className="sd-engine-head">
        <span className="sd-engine-label">{label}</span>
        <span className="sd-engine-value">{value}</span>
      </div>
      <div className="sd-engine-bar" aria-hidden="true">
        <div className="sd-engine-fill" style={{ width: `${Math.min(100, Math.max(0, ratio * 100))}%` }} />
      </div>
      <div className="sd-engine-balance-text">{ok ? `余裕 +${balance}` : `不足 ${Math.abs(balance)}`}</div>
    </div>
  )
}

function GroupedLoadoutPanel({
  auxiliaryCards,
  weaponSlots,
  selectedPartId,
  onSelect,
  onAdd,
  onRemove,
}: {
  auxiliaryCards: ReactNode[]
  weaponSlots: WeaponSlotItem[]
  selectedPartId: string | null
  onSelect: (slotIndex: number) => void
  onAdd: (slotIndex: number) => void
  onRemove: (slotIndex: number) => void
}) {
  const armaments = weaponSlots
    .filter((slot): slot is WeaponSlotItem & { part: HLGPartDefinition } => !!slot.part)
    .sort((a, b) => loadoutGroupSort(a.part) - loadoutGroupSort(b.part) || a.slot - b.slot)
  return (
    <section className="sd-loadout-panel">
      <div className="sd-loadout-groups">
        <GroupedLoadoutColumn title="兵装" groups={armaments} selectedPartId={selectedPartId} onSelect={onSelect} onAdd={onAdd} onRemove={onRemove} />
        <div className="sd-loadout-group-column">
          <div className="sd-loadout-group-title">補助兵装</div>
          {auxiliaryCards.length ? auxiliaryCards : <div className="sd-loadout-group-empty">未装備</div>}
        </div>
      </div>
    </section>
  )
}

const machinegunLines = machinegunGroup.columns.map(({ key, ids }) =>
  key === 'MG20' ? ['part.weapon.weapon.aa.20mm.dd', ...ids] : ids)
const gunCounts = Array.from({ length: MAX_MAIN_GUN_BARRELS }, (_, i) => i + 1)

function BarrelPicker({ slot, part, available, onChange }: {
  slot: WeaponSlotItem
  part: HLGPartDefinition
  available: HLGPartDefinition[]
  onChange: (part: HLGPartDefinition, barrels: number) => void
}) {
  const line = machinegunLines.find(ids => ids.includes(part.partId))
  if (!line && part.type !== 'gun') return null
  const choices = line
    ? line.flatMap(id => {
        const model = HLG_PART_BY_ID[id]
        return model?.barrels ? [{ model, count: model.barrels }] : []
      })
    : gunCounts.map(count => ({ model: part, count }))
  return <label className="sd-barrel-picker">
    <span>連装数</span>
    <select aria-label={`スロット${slot.slot + 1}の連装数（全${slot.count}基）`}
      value={slot.components[0]?.barrels ?? part.barrels ?? 1}
      onChange={event => {
        const choice = choices.find(item => item.count === Number(event.target.value))
        if (choice) onChange(choice.model, choice.count)
      }}>
      {choices.map(({ model, count }) => <option key={count} value={count} disabled={!available.includes(model)}>
        {barrelLabel(count)}{!available.includes(model) && '（未開発）'}
      </option>)}
    </select>
    全{slot.count}基
  </label>
}

function barrelLabel(count: number) {
  return count === 1 ? '単装' : count + '連装'
}

function refitName(part: HLGPartDefinition, barrels?: number) {
  return part.type === 'gun' ? part.name.replace(/(?:単装|[2-7]?連装)砲$/, '砲') + ' · ' + barrelLabel(mainGunCount(part, barrels)) : part.name
}

function RefitStats({ part, barrels }: { part: HLGPartDefinition; barrels?: number }) {
  const config = researchWeapon(part)
  const shots = part.type ? salvoSize(part.type, barrels ?? part.barrels ?? 1) : 0
  const damage = (n: number) => config && [config.damageMin, config.damageMax].map(value => +(value * n).toFixed(1)).join('〜')
  const stats = config ? [
    ['攻撃力 / 発', damage(1)], ['一斉射 / 基', damage(shots)], ['射程', config.maxRange],
    ['装填時間', +(config.cooldown / TICKS_PER_SECOND).toFixed(2) + '秒'],
  ] : [
    ...systemRows(partRatings(part.partId)).map(row => [row.label, '+' + row.value]),
    ['必要電力', part.requires?.power ?? 0],
  ]
  stats.push(['重量 / 基', mountedWeight(part, barrels) + ' t'])
  return <>
    <strong>{refitName(part, barrels)}</strong>
    {stats.map(([label, value]) => <span key={label}><small>{label}</small>{value}</span>)}
  </>
}

function RefitDialog({ title, current, count, currentBarrels, choices, onApply, onClose }: {
  title: string
  current: HLGPartDefinition | null
  count: number
  currentBarrels?: number
  choices: HLGPartDefinition[]
  onApply: (part: HLGPartDefinition | null, all?: boolean, barrels?: number) => string
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const installed = current?.type === 'gun' ? mainGunCount(current, currentBarrels) : undefined
  const [barrels, setBarrels] = useState(installed ?? 0)
  useLayoutEffect(() => { dialog.current?.showModal() }, [])
  const apply = (part: HLGPartDefinition | null, all = false) => {
    const message = onApply(part, all, barrels || undefined)
    if (message) setError(message)
    else dialog.current?.close()
  }
  const matches = choices.filter(part => part !== current && normalizePartSearch(part.name).includes(normalizePartSearch(search)))
  const changeCount = current && installed && barrels !== installed
  return (
    <dialog ref={dialog} className="sd-refit" aria-label={title} onClose={onClose}>
      <header><strong>{title}</strong><button type="button" onClick={() => dialog.current?.close()}>閉じる</button></header>
      {current && <div className="sd-refit-current">
        <strong>現在の装備 · {count}基</strong>
        <button type="button" onClick={() => apply(null)}>1基外す</button>
        {count > 1 && <button type="button" onClick={() => apply(null, true)}>全{count}基外す</button>}
      </div>}
      {current && <div className="sd-refit-row sd-refit-installed"><RefitStats part={current} barrels={currentBarrels} /></div>}
      {choices.some(part => part.type === 'gun') && <div className="sd-refit-barrels">
        <label>主砲の砲身数 <select value={barrels} onChange={event => { setBarrels(Number(event.target.value)); setError('') }}>
          {!installed && <option value={0}>標準</option>}
          {gunCounts.map(count => <option key={count} value={count}>{barrelLabel(count)}</option>)}
        </select></label>
        {changeCount && <button type="button" onClick={() => apply(current)}>現在の主砲を{barrelLabel(barrels)}に変更</button>}
      </div>}
      {changeCount && <div className="sd-refit-row sd-refit-preview"><RefitStats part={current} barrels={barrels} /></div>}
      <label>{current ? current.type ? `同じ位置で${count}基を換装` : '1基を換装' : '1基を追加'}
        <input type="search" placeholder="装備名で検索" value={search} onChange={e => setSearch(e.target.value)} />
      </label>
      {error && <div role="alert">{error}</div>}
      <div className="sd-refit-options">
        {matches.map(part => <button className="sd-refit-row" type="button" key={part.partId} onClick={() => apply(part)}>
          <RefitStats part={part} barrels={part.type === 'gun' ? barrels || undefined : part.barrels} />
        </button>)}
        {!matches.length && <span>候補がありません</span>}
      </div>
    </dialog>
  )
}

function WeaponSlotStrip({
  slots,
  selectedWeaponSlot,
  onSelect,
}: {
  slots: WeaponSlotItem[]
  selectedWeaponSlot: number | null
  onSelect: (slotIndex: number) => void
}) {
  const used = slots.filter(slot => !!slot.part).length
  return (
    <div className="sd-loadout-slots">
      <div className="sd-loadout-slots-title">兵装スロット {used}/{MAX_WEAPON_SLOTS} <small>選んで換装・追加</small></div>
      <div className="sd-loadout-slot-grid">
        {slots.map((part, index) => {
          const selected = selectedWeaponSlot === index
          return (
            <button
              key={index}
              className={`sd-loadout-slot-cell${part.part ? ' sd-loadout-slot-cell--filled' : ''}${selected ? ' sd-loadout-slot-cell--selected' : ''}`}
              type="button"
              onClick={() => onSelect(index)}
              aria-pressed={selected}
              aria-haspopup="dialog"
              title={part.part ? `${refitName(part.part, part.components[0]?.barrels)} ×${part.count}` : undefined}
              aria-label={`兵装スロット${index + 1}${part.part ? ` ${part.part.name}` : ' 空'}`}
            >
              <span className="sd-loadout-slot-index">{index + 1}</span>
              <span className="sd-loadout-slot-name">{part.part ? shortSlotPartName(part.part) + (part.part.type === 'gun' ? ' ' + barrelLabel(mainGunCount(part.part, part.components[0]?.barrels)) : '') : '空'}</span>
              {part.part && <span>×{part.count}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function GroupedLoadoutColumn({
  title,
  groups,
  selectedPartId,
  onSelect,
  onAdd,
  onRemove,
}: {
  title: string
  groups: (WeaponSlotItem & { part: HLGPartDefinition })[]
  selectedPartId: string | null
  onSelect: (slotIndex: number) => void
  onAdd: (slotIndex: number) => void
  onRemove: (slotIndex: number) => void
}) {
  return (
    <div className="sd-loadout-group-column">
      <div className="sd-loadout-group-title">{title}</div>
      {groups.length === 0 ? (
        <div className="sd-loadout-group-empty">未配置</div>
      ) : groups.map(group => (
        <div
          key={`${group.slot}:${group.part.partId}`}
          className={`sd-loadout-group-row${group.part.partId === selectedPartId ? ' sd-loadout-group-row--selected' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => onSelect(group.slot)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onSelect(group.slot)
            }
          }}
        >
          <div className="sd-loadout-group-main">
            <span className="sd-loadout-group-name">{refitName(group.part, group.components[0]?.barrels)}</span>
            <span className="sd-loadout-group-meta">
              {group.part.footprint.w}x{group.part.footprint.h}
              {group.part.weight ? ` / ${mountedWeight(group.part, group.components[0]?.barrels)}t` : ''}
            </span>
          </div>
          <div className="sd-loadout-group-count">S{group.slot + 1} / {group.count}基</div>
          <div className="sd-loadout-group-actions">
            <button
              className="sd-loadout-group-btn"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onRemove(group.slot)
              }}
              aria-label={`${group.part.name}を減らす`}
            >
              -
            </button>
            <button
              className="sd-loadout-group-btn"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onAdd(group.slot)
              }}
              data-placement-action=""
              aria-label={`${group.part.name}を増やす`}
            >
              +
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

function StatRow({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="sd-stat-row">
      <span className="sd-stat-label">{label}</span>
      <span className="sd-stat-value" style={{ color }}>{value}</span>
    </div>
  )
}

interface PalettePartGroup {
  label: string
  order: number
  parts: HLGPartDefinition[]
}

interface WeaponSlotItem {
  slot: number
  part: HLGPartDefinition | null
  count: number
  components: HLGComponentInstance[]
}

function groupPaletteParts(parts: HLGPartDefinition[]): PalettePartGroup[] {
  const groups = new Map<string, PalettePartGroup>()
  for (const part of parts) {
    const label = part.weaponFamily ?? partTypeLabel(part)
    const order = paletteGroupOrder(part)
    const group = groups.get(label)
    if (group) group.parts.push(part)
    else groups.set(label, { label, order, parts: [part] })
  }
  return [...groups.values()]
    .map(group => ({ ...group, parts: group.parts.sort((a, b) => palettePartSort(a) - palettePartSort(b) || a.weight - b.weight || a.name.localeCompare(b.name)) }))
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
}

function normalizePartSearch(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

function partTypeLabel(part: HLGPartDefinition): string {
  if (part.type) return WEAPON_TYPE_LABEL[part.type]
  return CATEGORY_LABEL[part.category]
}

function paletteGroupOrder(part: HLGPartDefinition): number {
  if (part.type === 'gun') return 10
  if (part.type === 'secondary') return 20
  if (part.type === 'torpedo') return 30
  if (part.type === 'aa') return 40
  if (part.type === 'missile') return 50
  if (part.category === 'bridge') return 60
  if (part.category === 'funnel') return 70
  if (part.category === 'boiler') return 80
  if (part.category === 'turbine') return 90
  if (part.category === 'aux') return 100
  if (part.category === 'armor') return 110
  return 999
}

function palettePartSort(part: HLGPartDefinition): number {
  if (part.type) return part.cost
  return part.weight
}

function availableSlot(design: HLGDesign, part: HLGPartDefinition): number | null {
  const slots = weaponSlotItems(design)
  return slots.find(slot => slot.part?.partId === part.partId)?.slot ?? slots.find(slot => !slot.part)?.slot ?? null
}

function weaponSlotItems(design: HLGDesign): WeaponSlotItem[] {
  return Array.from({ length: MAX_WEAPON_SLOTS }, (_, slot) => {
    const components = design.components.filter(component => component.weaponSlot === slot && !!HLG_PART_BY_ID[component.partId]?.type)
    const part = components[0] ? HLG_PART_BY_ID[components[0].partId] ?? null : null
    return { slot, part, count: components.length, components }
  })
}

function loadoutGroupSort(part: HLGPartDefinition): number {
  if (part.type === 'gun') return 10
  if (part.type === 'torpedo') return 20
  if (part.type === 'missile') return 30
  if (part.type === 'secondary') return 40
  if (part.type === 'aa') return 50
  return 60
}

function componentAtCell(design: HLGDesign, cell: HLGCell, placingPart?: HLGPartDefinition, layer?: 'deck' | 'internal'): HLGComponentInstance | null {
  return design.components.find(component => {
    const part = HLG_PART_BY_ID[component.partId]
    if (!part || part.category === 'aux') return false
    if (layer && designerLayerForPart(part) !== layer) return false
    if (placingPart && !componentsShareDesignerLayer(part, placingPart)) return false
    const rect = componentRect(component, part)
    return cell.c >= Math.floor(rect.left) && cell.c < Math.ceil(rect.left + rect.w) && cell.r >= Math.floor(rect.top) && cell.r < Math.ceil(rect.top + rect.h)
  }) ?? null
}

function componentsShareDesignerLayer(a: HLGPartDefinition, b: HLGPartDefinition): boolean {
  return designerLayerForPart(a) === designerLayerForPart(b)
}

function isPalettePartDrag(event: ReactDragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer.types).some(type => type === 'application/x-battleship-part' || type === 'text/plain')
}

function nextRotation(rotation: HLGRotation): HLGRotation {
  return rotation === 0 ? 90 : rotation === 90 ? 180 : rotation === 180 ? 270 : 0
}


function shortPartName(part: HLGPartDefinition): string {
  if (part.category === 'bridge') return '艦橋'
  if (part.category === 'funnel') return '煙'
  if (part.category === 'boiler') return '缶'
  if (part.category === 'turbine') return '機'
  if (part.category === 'aux') return '補'
  if (part.category === 'armor') return '装'
  if (part.type === 'gun') return '砲'
  if (part.type === 'torpedo') return '雷'
  if (part.type === 'aa') return '対'
  if (part.type === 'missile') return '誘'
  return '兵'
}

function shortSlotPartName(part: HLGPartDefinition): string {
  return part.name
    .replace('連装砲', '連砲')
    .replace('重砲', '重')
    .replace('速射副砲', '速副')
    .replace('対空砲', '対空')
    .replace('ミサイル', 'MSL')
    .split(/[ (（]/)[0]!
}

function preferredCellForGroupedPart(
  hull: ReturnType<typeof getHullsByClass>[number],
  part: HLGPartDefinition,
  previous?: HLGComponentInstance,
): HLGCell {
  const spec = hlgGridSpec(hull)
  if (previous) {
    const footprint = rotateFootprint(part.footprint, previous.rotation)
    return { c: previous.cell.c, r: previous.cell.r + Math.ceil(footprint.h) + 2 }
  }
  const r =
    part.type === 'torpedo' ? spec.topR + Math.round(spec.lengthCells * 0.55)
        : part.type === 'missile' || part.type === 'aa' ? spec.topR + Math.round(spec.lengthCells * 0.62)
          : spec.topR + Math.round(spec.lengthCells * 0.25)
  const c = part.type === 'torpedo' ? spec.centerC + Math.max(2, Math.round(spec.beamCells * 0.26)) : spec.centerC
  return { c, r }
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
