// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  modules: ['@vite-pwa/nuxt'],

  css: ['~/assets/css/main.css'],

  // Server-side SQLite. Override with SQLITE_PATH (absolute path recommended in production).
  runtimeConfig: {
    sqlitePath: process.env.SQLITE_PATH || 'data/app.db',
  },

  app: {
    head: {
      htmlAttrs: { lang: 'pt' },
      meta: [
        { name: 'theme-color', content: '#4f46e5' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      ],
      link: [
        { rel: 'icon', href: '/favicon.ico' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },

  pwa: {
    registerType: 'autoUpdate',
    manifest: {
      name: 'Personal Management',
      short_name: 'Personal',
      description: 'Gestão pessoal',
      lang: 'pt',
      theme_color: '#4f46e5',
      background_color: '#0f172a',
      display: 'standalone',
      start_url: '/',
      icons: [
        { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        {
          src: 'pwa-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    },
    workbox: {
      // Sem `navigateFallback`: numa app com SSR o `/` não é um ficheiro estático
      // precacheable, por isso `createHandlerBoundToURL('/')` lançava
      // "non-precached-url" no service worker. As navegações devem ir sempre ao
      // servidor (SSR); o service worker fica só a precachear os assets estáticos.
      globPatterns: ['**/*.{js,css,png,svg,ico,json,webmanifest,wasm}'],
    },
    devOptions: {
      // Desativado em dev para a service worker não servir HTML/JS em cache
      // (causava conteúdo desatualizado durante o desenvolvimento).
      enabled: false,
      type: 'module',
    },
  },
})
