/**
 * Criar conta em três passos, com o email confirmado por um código:
 *
 * 1. `pedirCodigoRegisto`: com o nome, o apelido e o email envia um **código de 6
 *    dígitos** (válido 15 minutos, no máximo 3 por email por hora) e devolve o
 *    `pedido`, um token que identifica este registo no browser que o começou.
 * 2. `confirmarCodigoRegisto`: o código certo marca o pedido como confirmado
 *    (no máximo 5 tentativas erradas).
 * 3. `concluirRegisto`: só com o pedido confirmado (até 30 minutos depois) é que a
 *    password é aceite e a conta criada, com o nome e o email do pedido.
 *
 * Na BD (`registos_pendentes`) ficam só os hashes do pedido e do código.
 */
import { createHash, randomInt } from 'node:crypto'
import { bd } from './bd'
import {
  ERRO_CODIGO_ERRADO,
  ERRO_CODIGO_INVALIDO,
  ERRO_CODIGOS_A_MAIS,
  MAX_TENTATIVAS_CODIGO,
  VALIDADE_CODIGO_MS,
  montarEmailCodigo,
} from './codigo-password'
import { ehEmailValido, gerarToken, hashToken, normalizarEmail, registarUtilizador, validarPassword, type Utilizador } from './contas'
import { enviarEmail } from './email'
import { ErroHttp } from './erros'

const VALIDADE_CONFIRMADO_MS = 30 * 60 * 1000
const MAX_CODIGOS_HORA = 3
const NOME_MAX = 60

export const ERRO_REGISTO_EXPIRADO = 'A confirmação do email expirou. Começa de novo.'

const hashCodigo = (pedido: string, codigo: string) =>
  createHash('sha256').update(`${pedido}:${codigo}`, 'utf-8').digest('hex')

const limpar = (texto: unknown) => (typeof texto === 'string' ? texto.trim().replace(/\s+/g, ' ') : '')

const TEXTOS = {
  pt: {
    assunto: 'Código para criares a tua conta — Personal Management',
    ola: (n: string) => `Olá ${n},`,
    corpo: 'Usa este código para confirmares o teu email e acabares de criar a conta. É válido durante 15 minutos.',
    fim: 'Se não foste tu, ignora este email: nenhuma conta é criada.',
  },
  en: {
    assunto: 'Code to create your account — Personal Management',
    ola: (n: string) => `Hi ${n},`,
    corpo: 'Use this code to confirm your email and finish creating your account. It is valid for 15 minutes.',
    fim: 'If this was not you, ignore this email: no account is created.',
  },
  fr: {
    assunto: 'Code pour créer ton compte — Personal Management',
    ola: (n: string) => `Bonjour ${n},`,
    corpo: 'Utilise ce code pour confirmer ton email et terminer la création de ton compte. Il est valable 15 minutes.',
    fim: 'Si ce n’était pas toi, ignore cet email : aucun compte n’est créé.',
  },
  de: {
    assunto: 'Code zum Erstellen deines Kontos — Personal Management',
    ola: (n: string) => `Hallo ${n},`,
    corpo: 'Bestätige mit diesem Code deine E-Mail und schließe die Kontoerstellung ab. Er ist 15 Minuten gültig.',
    fim: 'Wenn du das nicht warst, ignoriere diese E-Mail: Es wird kein Konto erstellt.',
  },
}

export function emailDoRegisto(nome: string, codigo: string, lingua: unknown) {
  return montarEmailCodigo(TEXTOS[(['pt', 'en', 'fr', 'de'] as const).find((l) => l === lingua) ?? 'pt'], nome, codigo)
}

/** Passo 1: envia o código. O `codigo` devolvido nunca pode sair do servidor em produção. */
export async function pedirCodigoRegisto(
  dados: { nome?: unknown; apelido?: unknown; email?: unknown },
  lingua?: unknown,
): Promise<{ pedido: string; codigo: string }> {
  const nome = limpar(dados.nome)
  const apelido = limpar(dados.apelido)
  const email = normalizarEmail(dados.email)
  if (!nome) throw new ErroHttp(400, 'Indica o nome.')
  if (!apelido) throw new ErroHttp(400, 'Indica o apelido.')
  if (!ehEmailValido(email)) throw new ErroHttp(400, 'Email inválido.')
  const db = await bd()
  const { rows: existentes } = await db.consulta('SELECT 1 FROM utilizadores WHERE email = $1', [email])
  if (existentes.length) throw new ErroHttp(409, 'Já existe uma conta com este email.')
  await db.consulta(`DELETE FROM registos_pendentes WHERE criado_em < now() - interval '1 day'`)
  const { rows: recentes } = await db.consulta(
    `SELECT COUNT(*) AS n FROM registos_pendentes WHERE email = $1 AND criado_em > now() - interval '1 hour'`,
    [email],
  )
  if (Number(recentes[0]?.n ?? 0) >= MAX_CODIGOS_HORA) throw new ErroHttp(429, ERRO_CODIGOS_A_MAIS)

  const pedido = gerarToken()
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0')
  await db.consulta(
    'INSERT INTO registos_pendentes (pedido_hash, email, nome, codigo_hash, expira_em) VALUES ($1, $2, $3, $4, $5)',
    [
      hashToken(pedido),
      email,
      `${nome} ${apelido}`.slice(0, NOME_MAX),
      hashCodigo(pedido, codigo),
      new Date(Date.now() + VALIDADE_CODIGO_MS),
    ],
  )
  try {
    await enviarEmail({ para: email, ...emailDoRegisto(nome.slice(0, NOME_MAX), codigo, lingua) })
  } catch (erro) {
    console.error('[email] falhou o envio do código de registo:', (erro as Error).message)
    // Um envio falhado não gasta um dos pedidos da hora.
    await db.consulta('DELETE FROM registos_pendentes WHERE pedido_hash = $1', [hashToken(pedido)])
    throw new ErroHttp(502, 'Não foi possível enviar o email. Tenta mais tarde.')
  }
  return { pedido, codigo }
}

/** Passo 2: confirma o email com o código recebido. */
export async function confirmarCodigoRegisto(pedidoBruto: unknown, codigoBruto: unknown): Promise<void> {
  const pedido = typeof pedidoBruto === 'string' ? pedidoBruto : ''
  const codigo = typeof codigoBruto === 'string' ? codigoBruto.replace(/\s+/g, '') : ''
  if (!/^\d{6}$/.test(codigo)) throw new ErroHttp(400, ERRO_CODIGO_ERRADO)
  const db = await bd()
  // O resultado sai da transação antes do erro: lançar lá dentro desfazia a contagem.
  const resultado = await db.transacao(async (consulta) => {
    const { rows } = await consulta(
      `SELECT id, codigo_hash, tentativas FROM registos_pendentes
        WHERE pedido_hash = $1 AND confirmado_em IS NULL AND expira_em > now() FOR UPDATE`,
      [hashToken(pedido)],
    )
    const linha = rows[0]
    if (!linha || Number(linha.tentativas) >= MAX_TENTATIVAS_CODIGO) return 'invalido' as const
    if (linha.codigo_hash !== hashCodigo(pedido, codigo)) {
      await consulta('UPDATE registos_pendentes SET tentativas = tentativas + 1 WHERE id = $1', [linha.id])
      return Number(linha.tentativas) + 1 >= MAX_TENTATIVAS_CODIGO ? ('invalido' as const) : ('errado' as const)
    }
    await consulta('UPDATE registos_pendentes SET confirmado_em = now(), expira_em = $2 WHERE id = $1', [
      linha.id,
      new Date(Date.now() + VALIDADE_CONFIRMADO_MS),
    ])
    return 'ok' as const
  })
  if (resultado === 'invalido') throw new ErroHttp(400, ERRO_CODIGO_INVALIDO)
  if (resultado === 'errado') throw new ErroHttp(400, ERRO_CODIGO_ERRADO)
}

/** Passo 3: com o email confirmado, define a password e cria a conta. */
export async function concluirRegisto(pedidoBruto: unknown, passwordBruta: unknown): Promise<Utilizador> {
  const password = validarPassword(passwordBruta)
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT email, nome FROM registos_pendentes
      WHERE pedido_hash = $1 AND confirmado_em IS NOT NULL AND expira_em > now()`,
    [hashToken(typeof pedidoBruto === 'string' ? pedidoBruto : '')],
  )
  if (!rows[0]) throw new ErroHttp(400, ERRO_REGISTO_EXPIRADO)
  const utilizador = await registarUtilizador(rows[0].email, rows[0].nome, password)
  await db.consulta('DELETE FROM registos_pendentes WHERE email = $1', [utilizador.email])
  return utilizador
}
