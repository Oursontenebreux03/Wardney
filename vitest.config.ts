import { defineConfig } from 'vitest/config'
// Configuration séparée : les tests n'ont pas besoin des extensions de l'application.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30000, hookTimeout: 60000, teardownTimeout: 1000 } })
