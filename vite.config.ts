import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  root: '.',
  base: mode === 'pages' ? '/battleship_operation/' : '/',
  plugins: [react()],
  // Keep local audio outside the Pages asset graph, even with files installed.
  resolve: {
    alias: {
      '@local-bgm': fileURLToPath(new URL(mode === 'pages' ? './src/assets/audio/no-local-bgm' : './src/assets/audio/local', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    rollupOptions: {
      input: {
        main: 'index.html',
      },
    },
  },
  server: {
    port: 5173,
  },
}))
