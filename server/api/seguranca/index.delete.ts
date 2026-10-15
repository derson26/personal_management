/** DELETE /api/seguranca -> remove a password (exige a atual). */
export default defineEventHandler(async (event) => {
  const corpo = await readBody<{ passwordAtual?: string }>(event)
  const atual = lerPasswordGuardada()

  if (atual && !verificarPassword(String(corpo?.passwordAtual ?? ''), atual)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Password atual incorreta',
      data: { mensagem: 'Password atual incorreta' },
    })
  }

  useDatabase().prepare('DELETE FROM Seguranca').run()
  return { ok: true }
})
