/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { statSync } from 'node:fs'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // the simulator's worker loads the engine with import(), which needs module workers
  worker: { format: 'es' },
  define: { __CARDS_BYTES__: JSON.stringify(statSync('public/cards.json').size) },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], include: ['src/**/*.test.{ts,tsx}', 'netlify/**/*.test.ts'] },
})
