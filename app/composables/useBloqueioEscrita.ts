import { ref } from 'vue'

/**
 * Bloqueio de escrita distribuído (P2P).
 *
 * Quando um dispositivo escreve, sinaliza o par para bloquear as escritas dele
 * até a sincronização terminar. `useSync` regista o canal (enviar + sincronizar);
 * `cliente.ts` usa `bloqueado()` para recusar escritas e envolve as escritas com
 * `executarComBloqueio`.
 *
 * É um bloqueio "soft": só atua quando os dois estão ligados (P2P). A
 * auto-libertação (timeout) e a libertação ao fechar o canal evitam que o par
 * fique preso se a ligação cair a meio.
 */
type Enviar = (mensagem: Record<string, unknown>) => void
type Sincronizar = () => Promise<void>

const DURACAO_BLOQUEIO = 30_000

const parAEscrever = ref(false)
let temporizador: ReturnType<typeof setTimeout> | null = null

let enviar: Enviar | null = null
let sincronizarAposEscrita: Sincronizar | null = null

/** Regista o canal de envio e o gatilho de sincronização (chamado pelo `useSync`). */
export function registarBloqueio(env: Enviar, sinc: Sincronizar): void {
  enviar = env
  sincronizarAposEscrita = sinc
}

/** O par está a escrever agora (bloqueia as escritas locais). */
export function bloqueado(): boolean {
  return parAEscrever.value
}

/** Marca o estado de escrita do par; auto-liberta após o timeout de segurança. */
export function marcarParAEscrever(valor: boolean): void {
  parAEscrever.value = valor
  if (temporizador) clearTimeout(temporizador)
  temporizador = null
  if (valor) {
    temporizador = setTimeout(() => {
      parAEscrever.value = false
    }, DURACAO_BLOQUEIO)
  }
}

/** Executa uma escrita: escreve e dispara a sincronização em segundo plano. */
export async function executarComBloqueio<T>(operacao: () => Promise<T>): Promise<T> {
  enviar?.({ tipo: 'bloqueio-escrita' })
  try {
    const resultado = await operacao()
    // A sincronização é lançada em segundo plano (não bloqueia a escrita): os
    // eventos já ficaram persistidos localmente e o polling volta a tentar.
    void sincronizarAposEscrita?.()
    return resultado
  } finally {
    enviar?.({ tipo: 'desbloqueio-escrita' })
  }
}
