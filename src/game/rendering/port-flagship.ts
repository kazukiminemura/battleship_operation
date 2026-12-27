import * as THREE from 'three'
import { buildShip, type ShipDesignerPreviewConfig } from './three-ship-designer-renderer'
import { spinDrill } from './drill-rotation'
import { harborWater } from './harbor-water'

export function mountFlagship(host: HTMLElement, config: ShipDesignerPreviewConfig) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  host.appendChild(renderer.domElement)
  renderer.autoClear = false
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const ship = buildShip(config)
  const rotor = ship.getObjectByName('drill-rotor')
  const scene = new THREE.Scene()
  const rim = new THREE.DirectionalLight(0xffba70, 6)
  rim.position.set(5, 3, -6)
  const fill = new THREE.DirectionalLight(0xd6e5ff, 1.35)
  fill.position.set(6, 3, 4)
  scene.add(rim, fill, new THREE.HemisphereLight(0xdceaff, 0x647990, 1.35))

  const bounds = new THREE.Box3().setFromObject(ship)
  const length = bounds.max.x - bounds.min.x
  if (rotor) ship.position.x -= (bounds.min.x + bounds.max.x) / 2
  const camera = new THREE.PerspectiveCamera(17, 2, .1, 500)
  camera.position.set(.91, .19, 1.45).multiplyScalar(length)
  camera.lookAt(length * .055, length * .043, 0)
  const surface = new THREE.Plane(new THREE.Vector3(0, 1, 0))
  renderer.clippingPlanes = [surface]
  const mirror = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const silhouette = new THREE.MeshBasicMaterial({ depthTest: false })
  const water = harborWater(mirror.texture)
  const pivot = new THREE.Group()
  scene.add(pivot)
  pivot.add(ship)

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let request = 0
  let previous = 0
  let elapsed = 0

  function draw(time: number) {
    spinDrill(rotor, time)
    // Sample the swell at bow and stern. Pitch follows the difference in height.
    const phase = time * .78
    const bow = .0045 * Math.sin(phase - 1)
    const stern = .0045 * Math.sin(phase + 1)
    ship.position.y = length * ((bow + stern) / 2 + .0016 * Math.sin(time * 1.21))
    ship.rotation.z = bow - stern
    ship.rotation.x = .019 * Math.sin(phase + .5) + .008 * Math.sin(time * 1.21)
    water.uniforms.time.value = time
    water.uniforms.phase.value = phase

    // The reflected waterline stays fixed while the hull moves through it.
    pivot.scale.y = -1
    surface.negate()
    scene.overrideMaterial = silhouette
    renderer.setRenderTarget(mirror)
    renderer.clear()
    renderer.render(scene, camera)
    pivot.scale.y = 1
    surface.negate()
    scene.overrideMaterial = null
    renderer.setRenderTarget(null)
    renderer.clear()
    renderer.render(water.scene, camera)
    renderer.render(scene, camera)
  }

  function resize() {
    const { width, height, top } = host.getBoundingClientRect()
    if (!width || !height) return
    const port = host.parentElement!.getBoundingClientRect()
    const menu = parseFloat(getComputedStyle(host).paddingLeft) * width / Math.max(1, host.offsetWidth)
    const narrow = menu === 0
    const span = Math.min(width - menu, height * 2)
    const scale = Math.min(devicePixelRatio, 1600 / width, 2)
    renderer.setSize(Math.round(width * scale), Math.round(height * scale), false)
    mirror.setSize(Math.round(width / 2), Math.round(height / 2))
    camera.setViewOffset(span, span / 2, (span - width - menu) / 2,
      span / 4 - height * (narrow ? .53 : .58), width, height)
    // Match harbor.webp's desktop cover and the mobile top-aligned 60% crop.
    const h = narrow ? port.height * .6 : Math.max(port.height, width * 9 / 16)
    const w = h * 16 / 9
    water.uniforms.harbor.value.set(width / w, height / h, (1 - width / w) * (narrow ? .68 : .5),
      (top - port.top + (narrow ? 0 : (h - port.height) / 2)) / h)
    draw(elapsed)
  }

  function frame(now: number) {
    request = requestAnimationFrame(frame)
    if (now - previous < 1000 / 30) return
    const dt = now - previous
    previous = now
    if (host.closest('.sd-root')?.querySelector('dialog[open]')) return
    elapsed += dt / 1000
    draw(elapsed)
  }

  function resume() {
    cancelAnimationFrame(request)
    if (document.hidden) return
    if (motion.matches) elapsed = 0
    resize()
    if (!motion.matches) {
      previous = performance.now()
      request = requestAnimationFrame(frame)
    }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  motion.addEventListener('change', resume)
  document.addEventListener('visibilitychange', resume)
  resume()
  return () => {
    cancelAnimationFrame(request)
    observer.disconnect()
    motion.removeEventListener('change', resume)
    document.removeEventListener('visibilitychange', resume)
    mirror.dispose()
    silhouette.dispose()
    water.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }
}
