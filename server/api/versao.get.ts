/**
 * Versão atual do servidor (para o cliente detetar se está desatualizado).
 *
 * O cliente compara esta versão com a sua (`runtimeConfig.public.appVersion`,
 * embutida no build) para mostrar o aviso de atualização mesmo quando o service
 * worker não deteta a nova versão (ex.: iOS Safari ou SW "preso").
 */
export default defineEventHandler(() => {
  return { versao: useRuntimeConfig().public.appVersion }
})
