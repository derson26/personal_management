import { readFileSync } from 'node:fs'

// A versão é gerida pelo semantic-release (campo `version` do package.json) e
// injetada aqui no build para a app a mostrar no rodapé (/informacao), sem
// manutenção manual.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },

  runtimeConfig: {
    public: {
      appVersion: pkg.version,
    },
  },

  // SPA puro: os dados vivem no dispositivo (SQLite WASM + OPFS), sem servidor.
  ssr: false,

  nitro: {
    // Pré-renderiza o index.html (app shell) para o PWA o precachear e servir
    // offline nas navegações (navigateFallback).
    prerender: {
      routes: ['/'],
      crawlLinks: false,
    },
    // Cabeçalhos de segurança (CSP + hardening) em todas as respostas. Ver
    // `server/middleware/seguranca.ts` para a justificação de cada diretiva.
    routeRules: {
      '/**': {
        headers: {
          'Content-Security-Policy':
            "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; " +
            "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
            "img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; " +
            "manifest-src 'self'; font-src 'self' data:",
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
          'Permissions-Policy': 'camera=(self), geolocation=(), microphone=()',
        },
      },
    },
    // O geoip-lite traz ~150 MB de dados de cidades que não usamos (só o país).
    // Excluímos esses ficheiros do trace para o build não os copiar para o output.
    externals: {
      traceOptions: {
        ignore: (path: string) => /geoip-lite[/\\]data[/\\](geoip-city|city\.)/.test(path),
      },
    },
  },

  modules: ['@vite-pwa/nuxt'],

  css: ['~/assets/css/main.css'],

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
        // No HTML inicial para o browser detetar a app como instalável de imediato
        // (o `beforeinstallprompt` depende disto).
        { rel: 'manifest', href: '/manifest.webmanifest' },
      ],
    },
  },

  pwa: {
    // 'prompt' em vez de 'autoUpdate': a app avisa quando há uma nova versão e
    // deixa o utilizador atualizar (evita o telemóvel ficar preso em cache).
    registerType: 'prompt',
    client: {
      // Verifica por novas versões em segundo plano (a cada 60 s), mesmo sem
      // navegar/reabrir — importante em PWAs instaladas que ficam abertas.
      periodicSyncForUpdates: 60,
    },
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
      // SPA: navegações offline servem o index.html precacheado.
      navigateFallback: '/',
      globPatterns: ['**/*.{js,css,html,png,svg,ico,json,webmanifest,wasm}'],
    },
    devOptions: {
      // Desativado em dev para a service worker não servir HTML/JS em cache
      // (causava conteúdo desatualizado durante o desenvolvimento).
      enabled: false,
      type: 'module',
    },
  },
})
