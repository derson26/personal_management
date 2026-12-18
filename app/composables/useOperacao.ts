/**
 * Estado global de uma operação de escrita (ex.: registar um gasto ou um
 * rendimento): enquanto o servidor a processa aparece um spinner flutuante e, no
 * fim, um popup com o sucesso ou o erro. Mostrado por <EstadoOperacao /> (app.vue),
 * fora das páginas, para o popup de sucesso continuar visível depois de navegar.
 */

export type ResultadoOperacao = { tipo: 'sucesso' | 'erro'; mensagem: string }

const processando = ref(false)
const rotulo = ref('')
const resultado = ref<ResultadoOperacao | null>(null)

export function usarEstadoOperacao() {
  return { processando, rotulo, resultado }
}

/** Mostra o spinner flutuante (fecha um popup anterior). */
export function iniciarOperacao(texto: string) {
  resultado.value = null
  rotulo.value = texto
  processando.value = true
}

/** Esconde o spinner e mostra o popup do resultado. */
export function concluirOperacao(novo: ResultadoOperacao) {
  processando.value = false
  resultado.value = novo
}

export function fecharResultadoOperacao() {
  resultado.value = null
}

/**
 * Corre `acao` com o spinner e mostra o popup no fim: `sucesso` em caso de êxito;
 * em caso de erro, a mensagem do erro (`mensagemDeErro`). O erro é relançado
 * para a página o poder mostrar também.
 */
export async function comOperacao(
  texto: string,
  acao: () => Promise<unknown>,
  sucesso: string,
): Promise<void> {
  iniciarOperacao(texto)
  try {
    await acao()
    concluirOperacao({ tipo: 'sucesso', mensagem: sucesso })
  } catch (e) {
    concluirOperacao({ tipo: 'erro', mensagem: mensagemDeErro(e) })
    throw e
  }
}
