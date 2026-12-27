import { ShipWakeRenderer, buildWakeAtlas } from './wake-renderer'
import { FoamBatch } from './foam-batch'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { battleOceanMaterial } from './battle-ocean'
import * as THREE from 'three'
import { projectBow } from './bow-profile'
import { projectShipWaterline } from './ship-waterline'
import type { CombatState, ShipEntity } from '../simulation/types'
import { createShipVisual, rescaleShipVisual, useTacticalModel, shipDesignKey, type ShipVisual } from './combat-ship-visual'
import { setShipScreenPose, sinkShipPose, type WorldToScreen } from './ship-projection'
import { updateWeaponTraverse } from './ship-turret-traverse'
import type { WeatherMode } from './visible-scene'
import { shipContactDimensions } from '../simulation/ship-contact'

interface ProjectionContext {
  scale: number
  tiltFactor: number
}

export class ThreeBattlefieldRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000)
  private readonly oceanMaterial: THREE.ShaderMaterial
  private readonly ocean: THREE.Mesh
  private readonly shipVisuals = new Map<string, ShipVisual>()
  private readonly shipWakeRenderer = new ShipWakeRenderer()
  private readonly foam = new FoamBatch(buildWakeAtlas())
  private foamState?: CombatState
  private width = 1
  private height = 1

  constructor(overlayCanvas: HTMLCanvasElement) {
    this.canvas = document.createElement('canvas')
    this.canvas.id = 'three-battlefield-canvas'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.canvas.style.position = 'fixed'
    this.canvas.style.inset = '0'
    this.canvas.style.width = '100vw'
    this.canvas.style.height = '100vh'
    this.canvas.style.pointerEvents = 'none'
    this.canvas.style.zIndex = '0'
    overlayCanvas.style.position = 'fixed'
    overlayCanvas.style.inset = '0'
    overlayCanvas.style.zIndex = '1'
    overlayCanvas.style.background = 'transparent'
    overlayCanvas.parentElement?.insertBefore(this.canvas, overlayCanvas)

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.9

    // Add lighting for 3D ship rendering
    const ambientLight = new THREE.AmbientLight(0xb8d7f5, 0.30)
    this.scene.add(ambientLight)

    const directionalLight = new THREE.DirectionalLight(0xfff0d2, 1.35)
    directionalLight.position.set(200, 300, 400)
    directionalLight.castShadow = false
    this.scene.add(directionalLight)

    const hemisphereLight = new THREE.HemisphereLight(0xa7cff0, 0x102032, 0.52)
    this.scene.add(hemisphereLight)

    const rimLight = new THREE.DirectionalLight(0x6db7ff, 0.55)
    rimLight.position.set(-260, 90, -220)
    this.scene.add(rimLight)

    this.oceanMaterial = battleOceanMaterial()
    this.ocean = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1), this.oceanMaterial)
    this.ocean.position.z = -40
    this.scene.add(this.ocean, this.foam.mesh)
  }

  resize(width: number, height: number, debugMap = false): void {
    const ratio = Math.min(window.devicePixelRatio || 1, debugMap ? 1 : 2)
    if (width === this.width && height === this.height && ratio === this.renderer.getPixelRatio()) return
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(this.width, this.height, false)
    this.camera.left = -this.width / 2
    this.camera.right = this.width / 2
    this.camera.top = this.height / 2
    this.camera.bottom = -this.height / 2
    this.camera.position.set(0, 0, 500)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateProjectionMatrix()
    this.ocean.scale.set(this.width, this.height, 1)
    ;(this.oceanMaterial.uniforms.uResolution!.value as THREE.Vector2).set(this.width, this.height)
  }

  render(
    state: CombatState,
    ships: readonly ShipEntity[],
    weather: WeatherMode,
    iso: ProjectionContext,
    w2s: WorldToScreen,
    s2w: (x: number, y: number) => [number, number],
    sinking: ReadonlyMap<ShipEntity, number>,
  ): void {
    this.resize(this.canvas.clientWidth || window.innerWidth, this.canvas.clientHeight || window.innerHeight, state.stage >= 90)
    this.oceanMaterial.uniforms.uDebugMap!.value = state.stage >= 90
    this.oceanMaterial.uniforms.uTime!.value = state.tick / TICKS_PER_SECOND
    this.oceanMaterial.uniforms.uWeather!.value = weather === 'storm' ? 1 : 0
    
    const { uOrigin, uScale } = this.oceanMaterial.uniforms
    const [ox, oy] = w2s(0, 0)
    // The same simulation snapshot may be presented several times at 120 Hz.
    const refreshFoam = state !== this.foamState || this.foam.width !== this.width || this.foam.height !== this.height ||
      uOrigin!.value.x !== ox || uOrigin!.value.y !== oy ||
      uScale!.value.x !== iso.scale || uScale!.value.y !== iso.scale * iso.tiltFactor
    uOrigin!.value.set(ox, oy)
    uScale!.value.set(iso.scale, iso.scale * iso.tiltFactor)

    const visibleIds = new Set<string>()
    // The sea depth hides submerged geometry. Only live ships generate wakes.
    this.oceanMaterial.depthWrite = sinking.size > 0
    for (const ship of sinking.size ? [...ships, ...sinking.keys()] : ships) {
      visibleIds.add(ship.id)
      let visual = this.shipVisuals.get(ship.id)
      const key = shipDesignKey(ship)
      const compact = useTacticalModel(ship, iso.scale, state.stage >= 90)
      if (!visual || visual.templateId !== ship.templateId || visual.compact !== compact || visual.team !== ship.team || visual.designKey !== key) {
        if (visual) this.scene.remove(visual.group)
        visual = createShipVisual(ship, iso.scale, key, compact)
        this.shipVisuals.set(ship.id, visual)
        this.scene.add(visual.group)
      }
      if (visual.scale !== iso.scale) rescaleShipVisual(visual, iso.scale)
      setShipScreenPose(visual.group, ship, w2s, iso.scale, this.width, this.height)
      const progress = sinking.get(ship)
      visual.shadow.visible = progress === undefined
      if (progress !== undefined) {
        sinkShipPose(visual.group, shipContactDimensions(ship).length * iso.scale, this.ocean.position.z, progress)
      }
      updateWeaponTraverse(visual.weaponMounts, ship)
      for (const [index, mount] of visual.gallery.entries()) {
        const trained = ship.gallery?.[index]
        if (!trained) continue
        mount.axis.rotation.y = mount.home - trained.yaw
        mount.pitch.rotation.x = trained.pitch
      }
    }

    for (const [id, visual] of this.shipVisuals) {
      if (visibleIds.has(id)) continue
      this.scene.remove(visual.group)
      this.shipVisuals.delete(id)
    }

    if (refreshFoam) {
      const waterline = (ship: ShipEntity, longitudinal: number, lateral = 0) => {
        const point = this.shipWaterlinePoint(ship.id, longitudinal, lateral)
        if (!point) return
        const [x, y] = s2w(...point)
        return { x, y }
      }
      this.foam.width = this.width
      this.foam.height = this.height
      this.shipWakeRenderer.update(ships, state.tick, waterline, state)
      this.shipWakeRenderer.render(this.foam, (id, direction) => this.bowProfile(id, direction), w2s, ships, state.tick, waterline)
      this.foamState = state
    }
    this.renderer.render(this.scene, this.camera)
  }

  bowProfile(id: string, direction: number) {
    const model = this.shipVisuals.get(id)?.model
    return model && projectBow(model, direction)
  }

  shipWaterlinePoint(id: string, longitudinal: number, lateral = 0): [number, number] | undefined {
    const model = this.shipVisuals.get(id)?.model
    return model ? projectShipWaterline(model, this.camera, this.width, this.height, longitudinal, lateral) : undefined
  }
}
