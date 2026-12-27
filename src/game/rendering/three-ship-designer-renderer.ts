import { buildRefitModel } from './refit-model'
import { HAYATE_ID } from '../data/hayate'
import { buildHayate } from './hayate-model'
import { coastalVessel } from './coastal-vessels'
import { hasAircraftStations, signalRigging } from './yamato-deck'
import { yamatoStern } from './yamato-stern'
import * as THREE from 'three'
import { Water } from 'three/examples/jsm/objects/Water.js'
import { seaNormals } from './naval-finish'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildYukimuraSnowman } from './yukimura-snowman'
import { addHistoricalSuperstructure } from './historical-superstructure'
import { addDesignedStructures } from './designed-structures'
import type { DesignedStructure } from '../data/ship-design-layout'
import type { HullCatalogEntry } from '../data/hull-catalog'
import { addWeapon, shipFrame, MATERIALS, MOUNT_LENGTH_SCALE, MOUNT_BEAM_SCALE } from './weapon-model'
import { enemyDeckLayout, finishedHull, flightDeckHeight, hasFlightDeck } from './national-fittings'
import type { DesignedWeapon as ShipDesignerPreviewWeapon } from '../data/ship-design-layout'

export type { ShipDesignerPreviewWeapon }

export interface ShipDesignerPreviewConfig {
  hull: HullCatalogEntry
  refits?: readonly string[]
  weapons: ShipDesignerPreviewWeapon[]
  towerMount: { x: number; y: number }
  armorBonus: number
  structures?: DesignedStructure[]
}

export class ThreeShipDesignerRenderer {
  private readonly container: HTMLDivElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly shipRoot = new THREE.Group()
  private readonly clock = new THREE.Clock()
  private readonly ocean = new Water(new THREE.PlaneGeometry(220, 220), {
    waterNormals: seaNormals(), waterColor: 0x17617a, sunColor: 0x93adbc,
    sunDirection: new THREE.Vector3(9, 14, 7).normalize(), distortionScale: 1.05, fog: true,
  })
  private readonly waterUniforms = this.ocean.material.uniforms as {
    time: THREE.IUniform<number>
    size: THREE.IUniform<number>
    normalSampler: THREE.IUniform<THREE.Texture>
    mirrorSampler: THREE.IUniform<THREE.Texture>
  }
  private readonly onResizeRef = () => this.resize()
  private readonly resetView = () => {
    // Flush inertia before restoring the saved framing.
    this.controls.enableDamping = false
    this.controls.update()
    this.controls.reset()
    this.controls.enableDamping = true
  }
  private currentKey = ''
  private framedHull = ''
  private visible = false

  constructor() {
    this.container = document.createElement('div')
    this.container.id = 'ship-designer-3d'
    this.container.style.position = 'fixed'
    this.container.style.left = '0'
    this.container.style.top = '0'
    this.container.style.width = '1px'
    this.container.style.height = '1px'
    this.container.style.zIndex = '110'
    this.container.style.pointerEvents = 'auto'
    this.container.style.display = 'none'
    document.body.appendChild(this.container)

    this.scene.background = this.createSkyTexture()
    this.scene.fog = new THREE.FogExp2(0x0c1d26, 0.018)

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1000)
    this.camera.position.set(12, 7, 12)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.92
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.renderer.domElement.style.display = 'block'
    this.container.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.enableZoom = true
    this.controls.enablePan = true
    this.controls.screenSpacePanning = false
    this.renderer.domElement.addEventListener('dblclick', this.resetView)
    this.controls.enabled = true
    this.controls.target.set(0, 0.7, 0)
    this.controls.maxPolarAngle = Math.PI * 0.48

    this.setupLighting()
    this.setupOcean()
    this.scene.add(this.shipRoot)
    window.addEventListener('resize', this.onResizeRef)
  }

  setViewportFromCanvas(canvas: HTMLCanvasElement, x: number, y: number, w: number, h: number): void {
    const rect = canvas.getBoundingClientRect()
    const scaleX = rect.width / Math.max(1, canvas.width)
    const scaleY = rect.height / Math.max(1, canvas.height)
    this.container.style.left = `${rect.left + x * scaleX}px`
    this.container.style.top = `${rect.top + y * scaleY}px`
    this.container.style.width = `${Math.max(1, w * scaleX)}px`
    this.container.style.height = `${Math.max(1, h * scaleY)}px`
    this.resize()
  }

  setViewportFromElement(element: HTMLElement): void {
    const rect = element.getBoundingClientRect()
    this.container.style.left = `${rect.left}px`
    this.container.style.top = `${rect.top}px`
    this.container.style.width = `${Math.max(1, rect.width)}px`
    this.container.style.height = `${Math.max(1, rect.height)}px`
    this.resize()
  }

  show(config: ShipDesignerPreviewConfig): void {
    this.visible = true
    this.container.style.display = 'block'
    this.resize()
    const key = previewKey(config)
    if (key !== this.currentKey) {
      this.currentKey = key
      this.rebuildShip(config)
    }
  }

  hide(): void {
    this.visible = false
    this.container.style.display = 'none'
  }

  update(): void {
    if (!this.visible) return
    const elapsed = this.clock.getElapsedTime()
    this.waterUniforms.time.value = elapsed * .36
    this.shipRoot.rotation.y = Math.sin(elapsed * 0.18) * 0.05
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResizeRef)
    this.renderer.domElement.removeEventListener('dblclick', this.resetView)
    this.controls.dispose()
    this.ocean.geometry.dispose()
    this.waterUniforms.normalSampler.value.dispose()
    this.waterUniforms.mirrorSampler.value.renderTarget?.dispose()
    this.ocean.material.dispose()
    this.renderer.dispose()
    this.container.remove()
  }

  private setupLighting(): void {
    this.scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x426475, 1.45))

    const sun = new THREE.DirectionalLight(0xffefd0, 3.6)
    sun.position.set(9, 14, 7)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -18
    sun.shadow.camera.right = 18
    sun.shadow.camera.top = 18
    sun.shadow.camera.bottom = -18
    sun.shadow.normalBias = 0.025
    sun.shadow.bias = -0.0002
    this.scene.add(sun)

    const rim = new THREE.DirectionalLight(0x9dcfff, 1.65)
    rim.position.set(-8, 5, -10)
    this.scene.add(rim)
  }

  private setupOcean(): void {
    const ocean = this.ocean
    this.waterUniforms.size.value = 56
    ocean.rotation.x = -Math.PI / 2
    ocean.position.y = -.035
    ocean.receiveShadow = true
    this.scene.add(ocean)
  }

  private rebuildShip(config: ShipDesignerPreviewConfig): void {
    this.shipRoot.clear()
    const ship = buildShip(config)
    this.shipRoot.add(ship)
    if (this.framedHull !== config.hull.templateId) {
      this.framedHull = config.hull.templateId
      const bounds = new THREE.Box3().setFromObject(ship)
      const size = bounds.getSize(new THREE.Vector3())
      const distance = designerCameraDistance(size.x, this.camera.aspect)
      this.controls.target.set(size.x * .09, size.y * .34, 0)
      this.camera.position.copy(this.controls.target).add(new THREE.Vector3(.52, .38, 1.12).normalize().multiplyScalar(distance))
      this.controls.minDistance = size.x * .18
      this.controls.maxDistance = size.x * 2.8
      this.controls.cursor.set(0, this.controls.target.y, 0)
      this.controls.maxTargetRadius = size.x * .5
      this.controls.update()
      this.controls.saveState()
    }
  }

  private resize(): void {
    const rect = this.container.getBoundingClientRect()
    if (rect.width <= 1 || rect.height <= 1) return
    this.camera.aspect = rect.width / rect.height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(rect.width, rect.height, false)
  }

  private createSkyTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 512
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Cannot create sky texture')
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height)
    gradient.addColorStop(0, '#071018')
    gradient.addColorStop(0.55, '#163342')
    gradient.addColorStop(1, '#4a7c86')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }
}

/** Hero framing for the designer; geometry and gameplay dimensions stay intact. */
export function designerCameraDistance(shipLength: number, aspect = 2): number {
  return shipLength * Math.max(.66, 1.80 / aspect)
}

export function buildShip(config: ShipDesignerPreviewConfig): THREE.Group {
  if (config.hull.templateId === HAYATE_ID) return buildHayate()
  const vessel = coastalVessel(config)
  if (vessel) return vessel
  const frame = shipFrame(config.hull, config.armorBonus)
  const layout = enemyDeckLayout(config.hull)
  const { shape, profile, l, w, h } = frame
  const ship = new THREE.Group()
  ship.name = config.hull.name
  ship.userData.waterlineLength = l
  ship.userData.waterlineBeam = w

  if (shape === 'yukimura') ship.add(buildYukimuraSnowman(l))
  else {
    const hull = finishedHull(config.hull, frame)
    ship.userData.shellScale = hull.scale.toArray()
    ship.add(hull)
  }
  ship.userData.historicalClass = profile.kind
  ship.userData.designInspiration = profile.inspiration
  if (shape === 'yukimura') {
    ship.userData.designInspiration = 'Green-hat plush snowman with red-green scarf'
  }
  if (config.structures !== undefined) {
    addDesignedStructures(ship, config.structures, profile, l, w, h, MATERIALS)
  } else if (layout !== 'carrier' && layout !== 'submarine') addHistoricalSuperstructure(ship, profile, l, w, h * 0.44, config.towerMount, MATERIALS,
    config.weapons.map(weapon => ({
      x: -weapon.mount.y * l * MOUNT_LENGTH_SCALE,
      z: weapon.mount.x * w * MOUNT_BEAM_SCALE,
      radius: weapon.type === 'gun' ? profile.gunScale * 0.43 : 0.13,
    })), layout === 'hybrid' ? 'bridgeOnly' : shape === 'battleship' || shape === 'yukimura' ? 'yamato' : 'standard')

  if (shape === 'battleship') {
    if (!hasFlightDeck(config.hull) && hasAircraftStations(frame, config.weapons, config.structures ?? [])) ship.add(yamatoStern(l))
    if (config.structures) ship.add(signalRigging(frame, config.structures))
  }
  for (const weapon of config.weapons) {
    // A bow tube is internal. Keep its firing pivot in the pressure hull.
    if (layout === 'submarine' && weapon.type === 'torpedo') {
      const tube = new THREE.Group()
      tube.name = weapon.name
      tube.position.set(-weapon.mount.y * l * MOUNT_LENGTH_SCALE, 0, weapon.mount.x * w * MOUNT_BEAM_SCALE)
      tube.userData = { weaponId: weapon.id, weaponType: weapon.type, baseRotationY: 0, canTraverse: false }
      ship.add(tube)
    } else if (layout === 'carrier' || (layout === 'hybrid' && weapon.mount.y > .24)) {
      addWeapon(ship, weapon, frame, h * .44 * flightDeckHeight(layout))
    } else addWeapon(ship, weapon, frame)
  }

  if (config.refits?.length) {
    const fittings = buildRefitModel(config)
    if (fittings.children.length) ship.add(fittings)
  }
  ship.scale.setScalar(1.05)
  return ship
}

function previewKey(config: ShipDesignerPreviewConfig): string {
  return JSON.stringify({
    hull: config.hull.templateId,
    armor: config.armorBonus,
    refits: config.refits,
    tower: config.towerMount,
    weapons: config.weapons.map(w => [w.id, w.instanceId, w.type, w.mount.x, w.mount.y, w.rotation, w.mountHeight, w.gunGeometry, w.launcherScale, w.designDimensions, w.barrels, w.selected]),
    structures: config.structures,
  })
}
