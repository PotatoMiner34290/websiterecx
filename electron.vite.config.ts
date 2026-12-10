import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import path from 'node:path'
import type { Plugin } from 'vite'

const CSP = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self' https://0.peerjs.com wss://0.peerjs.com"
].join('; ')

/** Only in builds: hot reload needs inline scripts. */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }
  ]
}

const preload = (name: string) => path.resolve(import.meta.dirname, `src/preload/${name}.ts`)

export default defineConfig({
  main: {},
  preload: {
    build: {
      // Sandboxed preloads must each be one CommonJS file.
      isolatedEntries: true,
      rollupOptions: {
        input: { index: preload('index'), guest: preload('guest') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: { plugins: [react(), tailwindcss(), contentSecurityPolicy] }
})
