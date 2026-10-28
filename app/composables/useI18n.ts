import { ehLingua, mensagens, type ChaveMensagem, type Lingua } from '~/i18n'
import { CHAVE_LINGUA } from '~/utils/chaves'

/**
 * Internacionalização da app.
 *
 * `lingua` é estado partilhado (useState) e persiste em `localStorage`
 * (chave `pm.lingua`). Por omissão usa `pt` (português). `t(chave)` devolve a
 * tradução da língua atual, com fallback para o português (e para a própria
 * chave, se estiver em falta).
 */
export function useI18n() {
  const lingua = useState<Lingua>(CHAVE_LINGUA, () => carregarLingua())

  function carregarLingua(): Lingua {
    if (typeof localStorage === 'undefined') return 'pt'
    const guardada = localStorage.getItem(CHAVE_LINGUA)
    return ehLingua(guardada) ? guardada : 'pt'
  }

  function t(chave: ChaveMensagem, params?: Record<string, string | number>): string {
    let texto = mensagens[lingua.value][chave] ?? mensagens.pt[chave] ?? chave
    if (params) {
      for (const [chave, valor] of Object.entries(params)) {
        texto = texto.replaceAll(`{${chave}}`, String(valor))
      }
    }
    return texto
  }

  function definirLingua(nova: Lingua) {
    lingua.value = nova
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CHAVE_LINGUA, nova)
    }
  }

  return { lingua, t, definirLingua }
}
