import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'preview-isolation-headers',
      configurePreviewServer(server) {
        // Safari checks worker isolation on a 304 as well as on the initial 200.
        server.middlewares.use((_request, response, next) => {
          for (const [name, value] of Object.entries(headers)) response.setHeader(name, value)
          next()
        })
      },
    },
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'DeckForge Study Studio',
        short_name: 'DeckForge',
        lang: 'en',
        description: 'Study your own flashcards with spaced repetition, online or offline.',
        theme_color: '#201e1b',
        background_color: '#201e1b',
        display: 'standalone',
        start_url: '/',
        icons: [192, 512].map((size) => ({
          src: '/icon-' + size + '.png',
          sizes: size + 'x' + size,
          type: 'image/png',
        })),
      },
      workbox: {
        globPatterns: ['**/*.{html,js,mjs,css,wasm,woff2,svg,png,jpg,webp,m4a,webmanifest}'],
        globIgnores: [
          '**/art/study-cards*.jpg',
          '**/art/{plate-*,reading-room-*,binder-marble,laid-paper}.webp',
          '**/pdf-*.js',
          '**/pdf.worker*.{js,mjs}',
          '**/apkg.worker*.js',
          '**/{typescript,javascript,sql,python,rust,bash,json,css,xml}-*.js',
        ],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin &&
              /^\/assets\/(?:pdf-[^/]*|pdf\.worker[^/]*|apkg\.worker[^/]*|(?:typescript|javascript|sql|python|rust|bash|json|css|xml)-[^/]+)\.(?:js|mjs)$/.test(
                url.pathname,
              ),
            handler: 'CacheFirst',
            // These same-origin build artifacts are content-hashed. Module and fetch
            // requests can send different Origin headers for the identical file.
            options: {
              cacheName: 'deckforge-optional-assets',
              matchOptions: { ignoreVary: true },
              expiration: { maxEntries: 64 },
            },
          },
        ],
        maximumFileSizeToCacheInBytes: 12000000,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        navigateFallback: '/index.html',
      },
    }),
  ],
  server: { headers },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  build: { target: 'es2022', assetsInlineLimit: 0, license: { fileName: 'third-party-licenses.txt' } },
})
