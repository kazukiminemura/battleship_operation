import * as THREE from 'three'
import { hudLayout } from './battle-viewport'
import { EffectInstances } from './billow-batch'
import type { CombatState, ProjectileEntity, Vec3 } from '../simulation/types'
import { specialShot, visualTrace } from './attack-style'
import { shellBody } from './shell-batch'
import type { BattleLayer } from './battle-layer'
import { projectileWorldPoint } from './projectile-renderer'

// A small projectile is a projected streak and a bright leading point. The
// surface pass keeps depth testing, so even a long wake stops behind a hull.
// The detailed renderer handles close rounds, special weapons and overflow.
const capacity = 1536

export class FleetTraces {
  private readonly records = new EffectInstances(capacity, 8)
  private readonly viewport = { value: new THREE.Vector2() }
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly detailed: ProjectileEntity[] = []

  constructor(private readonly surface: boolean) {
    const geometry = new THREE.InstancedBufferGeometry()
    const quad = new THREE.PlaneGeometry(2, 2)
    geometry.setIndex(quad.index)
    geometry.setAttribute('position', quad.getAttribute('position'))
    geometry.setAttribute('head', new THREE.InterleavedBufferAttribute(this.records, 4, 0))
    geometry.setAttribute('tail', new THREE.InterleavedBufferAttribute(this.records, 4, 4))
    geometry.instanceCount = 0
    const material = new THREE.ShaderMaterial({
      depthWrite: false, depthTest: surface, transparent: true, toneMapped: false,
      defines: surface ? { SURFACE_PASS: 1 } : {},
      uniforms: { viewport: this.viewport },
      vertexShader: `
        attribute vec4 head, tail;
        uniform vec2 viewport;
        varying vec2 coord;
        varying float span, kind, hostile;
        void main() {
          vec4 h = projectionMatrix * modelViewMatrix * vec4(head.xyz, 1.);
          vec4 t = projectionMatrix * modelViewMatrix * vec4(tail.xyz, 1.);
          if (min(h.w, t.w) <= 0.) {
            gl_Position = vec4(2.,2.,2.,1.);
            return;
          }
          vec2 d = (h.xy / h.w - t.xy / t.w) * .5 * viewport;
          kind = head.w;
          hostile = tail.w;
          float len = length(d);
          #ifdef SURFACE_PASS
            span = min(len, 110.);
          #else
            span = min(len, 34.);
          #endif
          vec2 fwd = len > .01 ? d / len : vec2(1.,0.);
          float behind = mix(span + 1., -2., .5 + .5 * position.x);
          float across = 2.25 * position.y;
          coord = vec2(behind, across);
          vec2 offset = across * vec2(-fwd.y, fwd.x) - behind * fwd;
          float depth = mix(h.z / h.w, t.z / t.w, clamp(behind / max(1., len), 0., 1.));
          gl_Position = vec4(h.xy / h.w + 2. * offset / viewport, depth, 1.);
        }`,
      fragmentShader: `
        varying vec2 coord;
        varying float span, kind, hostile;
        void main() {
          float d = abs(coord.y);
          float fade = smoothstep(-.1,.8,coord.x) * max(0., 1. - coord.x / max(1.,span));
          vec3 hot = mix(vec3(1.,.84,.44), vec3(1.,.42,.15), hostile);
          #ifdef SURFACE_PASS
            float bubble = .7 + .3 * sin(coord.x * 3.4 + coord.y * 4.);
            float shaft = .81 * bubble * (1. - smoothstep(.25,1.89,d)) * sqrt(fade);
            vec3 tint = vec3(.73,.95,1.);
            float tip = 1. - smoothstep(.46,1.48,length(coord));
            hot = mix(vec3(.31,.98,.97),vec3(1.,.55,.27),hostile);
          #else
            bool rocket = kind > 1.5;
            float shaft = (1. - smoothstep(.1, rocket ? 1.84 : 1.2,d)) * fade;
            vec3 tint = rocket ? vec3(.77,.78,.74) : hot;
            float tip = 1. - smoothstep(.39,kind < .5 ? 1.29 : 1.78,length(coord));
            hot = mix(hot,vec3(1.,.99,.81),.57 * tip);
          #endif
          gl_FragColor = vec4(mix(tint, hot, tip), max(tip, shaft));
        }`,
    })
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.name = surface ? 'fleet-torpedo-trails' : 'fleet-projectiles'
    this.mesh.renderOrder = surface ? 1 : 6
    this.mesh.visible = false
  }

  partition(view: BattleLayer, state: CombatState, projectiles: ProjectileEntity[], busy: boolean) {
    this.detailed.length = 0
    if (!busy || !projectiles.length) {
      this.records.commit(this.mesh, 0)
      return projectiles
    }
    const { width, height } = view.ctx.canvas
    // Tactical zoom uses logical HUD pixels. A 4K screen alone must not
    // turn a distant salvo into hundreds of individual canvas draws.
    const density = view.chase ? 1 : hudLayout(view.ctx.canvas).scale
    this.viewport.value.set(width / density, height / density)
    let count = 0
    for (const p of projectiles) {
      const id = p.weaponId ?? ''
      if ((!this.surface && (p.weaponType === 'torpedo' || id.includes('yukimura.') ||
            id === 'weapon.aircraft.bomb' || visualTrace(id))) || specialShot(id)) {
        this.detailed.push(p)
        continue
      }
      const life = Math.max(1, p.initialLifetime)
      const age = Math.max(0, life - p.lifetime)
      const head = projectileWorldPoint(p, age / life)
      const { chase } = view
      if (chase && chase.forwardDistance(head.x, head.y) <= 0) continue
      const missile = p.weaponType === 'missile' || id.includes('.sam.')
      const scale = chase?.scaleAt(head.x, head.y, head.z) ?? view.iso.scale
      // Tracers cover tiny, distant salvoes. Retain the player's weapons,
      // guided exhaust and every steel shell large enough for the 3D pass.
      const limit = chase && p.ownerId !== 'ship.player' && !missile ? .38 : this.surface ? .17 : .19
      if (count >= capacity || scale > limit * density || (chase && shellBody(state, p, scale))) {
        this.detailed.push(p)
        continue
      }
      const exposure = this.surface
        ? Math.min(42, 288 / Math.max(1, Math.hypot(p.vel.x, p.vel.y)))
        : missile ? 7 : 3
      const tail = projectileWorldPoint(p, Math.max(0, age - exposure) / life)
      const owner = state.entities.get(p.ownerId)
      const hostile = p.ownerTeam ? p.ownerTeam === 'enemy' : owner && 'team' in owner && owner.team === 'enemy'
      const i = this.records.stride * count++
      this.point(i, view, head)
      this.point(i + 4, view, tail)
      this.records.array[i + 3] = missile ? 2 : p.weaponType === 'gun' ? 1 : 0
      this.records.array[i + 7] = hostile ? 1 : 0
    }
    this.records.commit(this.mesh, count)
    return this.detailed
  }

  private point(i: number, view: BattleLayer, p: Vec3) {
    const buf = this.records.array
    if (view.chase) {
      buf[i] = p.x
      buf[i + 1] = -p.y
      buf[i + 2] = this.surface ? .94 : p.z
    } else {
      const [x, y] = view.project(p.x, p.y)
      buf[i] = x - view.ctx.canvas.width / 2
      buf[i + 1] = view.ctx.canvas.height / 2 - y + (this.surface ? 0 : p.z * view.iso.scale)
      buf[i + 2] = -38
    }
  }
}
