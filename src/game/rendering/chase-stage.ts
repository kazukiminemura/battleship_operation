import { DirectionalLight, Fog, Group, HemisphereLight, type PerspectiveCamera } from 'three'
import type { BuildingEntity, CombatState } from '../simulation/types'
import { TICKS_PER_SECOND } from '../simulation/ticker'
import { ChaseOcean } from './chase-ocean'
import { ChaseTerrain } from './chase-terrain'
import type { WeatherMode } from './visible-scene'

/** World-space scenery only. The two cameras share all moving ship models. */
export class ChaseStage extends Group {
  readonly fog = new Fog(0xb6cbd4, 3000, 30000)
  private readonly sea = new ChaseOcean()
  private readonly terrain = new ChaseTerrain()
  private readonly sun = new DirectionalLight(0xffeed4, 3.15)

  constructor() {
    super()
    const sky = new HemisphereLight(0xc9e0f4, 0x52707f, 1.65)
    sky.position.set(0, 0, 1)
    this.sun.position.set(.45, .76, .47)
    this.add(this.sea.group, this.terrain.group, this.sun, sky)
  }

  update(camera: PerspectiveCamera, state: CombatState, weather: WeatherMode, buildings: readonly BuildingEntity[]) {
    this.visible = true
    const storm = weather === 'storm'
    this.sun.intensity = storm ? 1.25 : 3.15
    this.fog.color.setHex(storm ? 0x899da7 : 0xb6cbd4)
    this.fog.near = storm ? 1700 : 3000
    this.fog.far = storm ? 14500 : 30000
    const player = state.entities.get('ship.player')
    this.sea.update(camera, state.tick / TICKS_PER_SECOND, storm, player?.kind === 'ship' ? player : undefined)
    this.terrain.update(state.mapObstacles, buildings, state.tick)
  }

  hide() {
    this.visible = false
    this.terrain.clear()
  }
}
