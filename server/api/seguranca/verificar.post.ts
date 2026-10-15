/** POST /api/seguranca/verificar -> { ok } (usado no ecrã de desbloqueio). */
export default defineEventHandler(async (event) => {
  const corpo = await readBody<{ password?: string }>(event)
  const atual = lerPasswordGuardada()

  if (!atual) return { ok: true }
  return { ok: verificarPassword(String(corpo?.password ?? ''), atual) }
})
