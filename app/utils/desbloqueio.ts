import { estado, bloquear as bloquearBase } from '~/db/cliente'
import { CHAVE_DESBLOQUEADO } from './chaves'

/**
 * Estado de desbloqueio da sessão do browser. A password deixa de ser um mero
 * hash no servidor: agora protege a base de dados local com encriptação, e
 * "desbloquear" deriva a chave e desencripta a BD.
 */

export const CHAVE_DESBLOQUEIO = CHAVE_DESBLOQUEADO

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
 * Bloqueia a app: limpa a sessão e remove a chave da memória do worker.
 * O próximo acesso exige desbloquear (introduzir o PIN).
 */
export async function bloquearAgora(): Promise<void> {
  bloquearSessao()
  await bloquearBase()
}

/**
 * Ação de "Bloquear" acessível pelo menu e pelo atalho de teclado: bloqueia (se
 * existir PIN) e vai para /entrar; sem PIN, encaminha para /seguranca (definir).
 */
export async function bloquearApp(): Promise<void> {
  const definida = await existePassword()
  if (definida) {
    await bloquearAgora()
    await navigateTo('/entrar')
  } else {
    await navigateTo('/seguranca')
  }
}

/**
 * Já existe password definida (a BD está encriptada)? O resultado fica em cache
 * para o middleware não repetir o pedido em cada navegação (invalidar com
 * `esquecerEstadoPassword`).
 */
export function existePassword(): Promise<boolean> {
  if (import.meta.server) return Promise.resolve(false)
  estadoEmCache ??= estado()
    .then((e) => e.encriptada)
    .catch(() => false)
  return estadoEmCache
}

export function esquecerEstadoPassword(): void {
  estadoEmCache = null
}

/**
 * Estado real do worker: a base está bloqueada (encriptada e ainda por desbloquear)?
 * Ao contrário da flag de sessão, isto sobrevive ao reload/deploy: depois de o
 * worker ser recriado, a chave (que vive só em memória) desaparece e a base fica
 * efetivamente bloqueada até o PIN voltar a ser introduzido.
 */
export async function baseBloqueada(): Promise<boolean> {
  if (import.meta.server) return false
  try {
    return (await estado()).bloqueada
  } catch {
    return false
  }
}

/**
 * Verdadeiro se a base local está acessível para operações (o worker tem a BD
 * carregada/desbloqueada). Usado para não tentar sincronizar com a BD bloqueada.
 */
export async function baseAcessivel(): Promise<boolean> {
  return !(await baseBloqueada())
}
