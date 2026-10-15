const mensagem = ref('')
const pendente = ref<((ok: boolean) => void) | null>(null)
const aberto = computed(() => pendente.value !== null)

/** Confirmação estilizada que substitui `window.confirm`. Resolve `true`/`false`. */
export function confirmar(texto: string): Promise<boolean> {
  mensagem.value = texto
  return new Promise<boolean>((resolver) => {
    pendente.value = resolver
  })
}

/** Estado partilhado consumido pelo componente <ConfirmacaoModal />. */
export function usarConfirmacao() {
  function responder(ok: boolean) {
    pendente.value?.(ok)
    pendente.value = null
    mensagem.value = ''
  }
  return { mensagem, aberto, responder }
}
