/** PATCH /api/recursos/:recurso/:id -> atualiza campos enviados. */
export default defineEventHandler(async (event) => {
  const config = configRecurso(getRouterParam(event, 'recurso') ?? '')
  const corpo = await readBody<Record<string, unknown>>(event)
  return atualizarRecurso(config, getRouterParam(event, 'id') ?? '', corpo ?? {})
})
