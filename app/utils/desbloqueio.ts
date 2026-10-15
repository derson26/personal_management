/** Estado de desbloqueio da sessão do browser (nível de UX, não de segurança real). */

export const CHAVE_DESBLOQUEIO = 'pm.desbloqueado'

let estadoEmCache: Promise<boolean> | null = null

export function estaDesbloqueada(): boolean {
  if (import.meta.server) return false
  return sessionStorage.getItem(CHAVE_DESBLOQUEIO) === 'sim'
}

export function marcarDesbloqueada(): void {
  if (import.meta.server) return
  sessionStorage.setItem(CHAVE_DESBLOQUEIO, 'sim')
}

export function bloquearSessao(): void {
  if (import.meta.server) return
  sessionStorage.removeItem(CHAVE_DESBLOQUEIO)
}

/**
 * Já existe password definida? O resultado fica em cache para o middleware não
 * repetir o pedido em cada navegação (invalidar com `esquecerEstadoPassword`).
 */
export function existePassword(): Promise<boolean> {
  if (import.meta.server) return Promise.resolve(false)
  estadoEmCache ??= $fetch<{ definida: boolean }>('/api/seguranca')
    .then((estado) => estado.definida)
    .catch(() => false)
  return estadoEmCache
}

export function esquecerEstadoPassword(): void {
  estadoEmCache = null
}
