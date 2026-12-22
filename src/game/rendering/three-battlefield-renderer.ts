import { TICKS_PER_SECOND } from '../simulation/ticker'
import { battleOceanMaterial } from './battle-ocean'
import * as THREE from 'three'
import { projectShipWaterline } from './ship-waterline'
import type { CombatEvent, CombatState, ShipEntity } from '../simulation/types'
import { createShipVisual, rescaleShipVisual, useTacticalModel, shipDesignKey, type ShipVisual } from './combat-ship-visual'
import { setShipScreenPose, type WorldToScreen } from './ship-projection'
import { updateWeaponTraverse } from './ship-turret-traverse'
import type { WeatherMode } from './canvas'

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
  private readonly splashParticles: THREE.Points
  private readonly splashGeometry: THREE.BufferGeometry
  private readonly splashPositions: Float32Array
  private readonly splashVelocities: Float32Array
  private readonly splashLifetimes: Float32Array
  private readonly splashMaxCount = 2000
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
    this.scene.add(this.ocean)
    
    // Initialize splash particle system
    this.splashPositions = new Float32Array(this.splashMaxCount * 3)
    this.splashVelocities = new Float32Array(this.splashMaxCount * 3)
    this.splashLifetimes = new Float32Array(this.splashMaxCount)
    this.splashGeometry = new THREE.BufferGeometry()
    this.splashGeometry.setAttribute('position', new THREE.BufferAttribute(this.splashPositions, 3))
    
    const splashMaterial = new THREE.PointsMaterial({
      color: 0xaaddff,
      size: 3,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.splashParticles = new THREE.Points(this.splashGeometry, splashMaterial)
    this.splashParticles.position.z = -30
    this.scene.add(this.splashParticles)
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
  ): void {
    this.resize(this.canvas.clientWidth || window.innerWidth, this.canvas.clientHeight || window.innerHeight, state.stage >= 90)
    this.oceanMaterial.uniforms.uDebugMap!.value = state.stage >= 90
    this.oceanMaterial.uniforms.uTime!.value = state.tick / TICKS_PER_SECOND
    this.oceanMaterial.uniforms.uWeather!.value = weather === 'storm' ? 1 : 0
    
    const { uOrigin, uScale } = this.oceanMaterial.uniforms
    uOrigin!.value.set(...w2s(0, 0))
    uScale!.value.set(iso.scale, iso.scale * iso.tiltFactor)

    const visibleIds = new Set<string>()
    for (const ship of ships) {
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
      updateWeaponTraverse(visual.weaponMounts, ship)
      for (const [index, mount] of visual.gallery.entries()) {
        const trained = ship.gallery?.[index]
        if (!trained) continue
        mount.axis.rotation.y = mount.home + trained.yaw
        mount.pitch.rotation.x = trained.pitch
      }
    }

    for (const [id, visual] of this.shipVisuals) {
      if (visibleIds.has(id)) continue
      this.scene.remove(visual.group)
      this.shipVisuals.delete(id)
    }

    // Update splash particles
    this.updateSplashParticles(state.tick, state.eventLog, iso, w2s)

    this.renderer.render(this.scene, this.camera)
  }

  shipWaterlinePoint(id: string, longitudinal: number, lateral = 0): [number, number] | undefined {
    const model = this.shipVisuals.get(id)?.model
    return model ? projectShipWaterline(model, this.camera, this.width, this.height, longitudinal, lateral) : undefined
  }

  private updateSplashParticles(tick: number, eventLog: readonly CombatEvent[], iso: ProjectionContext, w2s: WorldToScreen): void {
    const gravity = 0.15
    let activeCount = 0
    
    // Process combat events to spawn new splash particles
    for (const ev of eventLog) {
      if (ev.type !== 'weapon.missed' || !ev.position || ev.position.z > 0) continue
      
      const age = tick - ev.tick
      if (age < 0 || age > 30) continue
      
      const [sx, sy] = w2s(ev.position.x, ev.position.y)
      const splashCount = Math.floor(8 + Math.random() * 12)
      
      for (let i = 0; i < splashCount && activeCount < this.splashMaxCount; i++) {
        const idx = activeCount
        
        // Random velocity in a cone pattern
        const angle = Math.random() * Math.PI * 2
        const speed = 2 + Math.random() * 4
        const upwardBias = 1 + Math.random() * 3
        
        this.splashPositions[idx * 3] = sx
        this.splashPositions[idx * 3 + 1] = sy
        this.splashPositions[idx * 3 + 2] = 0
        
        this.splashVelocities[idx * 3] = Math.cos(angle) * speed
        this.splashVelocities[idx * 3 + 1] = Math.sin(angle) * speed + upwardBias
        this.splashVelocities[idx * 3 + 2] = 0
        
        this.splashLifetimes[idx] = age / 30 // Normalized lifetime
        
        activeCount++
      }
    }
    
    // Update existing particles
    for (let i = 0; i < activeCount; i++) {
      const lifetime = this.splashLifetimes[i]
      if (lifetime === undefined || lifetime >= 1) continue
      
      // Apply gravity
      const velIdx = i * 3 + 1
      if (this.splashVelocities[velIdx] !== undefined) {
        this.splashVelocities[velIdx] -= gravity
      }
      
      // Update position
      const posIdx = i * 3
      if (this.splashPositions[posIdx] !== undefined && this.splashVelocities[posIdx] !== undefined) {
        this.splashPositions[posIdx] += this.splashVelocities[posIdx]
      }
      if (this.splashPositions[velIdx] !== undefined && this.splashVelocities[velIdx] !== undefined) {
        this.splashPositions[velIdx] += this.splashVelocities[velIdx]
      }
      
      // Update lifetime
      this.splashLifetimes[i] = (this.splashLifetimes[i] ?? 0) + 0.033
    }
    
    // Update geometry
    if (activeCount) this.splashGeometry.getAttribute('position').needsUpdate = true
    this.splashGeometry.setDrawRange(0, activeCount)
  }

}
