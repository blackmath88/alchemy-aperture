import { foldkit } from '@foldkit/vite-plugin'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  plugins: [foldkit({ devToolsMcpPort: false })],
  server: { host: '127.0.0.1', port: 4320, strictPort: true, proxy: { '/api/aperture': 'http://127.0.0.1:4319' } },
  preview: { host: '127.0.0.1', port: 4320, strictPort: true, proxy: { '/api/aperture': 'http://127.0.0.1:4319' } },
  build: { outDir: 'dist' },
  optimizeDeps: { entries: ['src/aperture/entry.ts'] },
})
