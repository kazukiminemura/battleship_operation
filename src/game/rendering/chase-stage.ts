import { Color, DirectionalLight, Fog, Group, HemisphereLight, PointLight, Vector3, type PerspectiveCamera } from 'three'
import { shipContactDimensions } from '../simulation/ship-contact'
import { waveChargeMuzzles } from '../simulation/weapons'
import { specialVisual } from './special-visuals'
import { marineEnvironment } from './naval-lighting'
import type { BuildingEntity, CombatEvent, CombatState, ShipEntity } from '../simulation/types'
import { ballisticProfile } from '../simulation/gun-profiles'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { ChaseOcean } from './chase-ocean'
import type { SurfaceUniforms } from './battle-ocean'
import { ChaseTerrain } from './chase-terrain'
import { impactFamily, specialShot, visualTrace } from './attack-style'
import { beamPower, type WaveRay } from './wave-cannon-art'

const stormSun = new Color(0xd5e2ec)
const stormFog = new Color(0x899da7)
const daylight = new Vector3(.45, .76, .47).normalize()

export function setMoonlight(moon: DirectionalLight, sky: HemisphereLight, storm: number) {
  moon.position.set(.45, .76, .115).normalize()
  moon.color.setHex(0xabcfff)
  moon.intensity = 1.4 - .84 * storm
  sky.position.set(0, 0, 1)
  sky.color.setHex(0xaccfff)
  sky.intensity = 1.38
}

/** World-space scenery only. The two cameras share all moving ship models. */
export class ChaseStage extends Group {
  readonly fog = new Fog(0xb6cbd4, 3000, 30000)
  private readonly terrain = new ChaseTerrain()
  private readonly sun = new DirectionalLight(0xffeed4, 3.15)
  private readonly direction = daylight.clone()
  readonly environment = marineEnvironment(new Vector3(daylight.x, daylight.z, -daylight.y))
  private readonly sky = new HemisphereLight(0xc9e0f4, 0x52707f, 1.65)
  private readonly sea: ChaseOcean
  private readonly flash = new PointLight(0xff9a42, 0, 230)

  constructor(private readonly surface: SurfaceUniforms) {
    super()
    this.sea = new ChaseOcean(this.direction, surface)
    this.sky.position.set(0, 0, 1)
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.bias = -.00015
    this.add(this.sea.group, this.terrain.group, this.sun, this.sun.target, this.sky, this.flash)
  }

  update(camera: PerspectiveCamera, state: CombatState, storm: number, buildings: readonly BuildingEntity[],
    effects: readonly CombatEvent[], reducedMotion: boolean, beam?: WaveRay) {
    this.visible = true
    const night = state.weather === 'night'
    const rain = state.weather === 'rain'
    if (night) setMoonlight(this.sun, this.sky, storm)
    else {
      this.sun.position.copy(daylight)
      this.sun.color.setHex(0xffeed4).lerp(stormSun, storm)
      this.sun.intensity = 3.15 * (1 - .6 * storm)
      this.sky.color.setHex(0xc9e0f4)
      this.sky.intensity = 1.65
    }
    this.fog.color.setHex(night ? 0x334965 : 0xb6cbd4).lerp(stormFog, night ? 0 : storm)
    this.fog.near = rain ? 800 : night ? 1700 : 3000 - 1300 * storm
    this.fog.far = rain ? 8500 : night ? 11000 : 30000 - 15500 * storm
    const player = state.entities.get('ship.player')
    this.direction.copy(this.sun.position)
    this.terrain.update(state.mapObstacles, buildings, state.tick, camera)
    // Keep deck resolution in open water. Reuse the same shadow map for the
    // shore when closing on land, including the approaches to a port.
    this.sun.castShadow = player?.kind === 'ship' && !player.destroyed
    if (player?.kind === 'ship' && !player.destroyed) {
      const { length } = shipContactDimensions(player)
      const coast = this.terrain.nearShore(camera.position)
      const half = Math.max(length * .56, coast ? 2600 : 0)
      const distance = half * 2
      const shadow = this.sun.shadow
      if (shadow.camera.right !== half) {
        Object.assign(shadow.camera, { left: -half, right: half, top: half, bottom: -half,
          near: distance * .1, far: distance * 1.95 })
        shadow.camera.updateProjectionMatrix()
        shadow.normalBias = half * .0013
      }
      const lead = coast ? 1300 : 0
      this.sun.target.position.set(player.pos.x + lead * Math.cos(player.angle), -player.pos.y - lead * Math.sin(player.angle), 0)
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction, distance)
    }
    this.lightSalvo(effects, state.tick, reducedMotion, player?.kind === 'ship' ? player : undefined, beam)
    this.sea.setAtmosphere(this.fog, storm, night)
    this.sea.update(camera, state.tick / TICKS_PER_SECOND, player?.kind === 'ship' ? player : undefined)
  }

  // One light for the strongest recent discharge keeps the shader and
  // lighting cost constant even when every turret fires on the same tick.
  private lightSalvo(effects: readonly CombatEvent[], tick: number, reducedMotion: boolean, player?: ShipEntity, beam?: WaveRay) {
    let power = 0
    if (player && !player.destroyed) {
      const slot = player.weapons.findIndex(w => w.waveCharge)
      const charge = player.weapons[slot]?.waveCharge
      const muzzle = charge && waveChargeMuzzles(player, slot, true)[0]
      if (charge && muzzle) {
        power = .48 * ((tick - charge.startedAt) / (charge.fireAt - charge.startedAt)) ** 2
        this.flash.position.set(muzzle.x, -muzzle.y, muzzle.z + 5)
        this.flash.color.setHex(0xf08aff)
        this.sea.flashTint.copyLinearToSRGB(this.flash.color)
      }
      if (beam?.weapon && player.weapons.includes(beam.weapon)) {
        const { x, y, z } = beam.start
        power = .66 * beamPower(beam.age)
        this.flash.position.set(x, -y, z + 5)
        this.flash.color.setHex(0xf08aff)
        this.sea.flashTint.copyLinearToSRGB(this.flash.color)
      }
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      const ev = effects[i]!
      const age = tick - ev.tick
      if (age >= 6) break
      if (age < 0 || ev.type !== 'weapon.fired' || ev.sourceId !== 'ship.player') continue
      const id = ev.weaponId
      if (!id || specialShot(id)) continue
      const trace = visualTrace(id)
      const powered = id.includes('.missile.') || id.includes('.sam.')
      const bore = ev.bores?.[0]
      const origin = bore?.visualOrigins?.[0] ?? bore?.origin ?? ev.position
      if (!origin) continue
      const intensity = trace ? .68 : powered ? .42 : bore ? (ballisticProfile(id)?.caliber ?? 0) / 460 : 0
      const strength = Math.min(1, intensity) * (1 - age / 6) ** 2
      if (strength <= power) continue
      power = strength
      const family = impactFamily(id)
      const profile = specialVisual(id)
      if (profile) this.flash.color.set(profile.color)
      else this.flash.color.setHex(family === 'laser' ? 0xffdb80 :
        family === 'rail' ? 0xd9ff42 : trace === 'beam' ? 0xff3923 : trace === 'rail' ? 0x49cbff : 0xff9a42)
      if (trace) this.sea.flashTint.copyLinearToSRGB(this.flash.color)
      else this.sea.flashTint.setRGB(1, .48, .13)
      this.flash.position.set(origin.x + 18 * (bore?.direction.x ?? 0),
        -origin.y - 18 * (bore?.direction.y ?? 0), origin.z + 12)
    }
    if (reducedMotion) power *= .2
    const blast = this.surface.uBlast.value
    if (blast > power) {
      const { x, y, z: length } = this.surface.uWreck.value
      this.flash.position.set(x, -y, length * .21)
      this.flash.color.setHex(0xff872a)
      this.flash.distance = length * .75
      this.flash.intensity = length ** 2 * blast * 1.8
      this.sea.flash.w = 0 // The ocean shader already reflects the magazine fire.
      return
    }
    this.flash.distance = 230
    this.flash.intensity = 58000 * power
    this.sea.flash.set(this.flash.position.x, this.flash.position.y, this.flash.position.z, power)
  }

  clearTerrain() {
    this.terrain.clear()
  }
}
