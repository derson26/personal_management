/**
 * Contexto injetado na camada de dados (`cliente.ts`).
 *
 * `cliente.ts` precisa de saber o estado da ligação (emparelhado/online/código
 * de partilha) e de notificar quando os dados mudam (para os componentes
 * re-lerem via `useDados`). Para não acoplar a camada de dados ao Vue, estes
 * valores/notificações são injetados pelo plugin — em vez de `cliente.ts`
 * chamar `useState` diretamente.
 */

export type ConexaoAtual = {
  pares: { id: string }[]
  online: boolean
  codigoPartilha: string
}

let lerConexao: () => ConexaoAtual = () => ({ pares: [], online: true, codigoPartilha: '' })
let notificarAlteracao: () => void = () => {}

/** Configura o acesso ao estado de conexão (chamado uma vez pelo plugin). */
export function configurarContextoConexao(
  leitor: () => ConexaoAtual,
  notificador: () => void,
): void {
  lerConexao = leitor
  notificarAlteracao = notificador
}

/** Devolve o estado atual da conexão (snapshot). */
export function obterConexao(): ConexaoAtual {
  return lerConexao()
}

/** Notifica que os dados locais mudaram (os componentes re-leem). */
export function notificarDadosAlterados(): void {
  notificarAlteracao()
}
