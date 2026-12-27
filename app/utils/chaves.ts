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
/** Criação de conta a meio (para voltar ao mesmo passo depois de ir ver o email). */
export const CHAVE_REGISTO = 'pm.registo'
/** Última conta com sessão iniciada (para abrir a app offline, só leitura). */
export const CHAVE_CONTA_LOCAL = 'pm.conta'
/** Espaço escolhido neste dispositivo. */
export const CHAVE_ESPACO_LOCAL = 'pm.espaco'
