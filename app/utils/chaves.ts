/**
 * Chaves centralizadas de estado partilhado (useState do Nuxt) e de
 * armazenamento local. Centralizar evita typos que só falhariam em runtime e
 * facilita localizar todos os pontos de acesso a cada estado.
 */

// --- Estado partilhado (useState do Nuxt) --------------------------------
export const CHAVE_ONLINE = 'pm.online'
export const CHAVE_CONTA = 'pm.conta'
export const CHAVE_ESPACO = 'pm.espaco'
export const CHAVE_DADOS_VERSAO = 'pm.dados-versao'

// --- Armazenamento local (localStorage) ----------------------------------
export const CHAVE_LINGUA = 'pm.lingua'
/** Nome deste dispositivo (fica associado à sessão no servidor). */
export const CHAVE_DISPOSITIVO_NOME = 'pm.dispositivo.nome'
/** Última conta com sessão iniciada (para abrir a app offline, só leitura). */
export const CHAVE_CONTA_LOCAL = 'pm.conta'
/** Espaço escolhido neste dispositivo. */
export const CHAVE_ESPACO_LOCAL = 'pm.espaco'
