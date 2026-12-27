import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  root: '.',
  base: mode === 'pages' ? '/battleship_operation/' : '/',
  plugins: [react()],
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
            { name: 'designer', entriesAware: true, test: /\/designer\// },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
  },
}))
