import { fractureAt, ShipBreakup, breakupSamples } from './ship-breakup'
import { FunnelSmokeRenderer } from './funnel-smoke'
import { ChaseAircraft } from './chase-aircraft'
import { FleetTraces } from './fleet-traces'
import { DistantFleet } from './distant-fleet'
import { ShellBatch } from './shell-batch'
import { BattleParticles } from './battle-particles'
import { ImpactSparks } from './impact-sparks'
import { BillowBatch } from './billow-batch'
import { buildingFires } from './building-fires'
import { deckFires } from './ship-fires'
import { HullDamageLog, HullScars, scarSample } from './hull-damage'
import { batchMovingGuns, disposeInstances } from './mount-parts'
import { createSearchlights } from './searchlights'
import { isSubmarine } from '../simulation/anti-submarine'
import { batchWeaponMount } from './gun-pitch'
import { ShipWakeRenderer, buildWakeAtlas } from './wake-renderer'
import { FoamBatch } from './foam-batch'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { battleOceanMaterial, surfaceUniforms } from './battle-ocean'
import { beamPower, type WaveRay } from './wave-cannon-art'
import * as THREE from 'three'
import { projectBow } from './bow-profile'
import { projectShipWaterline, shipWaterlinePosition } from './ship-waterline'
import type { AircraftEntity, BuildingEntity, CombatEvent, CombatState, ProjectileEntity, ShipEntity } from '../simulation/types'
import { WORLD_SIZE } from '../data/sea-scale'
import { hudLayout } from './battle-viewport'
import { ChaseStage, setMoonlight } from './chase-stage'
import type { ChaseCamera } from './chase-camera'
import { createShipVisual, rescaleShipVisual, shipDetail, shipDesignKey, type ShipVisual } from './combat-ship-visual'
import { chaseHullScale, setShipScreenPose, setShipWorldPose, sinkShipPose, type WorldToScreen } from './ship-projection'
import { spinDrill } from './drill-rotation'
import { updateWeaponTraverse } from './ship-turret-traverse'
import { shipContactDimensions } from '../simulation/ship-contact'
import { FLAGSHIP_ID } from '../simulation/mission'
import { bossFlash, isBossHull } from './boss-sinking'
import { sinkingTicks } from './sinking'

interface ProjectionContext {
  scale: number
  tiltFactor: number
}

const seaCoordinates: WorldToScreen = (x, y) => [x, y]

export class ThreeBattlefieldRenderer {
  private readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly tactical = new THREE.Group()
  private readonly daylight = new THREE.Group()
  private readonly moon = new THREE.DirectionalLight()
  private readonly nightSky = new THREE.HemisphereLight(0xaccfff, 0x52707f)
  private chaseStage?: ChaseStage
  private chase?: ChaseCamera
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000)
  private readonly oceanMaterial: THREE.ShaderMaterial
  private readonly surface = surfaceUniforms()
  private readonly ocean: THREE.Mesh
  private readonly shipVisuals = new Map<string, ShipVisual>()
  readonly shipWakeRenderer = new ShipWakeRenderer()
  private readonly aircraft = new ChaseAircraft()
  private readonly distantFleet = new DistantFleet()
  readonly surfaceTraces = new FleetTraces(true)
  readonly airborneTraces = new FleetTraces(false)
  readonly shells = new ShellBatch()
  readonly impactSparks = new ImpactSparks()
  readonly funnels = new FunnelSmokeRenderer()
  private readonly particles = new BattleParticles()
  readonly volumetric = this.particles.volumetric
  private readonly billows = new BillowBatch()
  private readonly warmed = new Set<string>()
  private readonly wrecks = new WeakMap<ShipVisual, ShipBreakup>()
  private readonly marked = new WeakMap<ShipVisual, HullScars>()
  readonly detailedSites = new Set<string>()
  readonly detailedFires = new Set<string>()
  private readonly foam = new FoamBatch(buildWakeAtlas())
  private foamState?: CombatState
  private width = 1
  private height = 1

  constructor(overlayCanvas: HTMLCanvasElement, private readonly damage = new HullDamageLog()) {
    this.canvas = document.createElement('canvas')
    this.canvas.id = 'three-battlefield-canvas'
    this.canvas.setAttribute('aria-hidden', 'true')
    overlayCanvas.parentElement?.insertBefore(this.canvas, overlayCanvas)

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.9

    const directionalLight = new THREE.DirectionalLight(0xfff0d2, 1.35)
    directionalLight.position.set(200, 300, 400)
    const rimLight = new THREE.DirectionalLight(0x6db7ff, 0.55)
    rimLight.position.set(-260, 90, -220)

    this.oceanMaterial = battleOceanMaterial(this.surface)
    this.ocean = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1), this.oceanMaterial)
    this.ocean.position.z = -40
    this.daylight.add(
      new THREE.AmbientLight(0xb8d7f5, 0.30), directionalLight,
      new THREE.HemisphereLight(0xa7cff0, 0x102032, 0.52), rimLight,
    )
    this.tactical.add(this.daylight, this.moon, this.nightSky, this.ocean)
    this.scene.add(this.surfaceTraces.mesh, this.airborneTraces.mesh, this.aircraft, this.distantFleet, this.tactical, this.foam.mesh, this.billows.mesh, this.particles.spray.mesh, this.shells.mesh, this.impactSparks.mesh)
  }

  get impactBackground() {
    return this.canvas
  }

  resetSortie() {
    this.chaseStage?.clearTerrain()
    this.foamState = undefined
  }

  private resize(width: number, height: number, debugMap: boolean): void {
    const ratio = Math.min(window.devicePixelRatio || 1, debugMap ? 1 : 2)
    if (width === this.width && height === this.height && ratio === this.renderer.getPixelRatio()) return
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(this.width, this.height, false)
    this.surface.uTorpedoes.value?.dispose()
    this.surface.uTorpedoes.value = null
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

  private updateTorpedoes(canvas?: HTMLCanvasElement) {
    const { uTorpedoes, uSurfacePixel } = this.surface
    if (!canvas) {
      uSurfacePixel.value.set(0, 0)
      return
    }
    if (!uTorpedoes.value) {
      const texture = new THREE.CanvasTexture(canvas)
      texture.generateMipmaps = false
      texture.minFilter = THREE.LinearFilter
      texture.premultiplyAlpha = true
      uTorpedoes.value = texture
    }
    uTorpedoes.value.needsUpdate = true
    const size = this.renderer.getDrawingBufferSize(uSurfacePixel.value)
    size.set(1 / size.x, 1 / size.y)
  }

  render(
    state: CombatState,
    ships: readonly ShipEntity[],
    roughSea: boolean,
    iso: ProjectionContext,
    w2s: WorldToScreen,
    s2w: (x: number, y: number) => [number, number],
    sinking: ReadonlyMap<ShipEntity, number>,
    chase?: ChaseCamera,
    buildings: readonly BuildingEntity[] = [],
    reducedMotion = false,
    effects: readonly CombatEvent[] = [],
    torpedoCanvas?: HTMLCanvasElement,
    beam?: WaveRay,
    projectiles: readonly ProjectileEntity[] = [],
    aircraft: readonly AircraftEntity[] = [],
  ): void {
    this.resize(this.canvas.clientWidth || window.innerWidth, this.canvas.clientHeight || window.innerHeight, state.stage >= 90)
    this.updateTorpedoes(torpedoCanvas)
    if (this.chase !== chase) {
      this.chase = chase
      this.foamState = undefined
      this.tactical.visible = !chase
      this.renderer.shadowMap.enabled = !!chase
      if (chase) {
        this.chaseStage ??= new ChaseStage(this.surface)
        this.scene.add(this.chaseStage)
        this.scene.environment = this.chaseStage.environment
        this.scene.environmentRotation.x = Math.PI / 2
        this.scene.fog = this.chaseStage.fog
        this.foam.mesh.position.set(WORLD_SIZE / 2, -WORLD_SIZE / 2, .65)
      } else {
        // Keep one coastal model for this sortie. Detach it so the tactical
        // pass skips its matrices, lights and shadows as well as its draws.
        this.chaseStage?.removeFromParent()
        this.scene.environment = null
        this.scene.fog = null
        this.foam.mesh.position.set(0, 0, -39)
      }
    }
    const { uWreck, uBlast, uWaveTime, uBeam, uBeamPower } = this.surface
    // One reflected beam keeps shader cost fixed in large exercises.
    uBeamPower.value = beam ? beamPower(beam.age) * (reducedMotion ? .24 : 1) : 0
    if (beam) uBeam.value.set(beam.start.x, beam.start.y, beam.end.x, beam.end.y)
    uWreck.value.set(0, 0, 0, 0)
    uBlast.value = 0
    let storm = roughSea ? 1 : 0
    for (const [ship, progress] of sinking) {
      if (!isBossHull(ship)) continue
      uWreck.value.set(ship.pos.x, ship.pos.y, shipContactDimensions(ship).length, progress)
      uBlast.value = bossFlash(progress * sinkingTicks) * (reducedMotion ? .18 : 1)
      if (!roughSea) storm = 1 - progress * progress * (3 - 2 * progress)
      break
    }
    // Keep the wave phase continuous while the boss storm clears.
    uWaveTime.value = state.tick / TICKS_PER_SECOND * (roughSea || state.entities.has(FLAGSHIP_ID) ? 1.48 : 1)
    if (chase) this.chaseStage!.update(chase.camera, state, storm, buildings, effects, reducedMotion, beam)
    const night = state.weather === 'night'
    this.scene.environmentIntensity = night ? .065 : .63 - .42 * storm
    this.daylight.visible = !night
    this.moon.visible = this.nightSky.visible = night
    if (night && !chase) setMoonlight(this.moon, this.nightSky, storm)
    this.oceanMaterial.uniforms.uNight!.value = night
    if (night) this.foam.tint.setRGB(.47, .64, .82)
    else this.foam.tint.setRGB(1, 1, 1)
    this.oceanMaterial.uniforms.uDebugMap!.value = state.stage >= 90
    this.oceanMaterial.uniforms.uWeather!.value = storm
    
    const { uOrigin, uScale } = this.oceanMaterial.uniforms
    const [ox, oy] = chase ? [0, 0] : w2s(0, 0)
    // The same simulation snapshot may be presented several times at 120 Hz.
    const refreshFoam = state !== this.foamState || (!chase && (this.foam.width !== this.width || this.foam.height !== this.height ||
      uOrigin!.value.x !== ox || uOrigin!.value.y !== oy ||
      uScale!.value.x !== iso.scale || uScale!.value.y !== iso.scale * iso.tiltFactor))
    uOrigin!.value.set(ox, oy)
    uScale!.value.set(iso.scale, iso.scale * iso.tiltFactor)

    const visibleIds = new Set<string>()
    const seconds = reducedMotion ? 0 : state.tick / TICKS_PER_SECOND
    this.billows.begin(seconds, night)
    this.detailedFires.clear()
    this.distantFleet.begin()
    const scale = chase ? 1 : iso.scale
    // Judge detail in logical pixels at high resolutions. Keep native
    // projection and full detail for the flagship and nearby contacts.
    const density = Math.min(2, hudLayout({ width: this.width, height: this.height }).scale)
    const fleetBattle = state.stage >= 40 && state.stage <= 60
    // The sea depth hides submerged geometry. Only live ships generate wakes.
    this.oceanMaterial.depthWrite = sinking.size > 0
    for (const ship of sinking.size ? [...ships, ...sinking.keys()] : ships) {
      visibleIds.add(ship.id)
      let visual = this.shipVisuals.get(ship.id)
      const key = shipDesignKey(ship, visual)
      const apparentScale = chase?.scaleAt(ship.pos.x, ship.pos.y) ?? scale
      const isPlayer = ship.id === 'ship.player'
      const allowCompact = chase ? !isPlayer : state.stage >= 90 || (fleetBattle && !isPlayer)
      const detailScale = chase && ship.team === 'enemy' && !ship.superweapon && (fleetBattle || state.stage >= 90)
        ? chaseHullScale(chase, ship, apparentScale) : apparentScale
      const detail = shipDetail(ship, detailScale / density, allowCompact, visual?.distant)
      const compact = detail !== 'full'
      const distant = detail === 'distant'
      const batched = compact && ship.team === 'enemy' && !ship.superweapon
      if (!visual || visual.templateId !== ship.templateId || visual.compact !== compact || visual.distant !== distant ||
        visual.team !== ship.team || visual.designKey !== key) {
        if (visual) this.removeShip(visual)
        visual = createShipVisual(ship, scale, key, compact, distant)
        if (!compact) {
          visual.weaponMounts.forEach(batchWeaponMount)
          visual.syncBatteries = batchMovingGuns(visual.model, [
            ...visual.weaponMounts, ...visual.gallery.map(mount => mount.axis),
          ])
        }
        this.shipVisuals.set(ship.id, visual)
        if (!batched) this.scene.add(visual.group)
      }
      visual.simpleWake = distant || (batched && shipContactDimensions(ship).length * detailScale < 120)
      if (visual.scale !== scale) rescaleShipVisual(visual, scale)
      if (chase) setShipWorldPose(visual.group, ship)
      else setShipScreenPose(visual.group, ship, w2s, scale, this.width, this.height)
      const progress = sinking.get(ship)
      const split = this.wrecks.get(visual)
      if (split && (progress === undefined || progress < fractureAt || reducedMotion)) {
        split.dispose()
        this.wrecks.delete(visual)
      }
      if (this.marked.has(visual) && !this.damage.marks(ship)) {
        this.marked.get(visual)!.sync([])
        this.marked.delete(visual)
      }
      if (night && progress === undefined && !isSubmarine(ship)) {
        const rig = visual.searchlights ??= createSearchlights(visual, ship)
        rig.lights.visible = true
        rig.aim(scale, reducedMotion ? 0 : state.tick)
      } else if (visual.searchlights) visual.searchlights.lights.visible = false
      visual.shadow.visible = !chase && progress === undefined
      const close = !compact && (isPlayer || shipContactDimensions(ship).length * apparentScale > 100)
      if (close && progress === undefined && (ship.hp < ship.maxHp || ship.damageControl?.fire)) {
        const marks = this.damage.marks(ship)
        if (marks?.length) {
          let scars = this.marked.get(visual)
          if (!scars) this.marked.set(visual, scars = new HullScars(visual.model))
          scars.sync(marks)
        }
        if (deckFires(this.billows, visual.model, ship, marks, seconds, !!chase, shipContactDimensions(ship).length * apparentScale)) this.detailedFires.add(ship.id)
      }
      if (!distant) {
        if (!ship.destroyed) spinDrill(visual.rotor, state.tick / TICKS_PER_SECOND)
        updateWeaponTraverse(visual.weaponMounts, ship)
        for (const [index, mount] of visual.gallery.entries()) {
          const trained = ship.gallery?.[index]
          if (!trained) continue
          mount.axis.rotation.y = mount.home - trained.yaw
          mount.pitch.rotation.x = trained.pitch
        }
        if (!split) visual.syncBatteries?.()
      }
      if (progress !== undefined) {
        const length = shipContactDimensions(ship).length
        const fracture = !reducedMotion && progress >= fractureAt &&
          (split || (close && length * apparentScale > 145))
        sinkShipPose(visual.group, length * scale, chase ? 0 : this.ocean.position.z, fracture ? fractureAt : progress)
        if (fracture) {
          const wreck = split ?? new ShipBreakup(visual.model, isBossHull(ship), night)
          if (!split) this.wrecks.set(visual, wreck)
          wreck.update(progress)
        }
      }
      if (batched) this.distantFleet.addShip(visual)
    }

    this.distantFleet.commit()
    for (const [id, visual] of this.shipVisuals) {
      if (visibleIds.has(id)) continue
      this.removeShip(visual)
      this.shipVisuals.delete(id)
    }

    if (refreshFoam) {
      const waterline = (ship: ShipEntity, longitudinal: number, lateral = 0) => {
        const visual = this.shipVisuals.get(ship.id)!
        if (visual.simpleWake && !lateral) {
          const offset = longitudinal * shipContactDimensions(ship).length
          return { x: ship.pos.x + Math.cos(ship.angle) * offset, y: ship.pos.y + Math.sin(ship.angle) * offset }
        }
        if (chase) {
          const point = shipWaterlinePosition(visual.model, longitudinal, lateral)
          return { x: point.x, y: -point.y }
        }
        const point = this.shipWaterlinePoint(ship.id, longitudinal, lateral)
        if (!point) return
        const [x, y] = s2w(...point)
        return { x, y }
      }
      this.foam.width = chase ? WORLD_SIZE : this.width
      this.foam.height = chase ? WORLD_SIZE : this.height
      this.shipWakeRenderer.update(ships, state.tick, waterline, state)
      this.shipWakeRenderer.render(this.foam, (id, direction) => this.bowProfile(id, direction), chase ? seaCoordinates : w2s, ships, state.tick, waterline,
        id => !!this.shipVisuals.get(id)?.simpleWake)
      this.foamState = state
    }
    buildingFires(this.billows, buildings, seconds, chase, this.detailedSites)
    this.aircraft.update(aircraft, state, chase)
    this.shells.update(state, projectiles, chase)
    this.particles.update(this.billows, effects, state, this.width, this.height, reducedMotion ? undefined : chase, beam)
    if (chase) this.funnels.render({ chase, night, width: this.width, height: this.height, batch: this.billows },
      ships, state.tick, this, reducedMotion)
    this.billows.commit()
    this.impactSparks.commit()
    const eye = chase?.camera ?? this.camera
    const lighting = (chase ? 'chase' : 'chart') + (night ? '-night' : '-day')
    if (!this.warmed.has(lighting)) {
      this.warmed.add(lighting)
      const samples = new THREE.Group()
      samples.add(...breakupSamples(), scarSample(), this.billows.mesh.clone(), this.particles.spray.mesh.clone(), this.shells.mesh.clone())
      samples.add(this.surfaceTraces.mesh.clone(), this.airborneTraces.mesh.clone(), this.impactSparks.mesh.clone())
      this.renderer.compile(samples, eye, this.scene)
    }
    this.renderer.render(this.scene, eye)
  }

  private removeShip(visual: ShipVisual) {
    this.wrecks.get(visual)?.dispose()
    this.marked.get(visual)?.sync([])
    disposeInstances(visual.group)
    this.scene.remove(visual.group)
  }

  shipModel(id: string): THREE.Object3D | undefined {
    return this.shipVisuals.get(id)?.model
  }

  bowProfile(id: string, direction: number) {
    const visual = this.shipVisuals.get(id)
    // The tactical hull already omits subpixel fittings. Keep its stern trail
    // without sorting the full Blender bow vertices for every distant ship.
    if (!visual || visual.compact) return
    return projectBow(visual.model, direction)
  }

  shipMastY(id: string) {
    const model = this.shipVisuals.get(id)?.model
    if (!model?.userData.mastTip) return
    const peak = model.localToWorld(new THREE.Vector3().fromArray(model.userData.mastTip))
    if (!this.chase) return this.height / 2 - peak.y
    if (this.chase.forwardDistance(peak.x, -peak.y) > 0) return this.chase.project(peak.x, -peak.y, peak.z)[1]
  }

  shipWaterlinePoint(id: string, longitudinal: number, lateral = 0): [number, number] | undefined {
    const model = this.shipVisuals.get(id)?.model
    if (!model) return
    if (this.chase) {
      const p = shipWaterlinePosition(model, longitudinal, lateral)
      if (this.chase.forwardDistance(p.x, -p.y) <= 0) return
      return this.chase.project(p.x, -p.y, p.z)
    }
    return projectShipWaterline(model, this.camera, this.width, this.height, longitudinal, lateral)
  }
}
