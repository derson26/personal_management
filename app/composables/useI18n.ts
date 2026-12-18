import { ref } from 'vue'
import { ehLingua, mensagens, type ChaveMensagem, type Lingua } from '~/i18n'
import { CHAVE_LINGUA } from '~/utils/chaves'

/**
 * Internacionalização da app.
 *
 * `lingua` é estado partilhado a nível de módulo (SPA) e persiste em
 * `localStorage` (chave `pm.lingua`). Por omissão usa `pt` (português).
 * `t(chave)` devolve a tradução da língua atual, com fallback para o português
 * (e para a própria chave, se estiver em falta).
 */

function carregarLingua(): Lingua {
  if (typeof localStorage === 'undefined') return 'pt'
  const guardada = localStorage.getItem(CHAVE_LINGUA)
  return ehLingua(guardada) ? guardada : 'pt'
}

// Estado partilhado a nível de módulo — acessível também fora de componentes
// (ex.: tradução de mensagens de erro em `mensagemDeErro`).
const lingua = ref<Lingua>('pt')
lingua.value = carregarLingua()

/**
 * Plural: uma mensagem com «singular | plural» (ex.: '{n} gasto | {n} gastos')
 * escolhe a forma pelo n.º em `params.n` (ou no primeiro parâmetro numérico),
 * com as regras da língua (`Intl.PluralRules`: em francês 0 também é singular).
 */
export function escolherPlural(texto: string, lingua: Lingua, params?: Record<string, string | number>): string {
  if (!texto.includes(' | ')) return texto
  const [um, outros] = texto.split(' | ') as [string, string]
  const n = typeof params?.n === 'number' ? params.n : Object.values(params ?? {}).find((v) => typeof v === 'number')
  if (typeof n !== 'number') return outros
  // pt-PT: só 1 é singular (no `pt` genérico, do Brasil, 0 também seria).
  return new Intl.PluralRules(lingua === 'pt' ? 'pt-PT' : lingua).select(n) === 'one' ? um : outros
}

function t(chave: ChaveMensagem, params?: Record<string, string | number>): string {
  const proprio = mensagens[lingua.value][chave]
  let texto = escolherPlural(proprio ?? mensagens.pt[chave] ?? chave, proprio !== undefined ? lingua.value : 'pt', params)
  if (params) {
    for (const [chaveParam, valor] of Object.entries(params)) {
      texto = texto.replaceAll(`{${chaveParam}}`, String(valor))
    }
  }
  return texto
}

export function definirLingua(nova: Lingua) {
  lingua.value = nova
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(CHAVE_LINGUA, nova)
  }
}

export function useI18n() {
  return { lingua, t, definirLingua }
}

/** Tradução global (para utilitários fora do ciclo do componente). */
export function traduzir(chave: ChaveMensagem, params?: Record<string, string | number>): string {
  return t(chave, params)
}
