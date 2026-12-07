import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['experiments/aperture/*.test.ts'], environment: 'node' } })
