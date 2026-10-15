/** GET /api/recursos/:recurso/:id -> um registo. */
export default defineEventHandler((event) => {
  const config = configRecurso(getRouterParam(event, 'recurso') ?? '')
  return obterRecurso(config, getRouterParam(event, 'id') ?? '')
})
