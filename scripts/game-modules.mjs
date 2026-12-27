import { createServer } from 'vite'

// Run the TypeScript simulation directly, including against a separate baseline checkout.
export async function withGameModules(run, root = process.cwd()) {
  const vite = await createServer({
    root,
    configFile: false,
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  try {
    await run(path => vite.ssrLoadModule(`/src/${path}.ts`))
  } finally {
    await vite.close()
  }
}
