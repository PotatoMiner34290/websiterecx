import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** The page friends open. Served by the app's own web server, so it builds on its own. */
export default defineConfig({
  root: 'src/viewer',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../../out/viewer', emptyOutDir: true }
})
