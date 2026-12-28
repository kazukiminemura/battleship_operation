import { loadMesh } from './mesh-deltas'

// Dev and Vitest read Blender sources. The production build emits gzip-compressed deltas.
const assets = import.meta.env.DEV
  ? import.meta.glob('./assets/{*-kit,hayate-07}.json', { eager: true, import: 'default' })
  : import.meta.glob('./assets/{*-kit,hayate-07}.json', { eager: true, query: '?url&mesh', import: 'default' })

function model<T>(name: string) {
  return loadMesh<T>(assets[`./assets/${name}.json`], name)
}

const status = import.meta.env.SSR ? null : document.getElementById('model-loading')
export const [destroyer, cruiser, battleship, armament, hayate] = await Promise.all([
  model<typeof import('./assets/destroyer-kit.json')>('destroyer-kit'),
  model<typeof import('./assets/cruiser-kit.json')>('cruiser-kit'),
  model<typeof import('./assets/battleship-kit.json')>('battleship-kit'),
  model<typeof import('./assets/armament-kit.json')>('armament-kit'),
  model<typeof import('./assets/hayate-07.json')>('hayate-07'),
]).catch(error => {
  if (status) status.textContent = '艦船データを読み込めませんでした。ページを再読み込みしてください。'
  throw error
})
status?.remove()
