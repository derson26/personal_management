/**
 * Bloqueia o scroll da página enquanto `ativo` for verdadeiro (ex.: um modal
 * aberto). Conta quantos pedidos estão ativos para vários modais não se
 * desbloquearem uns aos outros.
 */
let pedidos = 0

function aplicar() {
  if (typeof document === 'undefined') return
  const valor = pedidos > 0 ? 'hidden' : ''
  document.documentElement.style.overflow = valor
  document.body.style.overflow = valor
}

export function useBloquearScroll(ativo: Ref<boolean> | (() => boolean)) {
  let bloqueado = false
  const atualizar = (valor: boolean) => {
    if (valor === bloqueado) return
    bloqueado = valor
    pedidos += valor ? 1 : -1
    aplicar()
  }
  watch(ativo, (v) => atualizar(!!v), { immediate: true })
  onBeforeUnmount(() => atualizar(false))
}
