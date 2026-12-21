import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from "vite-tsconfig-paths";
import { VitePWA } from 'vite-plugin-pwa';

// https://vite.dev/config/
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        // Große Bibliotheken in eigene Dateien: bessere Zwischenspeicherung bei Updates
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
          charts: ['recharts'],
        },
      },
    },
  },
  plugins: [
    react({
      babel: {
        plugins: [
          'react-dev-locator',
        ],
      },
    }),
    tsconfigPaths(),
    VitePWA({
      // Neue Version wartet, bis lib/pwaUpdate sie lädt (kein Neuladen mitten in einer Eingabe)
      registerType: 'prompt',
      includeAssets: ['favicon.svg'],
      workbox: {
        maximumFileSizeToCacheInBytes: 3000000,
        // Große PDF-Bibliotheken nicht beim ersten Start vorladen (rund 3 MB),
        // sondern erst bei Bedarf laden und dann zwischenspeichern
        globIgnores: ['**/pdf.worker*', '**/pdf-*.js', '**/html2pdf*', '**/html2canvas*', '**/jspdf*'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/assets\/(pdf\.worker|pdf-|html2pdf|html2canvas|jspdf)/.test(url.pathname),
            handler: 'CacheFirst',
            // Nur echte Skripte speichern, nie eine HTML-Seite unter dem Namen eines Skripts
            options: { cacheName: 'pdf-libs-v2', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 60 }, cacheableResponse: { statuses: [200] }, plugins: [{ cacheWillUpdate: async ({ response }) => (response.headers.get('content-type')?.includes('javascript') ? response : null) }] },
          },
        ],
        // Push-Nachrichten und Android-Teilen-Menü (siehe public/push-handler.js, public/share-target.js)
        importScripts: ['push-handler.js', 'share-target.js'],
        // Edge-Functions und Kalender-Abo nie aus dem Cache bedienen
        navigateFallbackDenylist: [/^\/functions\//, /^\/fahrt\.html/],
      },
      manifest: {
        name: 'Büro Manager',
        short_name: 'Büro',
        description: 'Team, Empfang, Anrufe und Produktion an einem Ort',
        lang: 'de',
        theme_color: '#F5F5F7',
        background_color: '#F5F5F7',
        display: 'standalone', // No browser UI
        // Querformat erlauben: Tablet und Rechner nutzen die App auch breit
        orientation: 'any',
        scope: '/',
        start_url: '/',
        // Android: Fotos und PDFs aus anderen Apps an den Büro Manager teilen
        share_target: {
          action: '/eingang/teilen',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { title: 'title', text: 'text', files: [{ name: 'files', accept: ['image/*', 'application/pdf', '.pdf', '.jpg', '.jpeg', '.png', '.heic'] }] },
        },
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          },
          {
            src: 'icon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          }
        ]
      }
    })
  ],
})
