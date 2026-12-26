/**
 * Messenger interno: conversas a dois entre contas da app.
 *
 * Regras (sempre verificadas aqui, no servidor):
 * - um **admin** envia a qualquer conta: a uma, a várias ou a todas;
 * - um **user** só envia a admins.
 *
 * Um envio a várias pessoas grava uma mensagem por destinatário (cada um só vê a
 * sua conversa com o admin), ligadas por `id_difusao`.
 *
 * Apagar: `mim` esconde a mensagem só para quem a apaga; `todos` (só quem a
 * enviou) apaga o texto da BD e deixa «Mensagem apagada»; `difusao` faz o mesmo em
 * todas as conversas do envio. Uma mensagem escondida pelos dois sai da BD.
 *
 * O texto é guardado cifrado (`cifra-dados.ts`), como os dados dos espaços.
 */
import { randomUUID } from 'node:crypto'
import { bd, type Linha } from './bd'
import { cifrarDados, contextoMensagem, decifrarDados } from './cifra-dados'
import type { Utilizador } from './contas'
import { ErroHttp } from './erros'

export const MAX_TEXTO_MENSAGEM = 2000
export const MENSAGENS_POR_PAGINA = 50
const MAX_MENSAGENS = 1000
/** Mensagens que um user (não admin) pode enviar por minuto. */
const MAX_POR_MINUTO = 20
/** Linhas por INSERT num envio a muitas pessoas. */
const LOTE = 200

type Eu = Pick<Utilizador, 'id' | 'papel'>
export type Contacto = { id: number; nome: string; admin: boolean; email?: string }
export type Mensagem = {
  id: number
  minha: boolean
  /** Vazio se foi apagada para todos. */
  texto: string
  apagada: boolean
  /** Só para quem enviou: o destinatário já a viu. */
  lida: boolean
  /** Só para quem enviou: a quantas pessoas foi enviada (1 = só a esta). */
  destinatarios: number
  criadaEm: string
}
export type Conversa = { contacto: Contacto; ultima: Mensagem | null; naoLidas: number }

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v ?? ''))
const idValido = (v: unknown): number => {
  const n = Number(v)
  if (!Number.isSafeInteger(n) || n <= 0) throw new ErroHttp(400, 'Conversa não encontrada.')
  return n
}

function paraContacto(l: Linha, eu: Eu): Contacto {
  return {
    id: Number(l.id),
    nome: String(l.nome),
    admin: l.papel === 'admin',
    // Só os admins veem emails (já os veem em /admin).
    ...(eu.papel === 'admin' ? { email: String(l.email) } : {}),
  }
}

function paraMensagem(l: Linha, eu: Eu): Mensagem {
  const minha = Number(l.id_remetente) === eu.id
  const apagada = l.texto == null
  return {
    id: Number(l.id),
    minha,
    apagada,
    texto: apagada
      ? ''
      : Buffer.from(
          decifrarDados(
            new Uint8Array(l.texto as Uint8Array),
            contextoMensagem(Number(l.id_remetente), Number(l.id_destinatario)),
          ),
        ).toString('utf8'),
    lida: minha && l.lida_em != null,
    destinatarios: minha ? Number(l.destinatarios ?? 1) : 1,
    criadaEm: iso(l.criada_em),
  }
}

/** Mensagens que `$1` ainda vê (não as apagou para si). */
const VISIVEL = '((id_remetente = $1 AND NOT oculta_remetente) OR (id_destinatario = $1 AND NOT oculta_destinatario))'
const NAO_LIDA = 'id_destinatario = $1 AND lida_em IS NULL AND texto IS NOT NULL AND NOT oculta_destinatario'

export async function contarNaoLidas(eu: Eu): Promise<number> {
  const db = await bd()
  const { rows } = await db.consulta(`SELECT COUNT(*) AS n FROM mensagens WHERE ${NAO_LIDA}`, [eu.id])
  return Number(rows[0]?.n ?? 0)
}

/** Contas a quem um admin pode escrever: todas menos a dele. */
export async function listarContactos(eu: Eu): Promise<Contacto[]> {
  if (eu.papel !== 'admin') throw new ErroHttp(403, 'Só um admin pode fazer isto.')
  const db = await bd()
  const { rows } = await db.consulta(
    'SELECT id, nome, email, papel FROM utilizadores WHERE id <> $1 ORDER BY lower(nome), email',
    [eu.id],
  )
  return rows.map((l) => paraContacto(l, eu))
}

/**
 * Conversas da conta, a mais recente primeiro. Um user vê sempre todos os admins,
 * mesmo sem mensagens, para poder começar a conversa.
 */
export async function listarConversas(eu: Eu): Promise<Conversa[]> {
  const db = await bd()
  const { rows } = await db.consulta(
    `WITH ultimas AS (
       SELECT DISTINCT ON (outro) * FROM (
         SELECT m.*, CASE WHEN id_remetente = $1 THEN id_destinatario ELSE id_remetente END AS outro
           FROM mensagens m WHERE ${VISIVEL}
       ) v ORDER BY outro, id DESC
     ), por_ler AS (
       SELECT id_remetente AS outro, COUNT(*) AS n FROM mensagens WHERE ${NAO_LIDA} GROUP BY id_remetente
     )
     SELECT c.id AS id_contacto, c.nome, c.email, c.papel, u.id, u.id_remetente, u.id_destinatario,
            u.texto, u.lida_em, u.criada_em, COALESCE(p.n, 0) AS nao_lidas
       FROM utilizadores c
       LEFT JOIN ultimas u ON u.outro = c.id
       LEFT JOIN por_ler p ON p.outro = c.id
      WHERE c.id <> $1 AND (u.id IS NOT NULL OR ($2 AND c.papel = 'admin'))
      ORDER BY u.id DESC NULLS LAST, lower(c.nome), c.id`,
    [eu.id, eu.papel !== 'admin'],
  )
  return rows.map((l) => ({
    contacto: paraContacto({ ...l, id: l.id_contacto }, eu),
    ultima: l.id == null ? null : paraMensagem(l, eu),
    naoLidas: Number(l.nao_lidas ?? 0),
  }))
}

/** As `limite` mensagens mais recentes com `idContacto`, da mais antiga para a mais recente. */
export async function lerConversa(
  eu: Eu,
  idContacto: unknown,
  limitePedido?: unknown,
): Promise<{ contacto: Contacto; podeEnviar: boolean; mensagens: Mensagem[]; haMais: boolean }> {
  const outro = idValido(idContacto)
  const limite = Math.min(Math.max(Math.trunc(Number(limitePedido)) || MENSAGENS_POR_PAGINA, 1), MAX_MENSAGENS)
  const db = await bd()
  const { rows: contas } = await db.consulta('SELECT id, nome, email, papel FROM utilizadores WHERE id = $1', [outro])
  const conta = contas[0]
  const podeEnviar = !!conta && outro !== eu.id && (eu.papel === 'admin' || conta.papel === 'admin')
  const { rows } = await db.consulta(
    `SELECT m.*, (SELECT COUNT(*) FROM mensagens d WHERE d.id_difusao = m.id_difusao) AS difundidas
       FROM mensagens m
      WHERE ${VISIVEL}
        AND ((id_remetente = $1 AND id_destinatario = $2) OR (id_remetente = $2 AND id_destinatario = $1))
      ORDER BY id DESC LIMIT $3`,
    [eu.id, outro, limite + 1],
  )
  // Um user não fica a saber que contas existem: só abre as conversas que são suas.
  if (!conta || (!podeEnviar && !rows.length)) throw new ErroHttp(404, 'Conversa não encontrada.')
  return {
    contacto: paraContacto(conta, eu),
    podeEnviar,
    haMais: rows.length > limite && limite < MAX_MENSAGENS,
    mensagens: rows
      .slice(0, limite)
      .reverse()
      .map((l) => paraMensagem({ ...l, destinatarios: l.id_difusao ? l.difundidas : 1 }, eu)),
  }
}

/** Marca como lidas as mensagens recebidas de `idContacto` até à `ate` (a última que apareceu no ecrã). */
export async function marcarLidas(eu: Eu, idContacto: unknown, ate: unknown): Promise<void> {
  const db = await bd()
  await db.consulta(
    `UPDATE mensagens SET lida_em = now()
      WHERE id_destinatario = $1 AND id_remetente = $2 AND id <= $3 AND lida_em IS NULL`,
    [eu.id, idValido(idContacto), idValido(ate)],
  )
}

/** Envia `texto` a `para`: `'todos'` (só admin) ou uma lista de ids. Devolve a quantas contas. */
export async function enviarMensagem(eu: Eu, para: unknown, textoBruto: unknown): Promise<{ enviadas: number }> {
  const texto = typeof textoBruto === 'string' ? textoBruto.trim() : ''
  if (!texto) throw new ErroHttp(400, 'Escreve a mensagem.')
  if (texto.length > MAX_TEXTO_MENSAGEM) throw new ErroHttp(400, 'A mensagem é demasiado comprida.')
  const admin = eu.papel === 'admin'
  if (para === 'todos' && !admin) throw new ErroHttp(403, 'Só podes enviar mensagens ao administrador.')
  const ids = para === 'todos' ? [] : [...new Set((Array.isArray(para) ? para : [para]).map(Number))]
  if (para !== 'todos' && (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0 || id === eu.id))) {
    throw new ErroHttp(400, 'Escolhe a quem enviar a mensagem.')
  }

  const db = await bd()
  return db.transacao(async (consulta) => {
    const { rows } =
      para === 'todos'
        ? await consulta('SELECT id, papel FROM utilizadores WHERE id <> $1 ORDER BY id', [eu.id])
        : await consulta('SELECT id, papel FROM utilizadores WHERE id = ANY($1::bigint[]) ORDER BY id', [ids])
    if (!rows.length || (para !== 'todos' && rows.length !== ids.length)) {
      throw new ErroHttp(400, 'Escolhe a quem enviar a mensagem.')
    }
    if (!admin) {
      if (rows.some((l) => l.papel !== 'admin')) throw new ErroHttp(403, 'Só podes enviar mensagens ao administrador.')
      const { rows: recentes } = await consulta(
        `SELECT COUNT(*) AS n FROM mensagens WHERE id_remetente = $1 AND criada_em > now() - interval '1 minute'`,
        [eu.id],
      )
      if (Number(recentes[0]?.n ?? 0) + rows.length > MAX_POR_MINUTO) {
        throw new ErroHttp(429, 'Estás a enviar mensagens demasiado depressa. Espera um pouco.')
      }
    }
    const difusao = rows.length > 1 ? randomUUID() : null
    const bytes = new Uint8Array(Buffer.from(texto, 'utf8'))
    for (let i = 0; i < rows.length; i += LOTE) {
      const lote = rows.slice(i, i + LOTE).map((l) => Number(l.id))
      await consulta(
        `INSERT INTO mensagens (id_remetente, id_difusao, id_destinatario, texto)
         VALUES ${lote.map((_, n) => `($1, $2, $${n * 2 + 3}, $${n * 2 + 4})`).join(', ')}`,
        [eu.id, difusao, ...lote.flatMap((id) => [id, cifrarDados(bytes, contextoMensagem(eu.id, id))])],
      )
    }
    return { enviadas: rows.length }
  })
}

/** Apaga uma mensagem: `mim`, `todos` ou `difusao` (ver o topo do ficheiro). */
export async function apagarMensagem(eu: Eu, idMensagem: unknown, modo: unknown): Promise<void> {
  if (modo !== 'mim' && modo !== 'todos' && modo !== 'difusao') throw new ErroHttp(400, 'Escolhe como apagar a mensagem.')
  const id = Number(idMensagem)
  if (!Number.isSafeInteger(id) || id <= 0) throw new ErroHttp(404, 'Mensagem não encontrada.')
  const db = await bd()
  await db.transacao(async (consulta) => {
    const { rows } = await consulta(`SELECT * FROM mensagens WHERE id = $2 AND ${VISIVEL} FOR UPDATE`, [eu.id, id])
    const m = rows[0]
    if (!m) throw new ErroHttp(404, 'Mensagem não encontrada.')
    const minha = Number(m.id_remetente) === eu.id
    if (modo === 'mim') {
      const [minhaColuna, outraColuna] = minha
        ? ['oculta_remetente', 'oculta_destinatario']
        : ['oculta_destinatario', 'oculta_remetente']
      if (m[outraColuna] === true) await consulta('DELETE FROM mensagens WHERE id = $1', [id])
      else await consulta(`UPDATE mensagens SET ${minhaColuna} = true WHERE id = $1`, [id])
      return
    }
    if (!minha) throw new ErroHttp(403, 'Só quem enviou a mensagem a pode apagar para todos.')
    if (modo === 'difusao' && m.id_difusao) {
      await consulta('UPDATE mensagens SET texto = NULL WHERE id_difusao = $1 AND id_remetente = $2', [m.id_difusao, eu.id])
    } else {
      await consulta('UPDATE mensagens SET texto = NULL WHERE id = $1', [id])
    }
  })
}
