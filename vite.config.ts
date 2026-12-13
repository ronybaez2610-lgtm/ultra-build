import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const shortcutIcon = (name: string) => [{ src: `icons/sc-${name}.png`, sizes: '96x96', type: 'image/png' }];

export default defineConfig({
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        id: './',
        name: 'Ultra Build',
        short_name: 'Ultra Build',
        description: 'Tu día, a tu ritmo: sueño, agua, comidas, agenda y entrenamiento.',
        lang: 'es-PY',
        dir: 'ltr',
        start_url: './#/hoy',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0E110F',
        theme_color: '#0E110F',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Sumar 250 ml de agua', short_name: '+250 ml', url: './#/agua?sumar=250', icons: shortcutIcon('agua') },
          { name: 'Ya me levanté', short_name: 'Me levanté', url: './#/dia?accion=levante', icons: shortcutIcon('dia') },
          { name: 'Registrar comida', short_name: 'Comida', url: './#/comer/nueva', icons: shortcutIcon('comida') },
          { name: 'Mi agenda', short_name: 'Agenda', url: './#/agenda', icons: shortcutIcon('agenda') },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
