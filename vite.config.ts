import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { gzipSync } from 'node:zlib'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { transformMesh } from './src/game/rendering/mesh-deltas.ts'

function shipMeshes(): Plugin {
  return {
    name: 'ship-meshes',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('.json?url&mesh')) return
      const file = id.split('?')[0]!
      const model = JSON.parse(readFileSync(file, 'utf8'))
      // The game builds national bridges and launcher platforms procedurally.
      if (model.parts) {
        delete model.parts.bridge
        delete model.parts.launcher
      }
      transformMesh(model, 'pack')
      const ref = this.emitFile({
        type: 'asset', name: basename(file, '.json') + '.mesh',
        source: gzipSync(JSON.stringify(model), { level: 9 }),
      })
      return `export default import.meta.ROLLUP_FILE_URL_${ref}`
    },
    transformIndexHtml(_, { bundle, path }) {
      if (path !== '/index.html') return
      return Object.keys(bundle ?? {}).filter(name => name.endsWith('.mesh')).map(href => ({
        tag: 'link', attrs: { rel: 'preload', as: 'fetch', href, crossorigin: '' },
      }))
    },
  }
}

export default defineConfig(({ mode }) => ({
  root: '.',
  cacheDir: mode === 'e2e' ? 'node_modules/.vite-e2e' : undefined,
  base: mode === 'pages' ? '/battleship_operation/' : '/',
  plugins: [react(), shipMeshes()],
  build: {
    outDir: 'dist',
    target: 'es2022',
    rolldownOptions: {
      input: {
        main: 'index.html',
        effects: 'effects.html',
      },
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three\.core\.js$/ },
            { name: 'three', test: /node_modules\/three\// },
            { name: 'ui', test: /node_modules/ },
            { name: 'coasts', test: /campaign-coasts\.json$/ },
            { name: 'models', entriesAware: true, test: /\.json$/ },
            // Let small shared modules and the lazy research entry stay in their natural chunks.
            { name: 'designer', entriesAware: true, minSize: 160_000, test: /\/designer\// },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    // Source edits must not reload a running scenario back to the title screen.
    ...(mode === 'e2e' ? { hmr: false, watch: null } : {}),
  },
}))
