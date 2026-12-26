/**
 * Ficha técnica (`/ficha-tecnica`, só para admins): as tecnologias usadas em
 * cada cenário da app. O título e a descrição vêm do i18n
 * (`ficha.<id>.titulo` / `ficha.<id>.texto`); os nomes não se traduzem.
 */
import { dependencies, devDependencies } from '../../package.json'
import type { ChaveMensagem } from '~/i18n'
import type { NomeIcone } from '~/components/Icone.vue'

export type Tecnologia = {
  nome: string
  /** Pacote npm: a versão principal mostrada vem do package.json. */
  pacote?: keyof typeof dependencies | keyof typeof devDependencies
}

type IdCenario =
  | 'interface' | 'pwa' | 'offline' | 'servidor' | 'dados' | 'seguranca' | 'relatorios'
  | 'email' | 'mensagens' | 'chamadas' | 'push' | 'qualidade' | 'publicacao'

export type CenarioFicha = { id: IdCenario; icone: NomeIcone; tecnologias: Tecnologia[] }

export const FICHA_TECNICA: CenarioFicha[] = [
  {
    id: 'interface',
    icone: 'olho',
    tecnologias: [
      { nome: 'Nuxt', pacote: 'nuxt' },
      { nome: 'Vue', pacote: 'vue' },
      { nome: 'Vue Router', pacote: 'vue-router' },
      { nome: 'TypeScript', pacote: 'typescript' },
      { nome: 'Vite' },
      { nome: 'CSS' },
      { nome: 'SVG' },
    ],
  },
  {
    id: 'pwa',
    icone: 'atualizar',
    tecnologias: [
      { nome: '@vite-pwa/nuxt', pacote: '@vite-pwa/nuxt' },
      { nome: 'Workbox' },
      { nome: 'Service Worker' },
      { nome: 'Web App Manifest' },
    ],
  },
  {
    id: 'offline',
    icone: 'guardar',
    tecnologias: [
      { nome: 'sql.js', pacote: 'sql.js' },
      { nome: 'SQLite' },
      { nome: 'WebAssembly' },
      { nome: 'Web Worker' },
      { nome: 'OPFS' },
    ],
  },
  {
    id: 'servidor',
    icone: 'globo',
    tecnologias: [{ nome: 'Node.js 22' }, { nome: 'Nitro' }, { nome: 'h3' }, { nome: 'REST / JSON' }],
  },
  {
    id: 'dados',
    icone: 'pasta',
    tecnologias: [
      { nome: 'PostgreSQL (Neon)' },
      { nome: 'pg', pacote: 'pg' },
      { nome: 'SQLite' },
      { nome: 'sql.js', pacote: 'sql.js' },
      { nome: 'PGlite' },
    ],
  },
  {
    id: 'seguranca',
    icone: 'escudo',
    tecnologias: [
      { nome: 'scrypt' },
      { nome: 'SHA-256' },
      { nome: 'AES-256-GCM' },
      { nome: 'Cookie httpOnly' },
      { nome: 'CSP' },
      { nome: 'Argon2id' },
      { nome: 'hash-wasm', pacote: 'hash-wasm' },
    ],
  },
  { id: 'relatorios', icone: 'grafico', tecnologias: [{ nome: 'pdf-lib', pacote: 'pdf-lib' }, { nome: 'SVG' }] },
  { id: 'email', icone: 'enviar', tecnologias: [{ nome: 'Resend' }] },
  {
    id: 'mensagens',
    icone: 'mensagem',
    tecnologias: [{ nome: 'MediaRecorder' }, { nome: 'HTTP Range' }, { nome: 'AES-256-GCM' }, { nome: 'PostgreSQL' }],
  },
  {
    id: 'chamadas',
    icone: 'telefone',
    tecnologias: [{ nome: 'WebRTC' }, { nome: 'Server-Sent Events' }, { nome: 'STUN (Google)' }, { nome: 'TURN' }],
  },
  {
    id: 'push',
    icone: 'sino',
    tecnologias: [{ nome: 'web-push', pacote: 'web-push' }, { nome: 'Push API' }, { nome: 'VAPID' }],
  },
  {
    id: 'qualidade',
    icone: 'certo',
    tecnologias: [
      { nome: 'Vitest', pacote: 'vitest' },
      { nome: 'Playwright', pacote: '@playwright/test' },
      { nome: 'ESLint', pacote: 'eslint' },
      { nome: 'vue-tsc', pacote: 'vue-tsc' },
    ],
  },
  {
    id: 'publicacao',
    icone: 'codigo',
    tecnologias: [
      { nome: 'GitHub Actions' },
      { nome: 'semantic-release', pacote: 'semantic-release' },
      { nome: 'Render' },
    ],
  },
]

export const tituloCenario = (c: CenarioFicha) => `ficha.${c.id}.titulo` as ChaveMensagem
export const textoCenario = (c: CenarioFicha) => `ficha.${c.id}.texto` as ChaveMensagem

/** «Vue 3»: o nome com a versão principal do pacote (a exata pode variar no build). */
export function rotuloTecnologia({ nome, pacote }: Tecnologia): string {
  if (!pacote) return nome
  const versoes: Record<string, string> = { ...dependencies, ...devDependencies }
  const principal = /\d+/.exec(versoes[pacote] ?? '')?.[0]
  return principal ? `${nome} ${principal}` : nome
}
