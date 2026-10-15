/** POST /api/seguranca -> define/altera a password. Exige a atual quando já existe. */
export default defineEventHandler(async (event) => {
  const corpo = await readBody<{ password?: string; passwordAtual?: string }>(event)
  const password = String(corpo?.password ?? '')

  if (password.length < 4) {
    throw createError({
      statusCode: 400,
      statusMessage: 'A password deve ter pelo menos 4 caracteres',
      data: { mensagem: 'A password deve ter pelo menos 4 caracteres' },
    })
  }

  const atual = lerPasswordGuardada()
  if (atual && !verificarPassword(String(corpo?.passwordAtual ?? ''), atual)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Password atual incorreta',
      data: { mensagem: 'Password atual incorreta' },
    })
  }

  substituirPassword(gerarHash(password))
  return { ok: true }
})
