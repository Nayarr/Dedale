import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

/** Version jointe aux signalements de bug : commit court, ou date du build si git est absent (image Docker). */
function appVersion(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return `build ${new Date().toISOString().slice(0, 10)}`
  }
}

export default defineConfig({
  server: { port: 5180 },
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Dédale · IUT Créteil-Vitry',
        short_name: 'Dédale',
        description: 'Trouve une salle libre sur le site de Vitry.',
        lang: 'fr',
        start_url: '/',
        display: 'standalone',
        background_color: '#F4F1EA',
        theme_color: '#141414',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        // notifications push des changements de cours
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  test: { include: ['test/**/*.test.ts'] },
})
