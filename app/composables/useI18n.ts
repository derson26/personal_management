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

  function t(chave: ChaveMensagem): string {
    return mensagens[lingua.value][chave] ?? mensagens.pt[chave] ?? chave
  }

  function definirLingua(nova: Lingua) {
    lingua.value = nova
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CHAVE_LINGUA, nova)
    }
  }

  return { lingua, t, definirLingua }
}
