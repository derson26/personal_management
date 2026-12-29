import { readFileSync } from 'node:fs'
import { resolve as resolverCaminho, dirname } from 'node:path'

/**
 * Plugin do Nitro (rollup) para `import x from './schema.sql?raw'` — o Vite já o
 * suporta no cliente; o servidor também usa `app/db/schema.ts`, que embute o
 * `db/schema.sql` desta forma. Usa um prefixo próprio (`\0pm-texto:`): o Nitro
 * já usa `\0raw:` internamente para outra coisa.
 */
const PREFIXO_TEXTO = '\0pm-texto:'
const importarRaw = {
  name: 'pm-texto',
  resolveId(id: string, importador?: string) {
    if (!id.endsWith('?raw')) return null
    const base = importador ? dirname(importador.replace(/^\0/, '')) : process.cwd()
    return PREFIXO_TEXTO + resolverCaminho(base, id.slice(0, -'?raw'.length))
  },
  load(id: string) {
    if (!id.startsWith(PREFIXO_TEXTO)) return null
    return `export default ${JSON.stringify(readFileSync(id.slice(PREFIXO_TEXTO.length), 'utf-8'))}`
  },
}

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
      // Endereço do APK (página /instalar); vazio enquanto não estiver publicado.
      apkUrl: process.env.PM_APK_URL ?? '',
    },
  },

  // SPA puro: os dados vivem no dispositivo (SQLite WASM + OPFS), sem servidor.
  ssr: false,

  // Ecrã de arranque (anel com a percentagem) no próprio index.html: aparece
  // antes de o JavaScript carregar; `00.splash.client.ts` atualiza a percentagem.
  spaLoadingTemplate: 'spa-loading-template.html',

  nitro: {
    rollupConfig: {
      plugins: [importarRaw],
    },
    // Um só ficheiro de servidor: com o código dividido em chunks, o Nitro 2.13
    // procura os ficheiros estáticos (index.html, _nuxt/…) a partir da pasta do
    // chunk e devolve 404 a todos.
    inlineDynamicImports: true,
    // O sql.js do servidor carrega o WASM do disco: garantir que vai para o .output.
    externals: {
      traceInclude: ['node_modules/sql.js/dist/sql-wasm.wasm'],
    },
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
            "img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; " +
            "manifest-src 'self'; font-src 'self' data:",
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Referrer-Policy': 'no-referrer',
          'Permissions-Policy': 'camera=(self), geolocation=(), microphone=(self)',
          // O browser confirma sempre com o servidor (ETag) antes de usar a cópia
          // em cache: sem isto, o index.html/sw.js antigos podiam continuar a ser
          // servidos da cache depois de um deploy (o aviso «Atualizar» aparecia,
          // mas recarregar abria a versão anterior).
          'Cache-Control': 'no-cache',
        },
      },
      // Ficheiros do build com hash no nome: nunca mudam, cache longa.
      '/_nuxt/**': {
        headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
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
      // Notificações push (`public/push-sw.js`): recebe e abre os avisos.
      importScripts: ['/push-sw.js'],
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
