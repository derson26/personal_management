/**
 * Partilha de espaços: convites por email e membros.
 *
 * O dono convida um email; quem entrar na app com esse email vê o convite e
 * pode aceitá-lo (passa a ler e a editar o espaço inteiro). Um convite só
 * serve para o email a que foi enviado — reencaminhar o link não dá acesso.
 */
import { bd } from './bd'
import { ehEmailValido, normalizarEmail, type Papel } from './contas'
import { ErroHttp } from './erros'

export const VALIDADE_CONVITE_MS = 14 * 24 * 60 * 60 * 1000

export type Convite = { id: number; email: string; criado_em: string; expira_em: string }
export type ConvitePendente = { id: number; id_espaco: number; espaco: string; convidado_por: string }
export type Membro = { id: number; nome: string; email: string; papel: Papel }

/**
 * SQL: ids das contas que têm acesso a um mesmo espaço que `$1` (dono ou membros).
 * São contactos nas mensagens e nas chamadas enquanto a partilha existir.
 */
export const PARTILHAM_COM = `(SELECT outro.id_utilizador FROM membros eu JOIN membros outro ON outro.id_espaco = eu.id_espaco
  WHERE eu.id_utilizador = $1 AND outro.id_utilizador <> $1)`

function iso(valor: unknown): string {
  return valor instanceof Date ? valor.toISOString() : String(valor ?? '')
}

export async function criarConvite(idEspaco: number, criadoPor: number, emailBruto: unknown): Promise<Convite> {
  const email = normalizarEmail(emailBruto)
  if (!ehEmailValido(email)) throw new ErroHttp(400, 'Email inválido.')
  const db = await bd()
  const { rows: membro } = await db.consulta(
    `SELECT 1 FROM membros m JOIN utilizadores u ON u.id = m.id_utilizador WHERE m.id_espaco = $1 AND u.email = $2`,
    [idEspaco, email],
  )
  if (membro.length) throw new ErroHttp(409, 'Essa pessoa já faz parte do espaço.')
  // Um convite por email e espaço: renova o anterior, se existir.
  await db.consulta('DELETE FROM convites WHERE id_espaco = $1 AND email = $2', [idEspaco, email])
  const { rows } = await db.consulta(
    'INSERT INTO convites (id_espaco, email, criado_por, expira_em) VALUES ($1, $2, $3, $4) RETURNING id, email, criado_em, expira_em',
    [idEspaco, email, criadoPor, new Date(Date.now() + VALIDADE_CONVITE_MS)],
  )
  const l = rows[0]!
  return { id: Number(l.id), email: String(l.email), criado_em: iso(l.criado_em), expira_em: iso(l.expira_em) }
}

export async function listarConvites(idEspaco: number): Promise<Convite[]> {
  const db = await bd()
  const { rows } = await db.consulta(
    'SELECT id, email, criado_em, expira_em FROM convites WHERE id_espaco = $1 AND expira_em > now() ORDER BY criado_em DESC',
    [idEspaco],
  )
  return rows.map((l) => ({ id: Number(l.id), email: String(l.email), criado_em: iso(l.criado_em), expira_em: iso(l.expira_em) }))
}

export async function cancelarConvite(idEspaco: number, idConvite: number): Promise<void> {
  const db = await bd()
  await db.consulta('DELETE FROM convites WHERE id = $1 AND id_espaco = $2', [idConvite, idEspaco])
}

/** Convites ainda válidos para o email do utilizador. */
export async function convitesPendentes(email: string): Promise<ConvitePendente[]> {
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT c.id, c.id_espaco, e.nome AS espaco, COALESCE(u.nome, '') AS convidado_por
       FROM convites c JOIN espacos e ON e.id = c.id_espaco LEFT JOIN utilizadores u ON u.id = c.criado_por
      WHERE c.email = $1 AND c.expira_em > now() ORDER BY c.criado_em DESC`,
    [normalizarEmail(email)],
  )
  return rows.map((l) => ({
    id: Number(l.id),
    id_espaco: Number(l.id_espaco),
    espaco: String(l.espaco),
    convidado_por: String(l.convidado_por),
  }))
}

async function conviteDoUtilizador(idConvite: number, email: string): Promise<{ id_espaco: number }> {
  const db = await bd()
  const { rows } = await db.consulta(
    'SELECT id_espaco FROM convites WHERE id = $1 AND email = $2 AND expira_em > now()',
    [idConvite, normalizarEmail(email)],
  )
  if (!rows[0]) throw new ErroHttp(404, 'Convite inválido ou expirado.')
  return { id_espaco: Number(rows[0].id_espaco) }
}

/** Aceita o convite: o utilizador passa a membro do espaço. Devolve o id do espaço. */
export async function aceitarConvite(idConvite: number, idUtilizador: number, email: string): Promise<number> {
  const { id_espaco } = await conviteDoUtilizador(idConvite, email)
  const db = await bd()
  await db.transacao(async (consulta) => {
    await consulta(
      "INSERT INTO membros (id_espaco, id_utilizador, papel) VALUES ($1, $2, 'membro') ON CONFLICT (id_espaco, id_utilizador) DO NOTHING",
      [id_espaco, idUtilizador],
    )
    await consulta('DELETE FROM convites WHERE id = $1', [idConvite])
  })
  return id_espaco
}

export async function recusarConvite(idConvite: number, email: string): Promise<void> {
  await conviteDoUtilizador(idConvite, email)
  const db = await bd()
  await db.consulta('DELETE FROM convites WHERE id = $1', [idConvite])
}

export async function listarMembros(idEspaco: number): Promise<Membro[]> {
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT u.id, u.nome, u.email, m.papel FROM membros m JOIN utilizadores u ON u.id = m.id_utilizador
      WHERE m.id_espaco = $1 ORDER BY m.papel = 'dono' DESC, u.nome`,
    [idEspaco],
  )
  return rows.map((l) => ({ id: Number(l.id), nome: String(l.nome), email: String(l.email), papel: l.papel as Papel }))
}

/** O dono remove um membro (não se pode remover a si próprio). */
export async function removerMembro(idEspaco: number, idUtilizador: number): Promise<void> {
  const db = await bd()
  const { rows } = await db.consulta('SELECT papel FROM membros WHERE id_espaco = $1 AND id_utilizador = $2', [
    idEspaco,
    idUtilizador,
  ])
  if (!rows[0]) throw new ErroHttp(404, 'Membro não encontrado.')
  if (rows[0].papel === 'dono') throw new ErroHttp(400, 'O dono não pode ser removido do espaço.')
  await db.consulta('DELETE FROM membros WHERE id_espaco = $1 AND id_utilizador = $2', [idEspaco, idUtilizador])
}

/** Um membro sai do espaço. O dono não pode sair (o espaço ficaria sem dono). */
export async function sairDoEspaco(idEspaco: number, idUtilizador: number, papel: Papel): Promise<void> {
  if (papel === 'dono') throw new ErroHttp(400, 'O dono não pode sair do próprio espaço.')
  const db = await bd()
  await db.consulta('DELETE FROM membros WHERE id_espaco = $1 AND id_utilizador = $2', [idEspaco, idUtilizador])
}
