import { LIGHT_CRUISER_ID, PROTOTYPE_HULLS, YUKIMURA_ID } from '../game/data/default-armament'
import { gallerySection } from '../game/data/yamato-aa'
import { hasAircraftStations, signalRigging } from '../game/rendering/yamato-deck'
import { yamatoStern } from '../game/rendering/yamato-stern'
import { EdgesGeometry, Group, Mesh, Vector3, type Object3D } from 'three'
import type { HullCatalogEntry } from '../game/data/hull-catalog'
import { BLENDER_REFERENCE_LENGTH, blenderShipPart } from '../game/rendering/blender-battleship'
import { hullMetres } from '../game/data/ship-dimensions'
import { buildYukimuraSnowman } from '../game/rendering/yukimura-snowman'
import { addDesignedStructures } from '../game/rendering/designed-structures'
import { buildRefitModel } from '../game/rendering/refit-model'
import { MODEL_UNITS_PER_METRE } from '../game/rendering/metric-armament'
import { addWeapon, deckRise, MATERIALS, MOUNT_BEAM_SCALE, MOUNT_LENGTH_SCALE, shipFrame } from '../game/rendering/weapon-model'
import { bowDrill } from '../game/data/bow-drill'
import { finishedHull, hasFlightDeck } from '../game/rendering/national-fittings'
import { cellToMount, previewWeapon } from './gun-clearance'
import { structureFootprint } from './hlg-grid'
import { designLayoutFromHLG, type HLGDesign, hlgGridSpec, type HLGComponentInstance, type HLGPartDefinition, towerMountFromHLG } from './hlg-system'

// The full deck uses the legacy pitches along and across the hull to preserve saved poses.
export const DRAWING_LENGTH = 960
export const DRAWING_HEIGHT = 296
export function drawingFrame(hull: HullCatalogEntry) {
  const model = shipFrame(hull)
  const spec = hlgGridSpec(hull)
  const scale = DRAWING_LENGTH / model.l
  const metre = scale * MODEL_UNITS_PER_METRE
  const beam = model.w * scale
  const pitch = DRAWING_LENGTH * 2 * MOUNT_LENGTH_SCALE / (spec.lengthCells - 1)
  const across = beam * 2 * MOUNT_BEAM_SCALE / spec.beamCells
  const width = spec.rows * pitch
  const height = spec.cols * across
  const left = 500 + DRAWING_LENGTH * MOUNT_LENGTH_SCALE + spec.topR * pitch - width
  // Centre the standard mast-to-keel silhouette above the dimension line (y=270).
  // Keep a fixed baseline so changing equipment never moves the hull under the pointer.
  const waterline = hull.templateId === PROTOTYPE_HULLS.cruiser || hull.templateId === LIGHT_CRUISER_ID ? 215
    : hull.templateId === PROTOTYPE_HULLS.battleship ? 208
      : hull.templateId === YUKIMURA_ID ? 176 : 196
  const origin = (component: HLGComponentInstance) => {
    const mount = cellToMount(component.cell.c, component.cell.r, spec)
    return {
      x: 500 - mount.y * DRAWING_LENGTH * MOUNT_LENGTH_SCALE,
      y: mount.x * beam * MOUNT_BEAM_SCALE,
      deck: waterline - (model.h * .44 + deckRise(mount.y, model.h)) * scale,
    }
  }
  const drawingWidth = 1000 + DRAWING_LENGTH * (bowDrill(hull)?.reach ?? 0)
  const headroom = model.shape === 'yukimura' ? 215 : 0
  const sideHeight = DRAWING_HEIGHT + headroom
  const planHeight = beam + 70
  return { hull, model, spec, drawingWidth, headroom, sideHeight, planHeight, scale, metre, beam, pitch, across, width, height, left, waterline, origin }
}
type Frame = ReturnType<typeof drawingFrame>
interface Lines { plan: string; side: string; silhouette?: string; battery?: { plan: string; side: string } }
const drawings = new Map<string, Lines>()

// Orthographic feature edges from the dock geometry. Cache the two outlines per
// pose, never per cell. Pointer movement only translates the existing linework.
function outlines(key: string, scale: number, build: () => Object3D, section?: string, hull = false): Lines {
  const cached = drawings.get(key)
  if (cached) return cached
  const result = projectOutlines(build(), scale, section, hull)
  drawings.set(key, result)
  return result
}

function projectOutlines(root: Object3D, scale: number, section?: string, hull = false): Lines {
  root.updateMatrixWorld(true)
  const plan = new Set<string>(), side = new Set<string>()
  const battery = { plan: new Set<string>(), side: new Set<string>() }
  const silhouette: string[] = []
  const round = (n: number) => Math.round(n * scale * 4) / 4
  root.traverseVisible(node => {
    if (!(node instanceof Mesh)) return
    let parent = node.parent
    while (section && parent && parent.userData.batterySection !== section) parent = parent.parent
    const active = section && parent
    const project = (geometry: typeof node.geometry) => {
      const position = geometry.getAttribute('position')
      return Array.from({ length: position.count }, (_, index) => {
        const v = new Vector3().fromBufferAttribute(position, index).applyMatrix4(node.matrixWorld)
        return { x: round(v.x), plan: round(v.z), side: round(-v.y) }
      })
    }
    const edges = new EdgesGeometry(node.geometry, 40)
    const detail = project(edges)
    edges.dispose()
    const vertices = project(node.geometry)
    const index = node.geometry.getIndex()
    const at = (i: number) => vertices[index ? index.getX(i) : i]
    for (const axis of ['plan', 'side'] as const) {
      // The side shell is a single fair curve. Keep the projected rails,
      // hawseholes and deck fittings, excluding hidden shell and shaft edges.
      const hullSide = axis === 'side' && node.name.startsWith('blender-surface-hull-')
      if (hullSide && /-(red|timber|deck)$/.test(node.name)) continue
      const visible = (p: typeof vertices[number]) => !hullSide || (p.side < -3 && Math.abs(p.x) < 458)
      const output = active ? battery[axis] : axis === 'plan' ? plan : side
      const contour = new Set<string>()
      const edge = (a: typeof vertices[number], b: typeof vertices[number]) => {
        if (!visible(a) || !visible(b)) return
        const p = `${a.x} ${a[axis]}`, q = `${b.x} ${b[axis]}`
        if (!contour.delete(`M${q}L${p}`)) contour.add(`M${p}L${q}`)
      }
      // Smooth surfaces have no crease at the apparent contour. Cancel shared
      // edges of the front-facing triangles to retain their projected silhouette.
      for (let i = 0; i < (index?.count ?? vertices.length); i += 3) {
        const a = at(i), b = at(i + 1), c = at(i + 2)
        if (!a || !b || !c || (b.x - a.x) * (c[axis] - a[axis]) <= (c.x - a.x) * (b[axis] - a[axis])) continue
        // Identical winding lets an SVG pattern fill the union of projected faces.
        if (hull && axis === 'plan') silhouette.push(`M${a.x} ${a.plan}L${b.x} ${b.plan} ${c.x} ${c.plan}Z`)
        edge(a, b)
        edge(b, c)
        edge(c, a)
      }
      for (const line of contour) output.add(line)
      for (let i = 0; i < detail.length; i += 2) {
        const a = detail[i], b = detail[i + 1]
        if (a && b && visible(a) && visible(b) && Math.abs(a.x - b.x) + Math.abs(a[axis] - b[axis]) >= 1) output.add(`M${a.x} ${a[axis]}L${b.x} ${b[axis]}`)
      }
    }
  })
  const result: Lines = { plan: [...plan].join(''), side: [...side].join('') }
  if (hull) result.silhouette = silhouette.join('')
  if (battery.plan.size) result.battery = { plan: [...battery.plan].join(''), side: [...battery.side].join('') }
  return result
}

// A refit follows the current bridge and weapons, including during a drag.
// Keep only the active projection in React, never cache every visited cell.
export function refitDrawing(hull: HullCatalogEntry, design: HLGDesign, refits: readonly string[] = []): Lines {
  if (!refits.length) return { plan: '', side: '' }
  const model = buildRefitModel({
    hull, refits, ...designLayoutFromHLG(hull, design),
    towerMount: towerMountFromHLG(hull, design), armorBonus: 0,
  })
  return projectOutlines(model, drawingFrame(hull).scale)
}

// Elevation coordinates are relative to midships and the waterline. The
// weather deck follows the same smoothstep sheer as the dock's loft.
function hullElevation({ hull, model, scale, metre }: Frame) {
  const draft = hullMetres(hull.templateId, model.profile.kind).draft * metre
  const deck = -model.h * .44 * scale
  const stem = deck - model.h * .14 * scale
  const bow = model.shape === 'battleship'
    ? `C474 ${stem * .65} 463 -9 463 0
       C463 8 477 9 477 ${draft * .62}
       C477 ${draft} 452 ${draft} 420 ${draft}`
    : `C472 ${stem * .58} 462 -7 456 4
       C447 ${draft * .84} 433 ${draft} 400 ${draft}`
  // The shaft exits at the two intermediate stations of the rising keel.
  const shell = `M-480 ${deck} H96 C185.6 ${deck} 275.2 ${stem} 364.8 ${stem} H480
    ${bow} H-316
    C-337 ${draft} -350 ${draft * .87} -364 ${draft * .70}
    L-376 ${draft * .55}
    C-390 ${draft * .375} -401 ${draft * .22} -420 ${draft * .18}
    S-473 0 -480 ${deck} Z`
  const rudder = `M-453 ${draft * .04} V${draft * .28} L-459 ${draft * .82}
    Q-460 ${draft * .92} -455 ${draft * .92} H-443 V${draft * .28} H-453`
  const shaft = `M-376 ${draft * .55} L-429 ${draft * .58}
    Q-435 ${draft * .65} -429 ${draft * .72} L-364 ${draft * .7}
    M-422 ${draft * .575} C-430 ${draft * .19} -417 ${draft * .19} -419 ${draft * .575}
    M-419 ${draft * .717} C-411 ${draft * 1.07} -424 ${draft * 1.07} -422 ${draft * .717}
    M-412 ${draft * .22} L-414 ${draft * .57} L-405 ${draft * .27}`
  return { shell, fittings: rudder + shaft }
}

export function hullDrawing(frame: Frame) {
  const { model, scale } = frame
  const lines = outlines(frame.hull.templateId, scale, () => model.shape === 'yukimura' ? buildYukimuraSnowman(model.l) : finishedHull(frame.hull, model), undefined, true)
  if (model.shape === 'yukimura' || frame.hull.national?.family.startsWith('潜水')) return lines
  const { shell, fittings } = hullElevation(frame)
  return { ...lines, side: shell + fittings + lines.side }
}

export function partDrawing({ model, hull, spec, scale }: Frame, component: HLGComponentInstance, part: HLGPartDefinition) {
  const key = [hull.templateId, part.partId, component.factoryGallery, component.rotation, component.barrels ?? part.barrels, component.mountHeight ?? 0].join('/')
  return outlines(key, scale, () => {
    const group = new Group()
    const mount = { x: 0, y: 0 }
    if (part.type) {
      addWeapon(group, { ...previewWeapon(component, part, spec), mount }, model)
    } else if (component.category !== 'weapon') {
      addDesignedStructures(group, [{
        instanceId: component.instanceId, partId: part.partId, name: part.name,
        category: component.category, factoryGallery: component.factoryGallery, mount, rotation: component.rotation, internal: false,
        footprint: structureFootprint(part, component.rotation, spec),
      }], model.profile, model.l, model.w, model.h, MATERIALS)
    }
    group.position.y = -model.h * .44
    return group
  }, gallerySection(part.partId, component.factoryGallery))
}

const detailCache = new WeakMap<HLGDesign, Lines & { aviation: boolean; aerials: string }>()
export function deckDrawing(frame: Frame, design: HLGDesign) {
  const cached = detailCache.get(design)
  if (cached) return cached
  const { weapons, structures } = designLayoutFromHLG(frame.hull, design)
  const aircraft = frame.model.shape === 'battleship' && !hasFlightDeck(frame.hull) && hasAircraftStations(frame.model, weapons, structures)
    ? outlines('aviation', frame.scale, () => yamatoStern(frame.model.l))
    : { plan: '', side: '' }
  const rigging = signalRigging(frame.model, structures)
  const pos = rigging.geometry.getAttribute('position')
  let aerials = ''
  for (let i = 0; i < pos.count; i++) {
    aerials += `${i % 2 ? 'L' : 'M'}${pos.getX(i) * frame.scale} ${-pos.getY(i) * frame.scale}`
  }
  rigging.geometry.dispose()
  const result = { ...aircraft, aviation: !!aircraft.plan, aerials }
  detailCache.set(design, result)
  return result
}

// Sample the actual outermost timber vertices so planking stops inside the rail.
let planks: string | undefined
export function timberLines() {
  if (planks !== undefined) return planks
  const deck = blenderShipPart('battleship', 'hull').getObjectByName('blender-surface-hull-timber')
  if (!(deck instanceof Mesh)) return ''
  const pos = deck.geometry.getAttribute('position')
  const scale = DRAWING_LENGTH / BLENDER_REFERENCE_LENGTH
  const sections = new Map<number, number>()
  for (let i = 0; i < pos.count; i++) {
    const x = Math.round(pos.getX(i) * scale)
    sections.set(x, Math.max(sections.get(x) ?? 0, Math.abs(pos.getZ(i)) * scale))
  }
  planks = ''
  for (let row = -15; row <= 15; row++) {
    const z = row * 4
    const available = [...sections].filter(([x, w]) => x > -270 && x < 332 && w > Math.abs(z) + 5).map(([x]) => x)
    const start = Math.min(...available), end = Math.max(...available)
    if (start >= end) continue
    planks += `M${start} ${z}H${end}`
    for (let x = start + 18 + (row % 3) * 8; x < end - 5; x += 66) planks += `M${x} ${z}v4`
  }
  return planks
}
