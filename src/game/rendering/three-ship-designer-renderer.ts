import { batchRigidMeshes, disposeInstances } from './mount-parts'
import { buildRefitModel } from './refit-model'
import { HAYATE_ID } from '../data/hayate'
import { PROTOTYPE_HULLS } from '../data/default-armament'
import { TEST_SHIP_ID } from '../data/debug-batteries'
import { buildHayate } from './hayate-model'
import { coastalVessel } from './coastal-vessels'
import { hasAircraftStations, signalRigging } from './yamato-deck'
import { yamatoStern } from './yamato-stern'
import * as THREE from 'three'
import { Water } from 'three/examples/jsm/objects/Water.js'
import { seaNormals } from './naval-finish'
import { addDeckFittings } from './deck-fittings'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildYukimuraSnowman } from './yukimura-snowman'
import { addHistoricalSuperstructure } from './historical-superstructure'
import { addDesignedStructures } from './designed-structures'
import type { DesignedStructure, DesignedWeapon } from '../data/ship-design-layout'
import type { HullCatalogEntry } from '../data/hull-catalog'
import { addWeapon, shipFrame, MATERIALS, MOUNT_LENGTH_SCALE, MOUNT_BEAM_SCALE } from './weapon-model'
import { spinDrill } from './drill-rotation'
import { enemyDeckLayout, finishedHull, flightDeckHeight, hasFlightDeck, supportsDeckFittings } from './national-fittings'

export interface ShipDesignerPreviewConfig {
  hull: HullCatalogEntry
  refits?: readonly string[]
  weapons: DesignedWeapon[]
  towerMount: { x: number; y: number }
  armorBonus: number
  structures?: DesignedStructure[]
}

const sunlight = new THREE.Vector3(11, 10, 4)

export class ThreeShipDesignerRenderer {
  private readonly container: HTMLDivElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private rotor?: THREE.Object3D
  private readonly shipRoot = new THREE.Group()
  private readonly sun = new THREE.DirectionalLight(0xffecd0, 3.4)
  private readonly started = performance.now()
  private readonly ocean = new Water(new THREE.PlaneGeometry(1200, 1200), {
    waterNormals: seaNormals(), waterColor: 0x164854, sunColor: 0xa2b5c0,
    sunDirection: sunlight.clone().normalize(), distortionScale: .7, fog: true,
  })
  private readonly waterUniforms = this.ocean.material.uniforms as {
    time: THREE.IUniform<number>
    size: THREE.IUniform<number>
    normalSampler: THREE.IUniform<THREE.Texture>
    mirrorSampler: THREE.IUniform<THREE.Texture>
  }
  private readonly resetView = () => {
    // Flush inertia before restoring the saved framing.
    this.controls.enableDamping = false
    this.controls.update()
    this.controls.reset()
    this.controls.enableDamping = true
  }
  private viewport?: DOMRect
  private currentKey = ''
  private framedHull = ''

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
    document.body.appendChild(this.container)

    this.scene.background = this.scene.environment = this.createSkyTexture()
    this.scene.environmentIntensity = .55
    this.scene.fog = new THREE.Fog(0x9ab2be, 24, 152)

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1000)
    this.camera.position.set(12, 7, 12)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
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
  }

  setViewportFromElement(element: HTMLElement): void {
    const rect = element.getBoundingClientRect()
    const previous = this.viewport
    this.viewport = rect
    const style = this.container.style
    if (rect.left !== previous?.left) style.left = `${rect.left}px`
    if (rect.top !== previous?.top) style.top = `${rect.top}px`
    if (rect.width === previous?.width && rect.height === previous.height) return
    const width = Math.max(1, rect.width), height = Math.max(1, rect.height)
    style.width = `${width}px`
    style.height = `${height}px`
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
  }

  show(config: ShipDesignerPreviewConfig): void {
    const key = previewKey(config)
    if (key !== this.currentKey) {
      this.currentKey = key
      this.rebuildShip(config)
    }
  }

  update(): void {
    const elapsed = (performance.now() - this.started) / 1000
    this.waterUniforms.time.value = elapsed * .36
    spinDrill(this.rotor, elapsed)
    this.shipRoot.rotation.y = Math.sin(elapsed * 0.18) * 0.05
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.clearShip()
    this.renderer.domElement.removeEventListener('dblclick', this.resetView)
    this.controls.dispose()
    this.ocean.geometry.dispose()
    this.waterUniforms.normalSampler.value.dispose()
    this.waterUniforms.mirrorSampler.value.renderTarget?.dispose()
    this.sun.shadow.dispose()
    this.ocean.material.dispose()
    if (this.scene.background instanceof THREE.Texture) this.scene.background.dispose()
    this.renderer.dispose()
    this.container.remove()
  }

  private setupLighting(): void {
    this.scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x617e83, 1.15))

    const { sun } = this
    sun.position.copy(sunlight)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -.00006
    this.scene.add(sun)

    const rim = new THREE.DirectionalLight(0xc4e2ff, 1.55)
    rim.position.set(-8, 5, -10)
    this.scene.add(rim)
  }

  private setupOcean(): void {
    const ocean = this.ocean
    this.waterUniforms.size.value = 38
    ocean.rotation.x = -Math.PI / 2
    ocean.position.y = -.009
    ocean.receiveShadow = true
    this.scene.add(ocean)
  }

  private clearShip(): void {
    disposeInstances(this.shipRoot)
    this.shipRoot.clear()
    this.rotor = undefined
  }

  private rebuildShip(config: ShipDesignerPreviewConfig): void {
    this.clearShip()
    const ship = buildShip(config)
    this.rotor = ship.getObjectByName('drill-rotor')
    if (this.framedHull !== config.hull.templateId) {
      this.framedHull = config.hull.templateId
      const bounds = new THREE.Box3().setFromObject(ship)
      const size = bounds.getSize(new THREE.Vector3())
      // Give even a small destroyer the full shadow map. The depth bias must
      // stay below the height of the deck fittings to avoid detached shadows.
      const shadow = this.sun.shadow
      const extent = Math.max(size.x * .58, size.y * 1.1, size.z * .6)
      Object.assign(shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent,
        near: Math.max(.1, sunlight.length() - extent), far: sunlight.length() + extent })
      shadow.camera.updateProjectionMatrix()
      shadow.normalBias = extent * .00075
      const distance = designerCameraDistance(size.x, this.camera.aspect, size.y)
      const centerX = this.rotor ? (bounds.min.x + bounds.max.x) / 2 : 0
      this.controls.target.set(centerX + size.x * .09, size.y * .34, 0)
      // In the shallow pane above the plan, a lower broadside view keeps
      // both masthead and waterline in frame while bringing the ship closer.
      const wide = THREE.MathUtils.smoothstep(this.camera.aspect, 2, 4.6)
      const eye = new THREE.Vector3(.52 - wide * .33, .38 - wide * .24, 1.12)
      this.camera.position.copy(this.controls.target).add(eye.setLength(distance))
      this.controls.minDistance = size.x * .18
      this.controls.maxDistance = size.x * 2.8
      this.controls.cursor.set(0, this.controls.target.y, 0)
      this.controls.maxTargetRadius = size.x * .5
      this.controls.update()
      this.controls.saveState()
    }
    batchRigidMeshes(ship)
    this.shipRoot.add(ship)
  }

  private createSkyTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 256
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Cannot create sky texture')
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height)
    gradient.addColorStop(0, '#376489')
    gradient.addColorStop(.4, '#779eb7')
    gradient.addColorStop(.485, '#cbd5d4')
    gradient.addColorStop(.5, '#9ab2be')
    gradient.addColorStop(.53, '#9ab2be')
    gradient.addColorStop(.62, '#416477')
    gradient.addColorStop(1, '#193344')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const texture = new THREE.CanvasTexture(canvas)
    texture.mapping = THREE.EquirectangularReflectionMapping
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }
}

/** Hero framing for the designer; geometry and gameplay dimensions stay intact. */
export function designerCameraDistance(shipLength: number, aspect = 2, shipHeight = 0): number {
  return Math.max(shipLength * .37, shipLength * (1.80 / aspect), shipHeight * 1.62)
}

export function buildShip(config: ShipDesignerPreviewConfig): THREE.Group {
  if (config.hull.templateId === HAYATE_ID) return buildHayate()
  const vessel = coastalVessel(config)
  if (vessel) return vessel
  const frame = shipFrame(config.hull, config.armorBonus)
  const layout = enemyDeckLayout(config.hull)
  const { shape, profile, l, w, h } = frame
  // Direct starts have no component list. Keep fixed enemy and test loadouts intact.
  const id = config.hull.templateId
  const historicalGallery = id === PROTOTYPE_HULLS.battleship || id === TEST_SHIP_ID ||
    (shape === 'battleship' && id.startsWith('hull.enemy.'))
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
    if (config.structures.some(s => s.category === 'bridge' && !s.internal)) {
      ship.add(signalRigging(frame, config.structures))
    }
  } else if (layout !== 'carrier' && layout !== 'submarine') addHistoricalSuperstructure(ship, profile, l, w, h * 0.44, config.towerMount, MATERIALS,
    config.weapons.map(weapon => ({
      x: -weapon.mount.y * l * MOUNT_LENGTH_SCALE,
      z: weapon.mount.x * w * MOUNT_BEAM_SCALE,
      radius: weapon.type === 'gun' ? profile.gunScale * 0.43 : 0.13,
    })), layout === 'hybrid' ? 'bridgeOnly' : historicalGallery ? 'yamato' : 'standard')

  if (!hasFlightDeck(config.hull) && hasAircraftStations(frame, config.weapons, config.structures ?? [])) {
    ship.add(yamatoStern(l))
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

  if (config.structures && shape !== 'yukimura' && !layout && supportsDeckFittings(config.hull)) addDeckFittings(ship, frame)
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
