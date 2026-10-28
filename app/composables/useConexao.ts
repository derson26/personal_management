/**
 * Identidade/emparelhamento de dispositivos para sincronização.
 *
 * O código (ID) do dispositivo é guardado no `localStorage` (a identidade do
 * próprio dispositivo); os emparelhamentos vivem no servidor (ficheiro JSON).
 */

export type DispositivoConexao = {
  id: string
  nome: string
  criado_em: string
  chave_publica?: string
  /** Última vez que o dispositivo foi visto online (heartbeat de presença). */
  visto_em?: string
}

export type EstadoConexao = {
  dispositivo: DispositivoConexao | null
  pares: DispositivoConexao[]
}

const CHAVE_ID = 'pm.dispositivo'

/** Janela (ms) em que um dispositivo é considerado online desde o último heartbeat. */
export const LIMIAR_PRESENCA_MS = 15_000

/** Verdadeiro se o dispositivo fez heartbeat há pouco tempo (está online). */
export function estaOnline(par: DispositivoConexao): boolean {
  if (!par.visto_em) return false
  const visto = Date.parse(par.visto_em)
  return Number.isFinite(visto) && Date.now() - visto <= LIMIAR_PRESENCA_MS
}

function obterIdLocal(): string | null {
  if (typeof localStorage === 'undefined') return null
  return localStorage.getItem(CHAVE_ID)
}

function guardarIdLocal(id: string): void {
  localStorage.setItem(CHAVE_ID, id)
}

/** Devolve o dispositivo deste browser, registando-o no servidor se for novo. */
export async function obterOuRegistarDispositivo(nome: string): Promise<DispositivoConexao> {
  let dispositivo: DispositivoConexao | null = null
  const existente = obterIdLocal()
  if (existente) {
    const estado = await obterEstado(existente)
    dispositivo = estado.dispositivo
  }

  if (!dispositivo) {
    dispositivo = await $fetch<DispositivoConexao>('/api/conexao/registar', {
      method: 'POST',
      body: { nome },
    })
    guardarIdLocal(dispositivo.id)
  }

  return dispositivo
}

export async function obterEstado(id: string): Promise<EstadoConexao> {
  return $fetch<EstadoConexao>('/api/conexao/estado', { query: { id } })
}

/** Atualiza o nome legível deste dispositivo no servidor. */
export async function guardarNome(id: string, nome: string): Promise<void> {
  await $fetch('/api/conexao/nome', { method: 'POST', body: { id, nome } })
}

/** Envia um heartbeat de presença ao servidor (marca este dispositivo como online). */
export async function marcarPresenca(id: string): Promise<void> {
  await $fetch('/api/conexao/presenca', { method: 'POST', body: { id } })
}

/** Emparelha este dispositivo (`id`) com o dispositivo do código indicado. */
export async function emparelharCom(id: string, codigo: string): Promise<DispositivoConexao> {
  const resposta = await $fetch<{ par: DispositivoConexao }>('/api/conexao/emparelhar', {
    method: 'POST',
    body: { id, codigo },
  })
  return resposta.par
}

/** Remove o emparelhamento com o dispositivo indicado (deixa de partilhar dados). */
export async function desemparelharDe(id: string, codigo: string): Promise<void> {
  await $fetch('/api/conexao/desemparelhar', { method: 'POST', body: { id, codigo } })
}
