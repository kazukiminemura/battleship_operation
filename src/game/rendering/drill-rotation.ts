import type { Object3D } from 'three'

export function spinDrill(rotor: Object3D | undefined, seconds: number) {
  if (rotor) rotor.rotation.x = seconds * Math.PI * 3
}
