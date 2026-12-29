/// <reference types="vitest/config" />
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { APP_NAME, APP_SHORT_NAME, BACKGROUND_COLOR, THEME_COLOR, THEME_COLOR_DARK } from './src/app/brand.ts'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

/**
 * Icons are cached for a week under their name, and browsers keep the icons of bookmarks
 * even longer. A changed icon therefore gets a new address: /icon.svg?v=<its content>.
 */
function icon(file: string): string {
  const content = readFileSync(new URL(`./public/${file}`, import.meta.url))
  return `/${file}?v=${createHash('sha256').update(content).digest('hex').slice(0, 8)}`
}

/**
 * What a long press on the app's icon offers (Android and desktop; iOS has nothing like it for web
 * apps). A manifest has one language, so there is one for each; main.tsx picks the German one.
 */
const SHORTCUTS = {
  'manifest.webmanifest': [
    { name: 'Add', url: '/?open=enter' },
    { name: 'Shopping list', url: '/areas/food?show=shopping' },
  ],
  'manifest.de.webmanifest': [
    { name: 'Eintragen', url: '/?open=enter' },
    { name: 'Einkaufsliste', url: '/areas/food?show=shopping' },
  ],
}

/** Fills %APP_NAME%-style placeholders in index.html, versions the icons and emits the web app manifests. */
function brand(): Plugin {
  const values: Record<string, string> = { APP_NAME, APP_SHORT_NAME, THEME_COLOR, THEME_COLOR_DARK }
  return {
    name: 'brand',
    transformIndexHtml: (html) =>
      html
        .replace(/%(APP_NAME|APP_SHORT_NAME|THEME_COLOR_DARK|THEME_COLOR)%/g, (_, key) => values[key])
        .replace(/href="\/(icon\.svg|apple-touch-icon\.png)"/g, (_, file) => `href="${icon(file)}"`),
    generateBundle() {
      for (const [fileName, shortcuts] of Object.entries(SHORTCUTS)) {
        this.emitFile({
          type: 'asset',
          fileName,
          source: JSON.stringify(
            {
              id: '/',
              name: APP_NAME,
              short_name: APP_SHORT_NAME,
              start_url: '/',
              scope: '/',
              display: 'standalone',
              background_color: BACKGROUND_COLOR,
              theme_color: THEME_COLOR,
              icons: [
                { src: icon('icon-192.png'), sizes: '192x192', type: 'image/png' },
                { src: icon('icon-512.png'), sizes: '512x512', type: 'image/png' },
                { src: icon('icon.svg'), sizes: 'any', type: 'image/svg+xml' },
                { src: icon('icon-maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
              shortcuts,
            },
            null,
            2,
          ),
        })
      }
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    rolldownOptions: {
      output: {
        // What every page needs and what only changes with an update of these packages: a file of
        // its own stays in the browser's cache from one version of the app to the next
        codeSplitting: {
          groups: [{ name: 'vendor', test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|@tanstack)[\\/]/ }],
        },
      },
    },
  },
  plugins: [
    react(),
    brand(),
    // Service worker caches the app shell only (fast start, installable); API responses
    // never come from the SW cache.
    VitePWA({
      registerType: 'prompt',
      // registered in src/main.tsx, which offers a reload when a new version is ready
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//],
        cleanupOutdatedCaches: true,
        // Icons are requested with ?v=… (see icon() above); the cached file answers those too
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
        // Web Push handlers (public/push-sw.js); the offline part above stays generated
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    // styles/tokens.test.ts reads theme.css as text; without this, style files are empty in tests
    css: true,
  },
  // Development: the backend (uvicorn app.web:application) serves /api like in production
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
