import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// HoldOnn uses its own ports so it can run next to other projects:
// app 5180, installable preview 5182, backend 5081. Override with HOLDONN_WEB_PORT / HOLDONN_API_PORT.
const webPort = Number(process.env.HOLDONN_WEB_PORT || 5180);
const apiTarget = `http://localhost:${process.env.HOLDONN_API_PORT || 5081}`;

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'HoldOnn — Forex Billing',
        short_name: 'HoldOnn',
        description: 'Forex billing, RBI forms and currency stock for money changers.',
        theme_color: '#0f766e',
        background_color: '#f4f7f8',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'any',
        start_url: '/',
        scope: '/',
        categories: ['business', 'finance', 'productivity'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'New bill', short_name: 'New bill', url: '/bills/new', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'All bills', short_name: 'Bills', url: '/bills', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Currency stock', short_name: 'Stock', url: '/stock', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] }
        ]
      },
      workbox: {
        // The app shell (JS, CSS, fonts, icons, the PDF viewer) is cached so the app opens instantly.
        // API calls are never cached: bills, rates and stock must always be live.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,mjs}'],
        globIgnores: ['**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/],
        cleanupOutdatedCaches: true
      },
      devOptions: { enabled: false }
    })
  ],
  server: {
    port: webPort,
    strictPort: true,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true
      }
    }
  },
  preview: {
    port: webPort + 2,
    strictPort: true,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true
      }
    }
  }
});
