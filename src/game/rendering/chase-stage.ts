import { DirectionalLight, Fog, Group, HemisphereLight, type PerspectiveCamera } from 'three'
import type { BuildingEntity, CombatState } from '../simulation/types'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { ChaseOcean } from './chase-ocean'
import { ChaseTerrain } from './chase-terrain'

export function setMoonlight(moon: DirectionalLight, sky: HemisphereLight, roughSea: boolean) {
  moon.position.set(.45, .76, .115).normalize()
  moon.color.setHex(0xabcfff)
  moon.intensity = roughSea ? .56 : 1.4
  sky.position.set(0, 0, 1)
  sky.color.setHex(0xaccfff)
  sky.intensity = 1.38
}

/** World-space scenery only. The two cameras share all moving ship models. */
export class ChaseStage extends Group {
  readonly fog = new Fog(0xb6cbd4, 3000, 30000)
  private readonly terrain = new ChaseTerrain()
  private readonly sun = new DirectionalLight(0xffeed4, 3.15)
  private readonly sky = new HemisphereLight(0xc9e0f4, 0x52707f, 1.65)
  private readonly sea = new ChaseOcean(this.sun.position)

  constructor() {
    super()
    this.sky.position.set(0, 0, 1)
    this.add(this.sea.group, this.terrain.group, this.sun, this.sky)
  }

  update(camera: PerspectiveCamera, state: CombatState, roughSea: boolean, buildings: readonly BuildingEntity[]) {
    this.visible = true
    const night = state.weather === 'night'
    const rain = state.weather === 'rain'
    if (night) setMoonlight(this.sun, this.sky, roughSea)
    else {
      this.sun.position.set(.45, .76, .47).normalize()
      this.sun.color.setHex(roughSea ? 0xd5e2ec : 0xffeed4)
      this.sun.intensity = 3.15 * (roughSea ? .4 : 1)
      this.sky.color.setHex(0xc9e0f4)
      this.sky.intensity = 1.65
    }
    this.fog.color.setHex(night ? 0x334965 : roughSea ? 0x899da7 : 0xb6cbd4)
    this.fog.near = rain ? 800 : roughSea || night ? 1700 : 3000
    this.fog.far = rain ? 8500 : night ? 11000 : roughSea ? 14500 : 30000
    const player = state.entities.get('ship.player')
    this.sea.setAtmosphere(this.fog, roughSea, night)
    this.sea.update(camera, state.tick / TICKS_PER_SECOND, player?.kind === 'ship' ? player : undefined)
    this.terrain.update(state.mapObstacles, buildings, state.tick)
  }

  hide() {
    this.visible = false
    this.terrain.clear()
  }
}
