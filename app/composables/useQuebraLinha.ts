import type { Ref } from 'vue'

/**
 * Põe a classe `classe` num elemento quando o conteúdo não cabe numa só linha.
 *
 * A medição faz-se sempre no estado de uma linha (tira a classe, mede e repõe-na, tudo
 * antes de o browser desenhar), por isso as duas arrumações podem ter larguras
 * diferentes sem ficarem a alternar. O elemento não pode ter `:class` (o Vue apagava a
 * classe) e, sem ela, tem de ser `nowrap`.
 */
export function useQuebraLinha(raiz: Ref<HTMLElement | null>, classe: string, textos: () => unknown) {
  function medir() {
    const el = raiz.value
    if (!el) return
    el.classList.remove(classe)
    if (el.scrollWidth > el.clientWidth) el.classList.add(classe)
  }

  let observador: ResizeObserver | undefined

  onMounted(() => {
    medir()
    if (document.fonts.status !== 'loaded') void document.fonts.ready.then(medir)
    // Fora do callback: mudar o tamanho lá dentro dava «ResizeObserver loop».
    observador = new ResizeObserver(() => requestAnimationFrame(medir))
    observador.observe(raiz.value!)
  })
  onBeforeUnmount(() => observador?.disconnect())
  watch(textos, medir, { flush: 'post' })
}
