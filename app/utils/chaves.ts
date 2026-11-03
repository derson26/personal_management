/**
 * Chaves centralizadas de estado partilhado (useState do Nuxt) e de
 * armazenamento local/sessão. Centralizar evita typos que só falhariam em
 * runtime e facilita localizar todos os pontos de acesso a cada estado.
 */

// --- Estado partilhado (useState do Nuxt) --------------------------------
export const CHAVE_ONLINE = 'pm.online'
export const CHAVE_PARES = 'pm.pares'
export const CHAVE_DISPOSITIVO_ATUAL = 'pm.dispositivo-atual'
export const CHAVE_CODIGO_PARTILHA = 'pm.codigo-partilha'
export const CHAVE_DADOS_VERSAO = 'pm.dados-versao'
export const CHAVE_AVISO_SINCRONIZACAO = 'pm.aviso-sincronizacao'

// --- Armazenamento local (localStorage) ----------------------------------
export const CHAVE_LINGUA = 'pm.lingua'
export const CHAVE_DISPOSITIVO = 'pm.dispositivo'
export const CHAVE_DISPOSITIVO_NOME = 'pm.dispositivo.nome'
export const CHAVE_DISPOSITIVO_PARES = 'pm.dispositivo.pares'
/** Token secreto do dispositivo (só o hash vai para o servidor). */
export const CHAVE_DISPOSITIVO_TOKEN = 'pm.dispositivo.token'
/** Chaves públicas dos pares fixadas no primeiro contacto (id -> SPKI base64). */
export const CHAVE_DISPOSITIVO_CHAVES_FIXADAS = 'pm.dispositivo.chaves-fixadas'
export const CHAVE_BASE = 'pm.base'
export const CHAVE_SYNC_VERSAO = 'pm.sync.versao'
export const CHAVE_SYNC_EPOCH = 'pm.sync.epoch'

// --- Armazenamento de sessão (sessionStorage) ----------------------------
export const CHAVE_DESBLOQUEADO = 'pm.desbloqueado'
