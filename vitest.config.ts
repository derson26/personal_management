import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.spec.ts'],
  },
  resolve: {
    alias: {
      // Resolve o alias `~` (srcDir `app/`) tal como o Nuxt — para os testes
      // unitários importarem módulos que usam `~/...`.
      '~': fileURLToPath(new URL('./app', import.meta.url)),
    },
  },
})
