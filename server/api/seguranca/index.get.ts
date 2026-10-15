/** GET /api/seguranca -> { definida } (nunca expõe o hash). */
export default defineEventHandler(() => ({
  definida: Boolean(lerPasswordGuardada()),
}))
