/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { statSync } from 'node:fs'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __CARDS_BYTES__: JSON.stringify(statSync('public/cards.json').size) },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'], include: ['src/**/*.test.{ts,tsx}', 'netlify/**/*.test.ts'] },
})
