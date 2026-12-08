/**
 * Recuperação da password por email.
 *
 * 1. `pedirRecuperacao(email)`: se a conta existir, gera um token aleatório
 *    (32 bytes), guarda só o SHA-256 (válido 30 minutos, um só uso) e envia por
 *    email o link `/recuperar?token=…`. A resposta é sempre a mesma, exista ou
 *    não a conta (não revela que emails estão registados).
 * 2. `concluirRecuperacao(token, password)`: valida o token, grava a nova
 *    password, apaga os tokens da conta e **termina todas as sessões**.
 */
import { bd } from './bd'
import { gerarToken, hashPassword, hashToken, normalizarEmail, ehEmailValido, validarPassword } from './contas'
import { enviarEmail } from './email'
import { ErroHttp } from './erros'

/** Validade do link. */
export const VALIDADE_RECUPERACAO_MS = 30 * 60 * 1000
/** Pedidos por conta numa hora (evita encher a caixa de correio de alguém). */
const MAX_PEDIDOS_HORA = 3

export const ERRO_LINK_INVALIDO = 'O link de recuperação é inválido ou expirou. Pede um novo.'

type Lingua = 'pt' | 'en' | 'fr' | 'de'

const TEXTOS: Record<Lingua, { assunto: string; ola: (nome: string) => string; corpo: string; botao: string; fim: string }> = {
  pt: {
    assunto: 'Recuperar a password — Personal Management',
    ola: (n) => `Olá ${n},`,
    corpo: 'Recebemos um pedido para definir uma nova password na tua conta. O link é válido durante 30 minutos e só pode ser usado uma vez.',
    botao: 'Definir nova password',
    fim: 'Se não foste tu, ignora este email: a tua password não muda.',
  },
  en: {
    assunto: 'Reset your password — Personal Management',
    ola: (n) => `Hi ${n},`,
    corpo: 'We received a request to set a new password for your account. The link is valid for 30 minutes and can only be used once.',
    botao: 'Set a new password',
    fim: "If this wasn't you, ignore this email: your password stays the same.",
  },
  fr: {
    assunto: 'Réinitialiser le mot de passe — Personal Management',
    ola: (n) => `Bonjour ${n},`,
    corpo: 'Nous avons reçu une demande pour définir un nouveau mot de passe sur ton compte. Le lien est valable 30 minutes et ne peut être utilisé qu’une fois.',
    botao: 'Définir un nouveau mot de passe',
    fim: 'Si ce n’était pas toi, ignore cet email : ton mot de passe ne change pas.',
  },
  de: {
    assunto: 'Passwort zurücksetzen — Personal Management',
    ola: (n) => `Hallo ${n},`,
    corpo: 'Wir haben eine Anfrage erhalten, ein neues Passwort für dein Konto festzulegen. Der Link ist 30 Minuten gültig und kann nur einmal verwendet werden.',
    botao: 'Neues Passwort festlegen',
    fim: 'Wenn du das nicht warst, ignoriere diese E-Mail: dein Passwort bleibt unverändert.',
  },
}

const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function emailDeRecuperacao(nome: string, link: string, lingua: unknown) {
  const tx = TEXTOS[(['pt', 'en', 'fr', 'de'] as const).find((l) => l === lingua) ?? 'pt']
  const texto = `${tx.ola(nome)}\n\n${tx.corpo}\n\n${tx.botao}: ${link}\n\n${tx.fim}\n`
  const html = `<div style="font-family:Arial,sans-serif;max-width:32rem;color:#1e293b">
<p>${escapar(tx.ola(nome))}</p>
<p>${escapar(tx.corpo)}</p>
<p><a href="${escapar(link)}" style="display:inline-block;padding:10px 16px;background:#4f46e5;color:#fff;border-radius:8px;text-decoration:none">${escapar(tx.botao)}</a></p>
<p style="font-size:12px;color:#64748b">${escapar(link)}</p>
<p style="font-size:12px;color:#64748b">${escapar(tx.fim)}</p>
</div>`
  return { assunto: tx.assunto, texto, html }
}

/**
 * Pede a recuperação. `urlApp`: origem da app (ex.: https://app.exemplo.pt),
 * de `PM_URL_APP` ou do pedido. Nunca revela se o email existe.
 */
export async function pedirRecuperacao(emailBruto: unknown, urlApp: string, lingua?: unknown): Promise<void> {
  const email = normalizarEmail(emailBruto)
  if (!ehEmailValido(email)) throw new ErroHttp(400, 'Email inválido.')
  const db = await bd()
  const { rows } = await db.consulta('SELECT id, nome FROM utilizadores WHERE email = $1', [email])
  const utilizador = rows[0]
  if (!utilizador) return
  const id = Number(utilizador.id)
  const { rows: recentes } = await db.consulta(
    `SELECT COUNT(*) AS n FROM recuperacoes_password WHERE id_utilizador = $1 AND criado_em > now() - interval '1 hour'`,
    [id],
  )
  if (Number(recentes[0]?.n ?? 0) >= MAX_PEDIDOS_HORA) return
  const token = gerarToken()
  await db.transacao(async (consulta) => {
    // Só o link mais recente funciona (os anteriores expiram já; ficam para contar
    // os pedidos da última hora). Os registos com mais de um dia são apagados.
    await consulta(`DELETE FROM recuperacoes_password WHERE criado_em < now() - interval '1 day'`)
    await consulta(
      'UPDATE recuperacoes_password SET expira_em = now() WHERE id_utilizador = $1 AND usado_em IS NULL AND expira_em > now()',
      [id],
    )
    await consulta('INSERT INTO recuperacoes_password (id_utilizador, token_hash, expira_em) VALUES ($1, $2, $3)', [
      id,
      hashToken(token),
      new Date(Date.now() + VALIDADE_RECUPERACAO_MS),
    ])
  })
  const link = `${urlApp.replace(/\/+$/, '')}/recuperar?token=${token}`
  const conteudo = emailDeRecuperacao(String(utilizador.nome), link, lingua)
  try {
    await enviarEmail({ para: email, ...conteudo })
  } catch (erro) {
    console.error('[email] falhou o envio da recuperação:', (erro as Error).message)
    throw new ErroHttp(502, 'Não foi possível enviar o email. Tenta mais tarde.')
  }
}

/** O token é válido (existe, não foi usado e não expirou)? */
export async function tokenRecuperacaoValido(token: unknown): Promise<boolean> {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return false
  const db = await bd()
  const { rows } = await db.consulta(
    'SELECT 1 FROM recuperacoes_password WHERE token_hash = $1 AND usado_em IS NULL AND expira_em > now()',
    [hashToken(token)],
  )
  return rows.length > 0
}

/** Define a nova password com o token do email e termina todas as sessões da conta. */
export async function concluirRecuperacao(token: unknown, passwordBruta: unknown): Promise<void> {
  const password = validarPassword(passwordBruta)
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw new ErroHttp(400, ERRO_LINK_INVALIDO)
  const hash = await hashPassword(password)
  const db = await bd()
  await db.transacao(async (consulta) => {
    const { rows } = await consulta(
      `UPDATE recuperacoes_password SET usado_em = now()
        WHERE token_hash = $1 AND usado_em IS NULL AND expira_em > now() RETURNING id_utilizador`,
      [hashToken(token)],
    )
    if (!rows[0]) throw new ErroHttp(400, ERRO_LINK_INVALIDO)
    const id = Number(rows[0].id_utilizador)
    await consulta('UPDATE utilizadores SET password_hash = $1, password_temporaria = false WHERE id = $2', [hash, id])
    await consulta('UPDATE recuperacoes_password SET expira_em = now() WHERE id_utilizador = $1 AND usado_em IS NULL', [id])
    await consulta('DELETE FROM sessoes WHERE id_utilizador = $1', [id])
  })
}
