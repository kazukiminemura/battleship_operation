import { type BufferGeometry, DataTexture, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NoColorSpace, RGFormat, SRGBColorSpace } from 'three'
import { expect, it } from 'vitest'
import { blenderShipPart } from '../../src/game/rendering/blender-battleship'
import { metricArmament } from '../../src/game/rendering/metric-armament'
import { bridgeShape } from '../../src/game/data/bridge-shape'
import { nationalBridge } from '../../src/game/rendering/national-bridge'
import { wartimeHousing } from '../../src/game/rendering/wartime-housing'
import { MATERIALS } from '../../src/game/rendering/weapon-model'

function hullMaterial(name: string) {
  const hull = blenderShipPart('battleship', 'hull')
  const surface = hull.getObjectByName(name)
  if (!(surface instanceof Mesh) || !(surface.material instanceof MeshStandardMaterial)) throw new Error(name)
  expect(surface.geometry.hasAttribute('uv')).toBe(true)
  return surface.material
}

it('shares the muzzle fouling profile across original and metric barrels with the muzzle at u=0', () => {
  const original = blenderShipPart('battleship', 'barrel').getObjectByName('blender-surface-barrel-paint') as Mesh<BufferGeometry, MeshStandardMaterial>
  const tube = metricArmament('weapon.gun.460mm', 3)!.model.getObjectByName('gun-barrel-1')!
  const metric = tube.children.find(o => o instanceof Mesh && o.material === original.material) as Mesh<BufferGeometry, MeshStandardMaterial>
  expect(metric).toBeDefined()
  for (const { geometry } of [original, metric]) {
    const pos = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
    let muzzle = 0, base = 0
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) < pos.getZ(muzzle)) muzzle = i
      if (pos.getZ(i) > pos.getZ(base)) base = i
    }
    expect(uv.getX(muzzle)).toBe(0)
    expect(uv.getX(base)).toBe(1)
  }
  const pigment = (original.material.map as DataTexture).image.data as Uint8Array
  const roughness = (original.material.roughnessMap as DataTexture).image.data as Uint8Array
  expect(pigment[4]).toBeLessThan(pigment[4 * 100]!)
  expect(roughness[3]).toBeGreaterThan(roughness[2 * 100 + 1]!)
})

it.each(['paint', 'timber', 'deck', 'edge'])('shares mipmapped %s finishes with separate colour and relief', name => {
  const surface = 'blender-surface-hull-' + name
  const material = hullMaterial(surface)
  expect(hullMaterial(surface)).toBe(material)
  expect(material.map?.colorSpace).toBe(SRGBColorSpace)
  expect(material.bumpMap).toBeNull()
  for (const texture of [material.normalMap, material.roughnessMap]) {
    expect(texture).toBeInstanceOf(DataTexture)
    expect(texture!.colorSpace).toBe(NoColorSpace)
    expect(texture!.repeat).toEqual(material.map!.repeat)
    expect(texture!.offset).toEqual(material.map!.offset)
    expect(texture!.generateMipmaps).toBe(true)
    expect(texture!.minFilter).toBe(LinearMipmapLinearFilter)
  }
})

it('keeps the waterline smoother than dry paint across the raised armour', () => {
  const hull = hullMaterial('blender-surface-hull-paint')
  const belt = hullMaterial('waterline-armour')
  expect(belt.normalMap).toBe(hull.normalMap)
  expect(belt.roughnessMap).toBe(hull.roughnessMap)
  const roughness = hull.roughnessMap as DataTexture
  expect(roughness.format).toBe(RGFormat)
  const { data, width } = roughness.image
  const samples = data as Uint8Array
  const average = (y: number) => {
    let sum = 0
    for (let x = 0; x < width; x++) sum += samples[(y * width + x) * 2 + 1]!
    return sum / width
  }
  expect(average(1)).toBeLessThan(average(24))
})

it('keeps fittings independent of missing UVs and gives exposed steel a stronger reflection than paint', () => {
  expect(MATERIALS.hull.map).toBeNull()
  expect(MATERIALS.hull.normalMap).toBeNull()
  expect(MATERIALS.metal.metalness).toBeGreaterThan(MATERIALS.hull.metalness)
  expect(MATERIALS.metal.roughness).toBeLessThan(MATERIALS.hull.roughness)
})

it('projects the same coating onto bridge walls and gun plates with their own local coordinates', () => {
  const bridge = nationalBridge('part.bridge.bb', bridgeShape('part.bridge.bb')!, MATERIALS, 1, 1)
  const wall = bridge.children.find(node => node instanceof Mesh && node.material.normalMap) as Mesh<BufferGeometry, MeshStandardMaterial>
  const gun = wartimeHousing(460, 15, 5.85, 15.1, [-3.5, 0, 3.5])
  const shell = gun.getObjectByName('superheavy-armor') as Mesh<BufferGeometry, MeshStandardMaterial>
  expect(shell.material.normalMap).toBe(wall.material.normalMap)
  for (const { geometry } of [wall, shell]) {
    const uv = geometry.getAttribute('uv')
    expect(uv.count).toEqual(geometry.getAttribute('position').count)
    expect(new Set(uv.array).size).toBeGreaterThan(10)
  }
})
