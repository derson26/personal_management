/**
 * Tipos e regras partilhados pelos armazenamentos de dispositivos (JSON e
 * Postgres). Módulo à parte para não haver importações circulares.
 */

export type Dispositivo = {
  id: string
  nome: string
  criado_em: string
  visto_em?: string
  browser?: string
  pais?: string
  /** Chave pública RSA (SPKI, base64) para partilha automática da chave de sincronização. */
  chave_publica?: string
  /** Chave de sincronização cifrada com a chave pública deste dispositivo (relay). */
  chave_sync_cifrada?: string
}

/** O IP é usado só para obter o país no momento do pedido — nunca é guardado. */
export type MetaDispositivo = { browser?: string; pais?: string }

/** Registo guardado no servidor: inclui o hash do token (nunca devolvido ao cliente). */
export type DispositivoGuardado = Dispositivo & { token_hash?: string; ip?: string }

/** Erro com código HTTP (os handlers traduzem-no em `createError`). */
export class ErroConexao extends Error {
  constructor(
    public statusCode: number,
    mensagem: string,
  ) {
    super(mensagem)
  }
}

/** Resultado da verificação do token de um dispositivo. */
export type ResultadoToken = 'ok' | 'inexistente' | 'invalido'

/** Pedidos de re-emparelhamento ficam pendentes no máximo 30 dias. */
export const VALIDADE_PEDIDO_MS = 30 * 24 * 60 * 60 * 1000

/** Remove os campos privados (hash do token, IP legado) antes de devolver ao cliente. */
export function publico(d: DispositivoGuardado): Dispositivo {
  const { token_hash: _token, ip: _ip, ...resto } = d
  return resto
}

/** Vista de um par para outro dispositivo: sem a chave cifrada que só ao próprio interessa. */
export function vistaDePar(d: DispositivoGuardado): Dispositivo {
  const { chave_sync_cifrada: _chave, ...resto } = publico(d)
  return resto
}

