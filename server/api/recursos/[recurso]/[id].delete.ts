/** DELETE /api/recursos/:recurso/:id -> remove (a BD recusa se houver dependências). */
export default defineEventHandler((event) => {
  const config = configRecurso(getRouterParam(event, 'recurso') ?? '')
  return removerRecurso(config, getRouterParam(event, 'id') ?? '')
})
