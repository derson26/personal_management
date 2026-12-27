/**
 * Nova password com a sessão iniciada, sem a password atual (quem está sempre
 * autenticado e já não se lembra dela).
 *
 * 1. `pedirCodigoPassword(id)`: envia para o email da conta um **código de 6
 *    dígitos** (válido 15 minutos, um só uso; só o mais recente funciona; no
 *    máximo 3 por hora). Na BD fica só o hash.
 * 2. `confirmarCodigoPassword(id, codigo, nova, sessao)`: com o código certo grava
 *    a nova password e termina as **outras** sessões (como mudar a password).
 *    Cada código aceita no máximo 5 tentativas erradas; depois é preciso pedir
 *    outro.
 */
import { createHash, randomInt } from 'node:crypto'
import { bd } from './bd'
import { hashPassword, validarPassword } from './contas'
import { enviarEmail } from './email'
import { ErroHttp } from './erros'

export const VALIDADE_CODIGO_MS = 15 * 60 * 1000
export const MAX_TENTATIVAS_CODIGO = 5
const MAX_CODIGOS_HORA = 3

export const ERRO_CODIGO_INVALIDO = 'O código é inválido ou expirou. Pede um novo.'
export const ERRO_CODIGO_ERRADO = 'Código errado.'
export const ERRO_CODIGOS_A_MAIS = 'Já pediste vários códigos. Tenta daqui a uma hora.'

const hashCodigo = (idUtilizador: number, codigo: string) =>
  createHash('sha256').update(`${idUtilizador}:${codigo}`, 'utf-8').digest('hex')

type Lingua = 'pt' | 'en' | 'fr' | 'de'

const TEXTOS: Record<Lingua, { assunto: string; ola: (nome: string) => string; corpo: string; fim: string }> = {
  pt: {
    assunto: 'Código para a nova password — Personal Management',
    ola: (n) => `Olá ${n},`,
    corpo: 'Usa este código na página Conta para definires uma nova password. É válido durante 15 minutos e só pode ser usado uma vez.',
    fim: 'Se não foste tu, ignora este email: a tua password não muda.',
  },
  en: {
    assunto: 'Code for your new password — Personal Management',
    ola: (n) => `Hi ${n},`,
    corpo: 'Use this code on the Account page to set a new password. It is valid for 15 minutes and can only be used once.',
    fim: "If this wasn't you, ignore this email: your password stays the same.",
  },
  fr: {
    assunto: 'Code pour le nouveau mot de passe — Personal Management',
    ola: (n) => `Bonjour ${n},`,
    corpo: 'Utilise ce code sur la page Compte pour définir un nouveau mot de passe. Il est valable 15 minutes et ne peut être utilisé qu’une fois.',
    fim: 'Si ce n’était pas toi, ignore cet email : ton mot de passe ne change pas.',
  },
  de: {
    assunto: 'Code für dein neues Passwort — Personal Management',
    ola: (n) => `Hallo ${n},`,
    corpo: 'Gib diesen Code auf der Seite Konto ein, um ein neues Passwort festzulegen. Er ist 15 Minuten gültig und kann nur einmal verwendet werden.',
    fim: 'Wenn du das nicht warst, ignoriere diese E-Mail: dein Passwort bleibt unverändert.',
  },
}

const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

type TextosCodigo = { assunto: string; ola: (nome: string) => string; corpo: string; fim: string }

/** Email com um código em destaque (nova password e criar conta). */
export function montarEmailCodigo(tx: TextosCodigo, nome: string, codigo: string) {
  const texto = `${tx.ola(nome)}\n\n${tx.corpo}\n\n${codigo}\n\n${tx.fim}\n`
  const html = `<div style="font-family:Arial,sans-serif;max-width:32rem;color:#1e293b">
<p>${escapar(tx.ola(nome))}</p>
<p>${escapar(tx.corpo)}</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px;font-family:monospace">${escapar(codigo)}</p>
<p style="font-size:12px;color:#64748b">${escapar(tx.fim)}</p>
</div>`
  return { assunto: tx.assunto, texto, html }
}

export function emailDoCodigo(nome: string, codigo: string, lingua: unknown) {
  return montarEmailCodigo(TEXTOS[(['pt', 'en', 'fr', 'de'] as const).find((l) => l === lingua) ?? 'pt'], nome, codigo)
}

/** Envia o código para o email da conta. */
export async function pedirCodigoPassword(idUtilizador: number, lingua?: unknown): Promise<void> {
  const db = await bd()
  const { rows } = await db.consulta('SELECT email, nome FROM utilizadores WHERE id = $1', [idUtilizador])
  const utilizador = rows[0]
  if (!utilizador) throw new ErroHttp(401, 'Sessão inválida.')
  const { rows: recentes } = await db.consulta(
    `SELECT COUNT(*) AS n FROM codigos_password WHERE id_utilizador = $1 AND criado_em > now() - interval '1 hour'`,
    [idUtilizador],
  )
  if (Number(recentes[0]?.n ?? 0) >= MAX_CODIGOS_HORA) throw new ErroHttp(429, ERRO_CODIGOS_A_MAIS)
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0')
  await db.transacao(async (consulta) => {
    await consulta(`DELETE FROM codigos_password WHERE criado_em < now() - interval '1 day'`)
    // Só o código mais recente funciona.
    await consulta(
      'UPDATE codigos_password SET expira_em = now() WHERE id_utilizador = $1 AND usado_em IS NULL AND expira_em > now()',
      [idUtilizador],
    )
    await consulta('INSERT INTO codigos_password (id_utilizador, codigo_hash, expira_em) VALUES ($1, $2, $3)', [
      idUtilizador,
      hashCodigo(idUtilizador, codigo),
      new Date(Date.now() + VALIDADE_CODIGO_MS),
    ])
  })
  try {
    await enviarEmail({ para: String(utilizador.email), ...emailDoCodigo(String(utilizador.nome), codigo, lingua) })
  } catch (erro) {
    console.error('[email] falhou o envio do código da password:', (erro as Error).message)
    throw new ErroHttp(502, 'Não foi possível enviar o email. Tenta mais tarde.')
  }
}

/** Confirma o código e grava a nova password; termina as outras sessões. */
export async function confirmarCodigoPassword(
  idUtilizador: number,
  codigoBruto: unknown,
  novaBruta: unknown,
  manterSessao: number,
): Promise<void> {
  const nova = validarPassword(novaBruta)
  const codigo = typeof codigoBruto === 'string' ? codigoBruto.replace(/\s+/g, '') : ''
  if (!/^\d{6}$/.test(codigo)) throw new ErroHttp(400, ERRO_CODIGO_ERRADO)
  const hash = await hashPassword(nova)
  const db = await bd()
  const resultado = await db.transacao(async (consulta) => {
    const { rows } = await consulta(
      `SELECT id, codigo_hash, tentativas FROM codigos_password
        WHERE id_utilizador = $1 AND usado_em IS NULL AND expira_em > now()
        ORDER BY criado_em DESC LIMIT 1 FOR UPDATE`,
      [idUtilizador],
    )
    const linha = rows[0]
    if (!linha || Number(linha.tentativas) >= MAX_TENTATIVAS_CODIGO) return 'invalido' as const
    if (linha.codigo_hash !== hashCodigo(idUtilizador, codigo)) {
      // Conta a tentativa; à 5.ª errada o código deixa de servir.
      await consulta(
        `UPDATE codigos_password SET tentativas = tentativas + 1,
           expira_em = CASE WHEN tentativas + 1 >= $2 THEN now() ELSE expira_em END
         WHERE id = $1`,
        [linha.id, MAX_TENTATIVAS_CODIGO],
      )
      return Number(linha.tentativas) + 1 >= MAX_TENTATIVAS_CODIGO ? ('invalido' as const) : ('errado' as const)
    }
    await consulta('UPDATE codigos_password SET usado_em = now() WHERE id = $1', [linha.id])
    await consulta('UPDATE utilizadores SET password_hash = $1, password_temporaria = false WHERE id = $2', [
      hash,
      idUtilizador,
    ])
    await consulta('DELETE FROM sessoes WHERE id_utilizador = $1 AND id <> $2', [idUtilizador, manterSessao])
    return 'ok' as const
  })
  if (resultado === 'invalido') throw new ErroHttp(400, ERRO_CODIGO_INVALIDO)
  if (resultado === 'errado') throw new ErroHttp(400, ERRO_CODIGO_ERRADO)
}
