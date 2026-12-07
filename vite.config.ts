import { foldkit } from '@foldkit/vite-plugin'
import { defineConfig } from 'vite'

const parsePort = (raw: string | undefined, fallback: number): number => {
  if (!raw || raw.trim() === '') {
    return fallback
  }
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
    throw new Error(`Invalid loopback port "${raw}". Expected integer 1024-65535.`)
  }
  return parsed
}

const uiPort = parsePort(process.env.APERTURE_UI_PORT, 4320)
const apiPort = parsePort(process.env.APERTURE_API_PORT, 4319)

export default defineConfig({
  base: './',
  plugins: [foldkit({ devToolsMcpPort: false })],
  server: {
    host: '127.0.0.1',
    port: uiPort,
    strictPort: true,
    proxy: { '/api/aperture': `http://127.0.0.1:${apiPort}` },
  },
  preview: {
    host: '127.0.0.1',
    port: uiPort,
    strictPort: true,
    proxy: { '/api/aperture': `http://127.0.0.1:${apiPort}` },
  },
  build: { outDir: 'dist' },
  optimizeDeps: { entries: ['src/aperture/entry.ts'] },
})
