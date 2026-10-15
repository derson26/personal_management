/** POST /api/recursos/:recurso -> cria e devolve o registo. */
export default defineEventHandler(async (event) => {
  const config = configRecurso(getRouterParam(event, 'recurso') ?? '')
  const corpo = await readBody<Record<string, unknown>>(event)
  return criarRecurso(config, corpo ?? {})
})
