import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * GitHub Pages ne permet pas d'envoyer d'en-têtes de sécurité : la règle est donc placée dans la page.
 * « connect-src 'self' » interdit à l'application de contacter tout autre site : tes données ne peuvent pas partir ailleurs.
 */
const csp: Plugin = {
  name: 'csp', apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta', injectTo: 'head-prepend',
    attrs: { 'http-equiv': 'Content-Security-Policy', content: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'" },
  }],
}

export default defineConfig({
  // Adresses relatives : fonctionne sur https://pseudo.github.io/<nom-du-dépôt>/ quel que soit ce nom.
  base: './',
  plugins: [
    csp,
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Wardney — mes finances',
        short_name: 'Wardney',
        description: 'Mon centre de contrôle financier personnel',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f5f5f3',
        theme_color: '#f5f5f3',
        categories: ['finance', 'productivity'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Ajouter une dépense', url: './#/?ajouter=depense', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Dois-je vraiment acheter ça ?', url: './#/achat', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], cleanupOutdatedCaches: true },
    }),
  ],
})
