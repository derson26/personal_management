/** GET /api/recursos/:recurso -> lista (filtros permitidos por recurso). */
export default defineEventHandler((event) => {
  const config = configRecurso(getRouterParam(event, 'recurso') ?? '')
  return listarRecurso(config, getQuery(event))
})
