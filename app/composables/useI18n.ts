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

function t(chave: ChaveMensagem, params?: Record<string, string | number>): string {
  let texto = mensagens[lingua.value][chave] ?? mensagens.pt[chave] ?? chave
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
