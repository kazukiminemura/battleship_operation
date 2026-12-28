import * as THREE from 'three'
import { spinDrill } from './drill-rotation'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export interface StudioModel {
  id: string
  kind: 'weapon' | 'equipment' | 'hull'
  build: () => THREE.Group
}

// One offscreen context per open research tree. Each card keeps just its pixels.
export class WeaponStudio {
  private renderer?: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private models = new Map<string, THREE.Group>()

  constructor() {
    const key = new THREE.DirectionalLight(0xfff2d6, 3.8)
    key.position.set(4, 7, -3)
    const rim = new THREE.DirectionalLight(0x9fdfff, 4.5)
    rim.position.set(-4, 3, 2)
    this.scene.add(key, rim, new THREE.HemisphereLight(0xe4f3ff, 0x7188a2, 2))
  }

  show({ id, kind, build }: StudioModel, canvas: HTMLCanvasElement, interactive = false) {
    const broadside = kind === 'hull'
    const renderer = this.renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true })
    let model = this.models.get(id)
    if (!model) {
      model = build()
      const bounds = new THREE.Box3().setFromObject(model, true)
      model.position.sub(bounds.getCenter(new THREE.Vector3()))
      this.models.set(id, model)
    }
    const { width, height } = canvas
    const ctx = canvas.getContext('2d')!
    const aspect = width / height
    const camera = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, .01, 100)
    if (broadside) camera.position.set(12, 9, -22)
    else camera.position.set(6, 3.4, -4)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    // Frame the projected geometry, including long barrels and angled missile tubes.
    const facing = new THREE.Group()
    facing.matrixAutoUpdate = false
    facing.matrix.copy(camera.matrixWorldInverse)
    facing.add(model)
    const bounds = new THREE.Box3().setFromObject(facing, true)
    facing.remove(model)
    const extent = Math.max(bounds.max.x / aspect, -bounds.min.x / aspect, bounds.max.y, -bounds.min.y)
    // Leave headroom on early research cards so upgrades remain visible despite auto-framing.
    const size = model.userData.researchSize
    const fill = size && !interactive ? Math.min(1, size / 1.4) : 1
    camera.zoom = .86 * fill / extent
    camera.updateProjectionMatrix()

    const draw = () => {
      if (renderer.domElement.width !== width || renderer.domElement.height !== height) {
        renderer.setSize(width, height, false)
      }
      this.scene.add(model)
      renderer.render(this.scene, camera)
      this.scene.remove(model)
      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(renderer.domElement, 0, 0)
    }
    draw()
    if (!interactive) return
    const rotor = broadside && model.getObjectByName('drill-rotor')
    let request = 0
    if (rotor) {
      let previous = 0
      const animate = (now: number) => {
        request = requestAnimationFrame(animate)
        if (now - previous < 32) return
        previous = now
        spinDrill(rotor, now / 1000)
        draw()
      }
      request = requestAnimationFrame(animate)
    }
    const controls = new OrbitControls(camera, canvas)
    controls.enablePan = false
    controls.minZoom = camera.zoom * .45
    controls.maxZoom = camera.zoom * 3
    controls.addEventListener('change', draw)
    return {
      reset: () => controls.reset(),
      rotate: (angle: number) => {
        camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle)
        controls.update()
      },
      dispose: () => {
        cancelAnimationFrame(request)
        controls.dispose()
      },
    }
  }

  dispose() {
    this.models.clear()
    this.renderer?.dispose()
    this.renderer?.forceContextLoss()
    this.renderer = undefined
  }
}
