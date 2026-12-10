import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** The app's own UI. */
export default defineConfig({
  root: 'src/renderer',
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  plugins: [react(), tailwindcss()],
  build: { outDir: '../../out/renderer', emptyOutDir: true }
})
