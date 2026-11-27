/**
 * Versão atual do servidor (para o cliente detetar se está desatualizado).
 *
 * O cliente compara esta versão com a sua (`runtimeConfig.public.appVersion`,
 * embutida no build) para mostrar o aviso de atualização mesmo quando o service
 * worker não deteta a nova versão (ex.: iOS Safari ou SW "preso").
 *
 * `no-store`: nenhuma cache (browser, proxy ou CDN) pode guardar a resposta,
 * senão o cliente continuaria a ver a versão antiga depois de um deploy.
 */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0')
  return { versao: useRuntimeConfig().public.appVersion }
})
