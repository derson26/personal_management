/**
 * Administração da app (só para contas com papel `admin`):
 * estatísticas de utilização, lista de contas, papéis e reposição de password.
 *
 * O admin não vê dados financeiros: só emails, nomes, datas e contagens.
 */
import { randomInt } from 'node:crypto'
import { bd } from './bd'
import { hashPassword, type PapelConta } from './contas'
import { ErroHttp } from './erros'

/** Janela para contar um utilizador como "ativo". */
const DIAS_ATIVO = 30

export type ResumoAdmin = {
  utilizadores: number
  admins: number
  /** Contas com sessão usada nos últimos 30 dias. */
  ativos30d: number
  /** Contas com sessão usada nas últimas 24 horas. */
  ativos24h: number
  espacos: number
}

export type UtilizadorAdmin = {
  id: number
  email: string
  nome: string
  papel: PapelConta
  passwordTemporaria: boolean
  criadoEm: string
  ultimoAcesso: string | null
  sessoes: number
}

function iso(valor: unknown): string {
  return valor instanceof Date ? valor.toISOString() : String(valor ?? '')
}

export async function resumoAdmin(): Promise<ResumoAdmin> {
  const db = await bd()
  const { rows } = await db.consulta(`
    SELECT
      (SELECT COUNT(*) FROM utilizadores) AS utilizadores,
      (SELECT COUNT(*) FROM utilizadores WHERE papel = 'admin') AS admins,
      (SELECT COUNT(DISTINCT id_utilizador) FROM sessoes
        WHERE visto_em > now() - interval '${DIAS_ATIVO} days') AS ativos30d,
      (SELECT COUNT(DISTINCT id_utilizador) FROM sessoes
        WHERE visto_em > now() - interval '24 hours') AS ativos24h,
      (SELECT COUNT(*) FROM espacos) AS espacos`)
  const linha = rows[0] ?? {}
  return {
    utilizadores: Number(linha.utilizadores ?? 0),
    admins: Number(linha.admins ?? 0),
    ativos30d: Number(linha.ativos30d ?? 0),
    ativos24h: Number(linha.ativos24h ?? 0),
    espacos: Number(linha.espacos ?? 0),
  }
}

export async function listarUtilizadoresAdmin(): Promise<UtilizadorAdmin[]> {
  const db = await bd()
  const { rows } = await db.consulta(`
    SELECT u.id, u.email, u.nome, u.papel, u.password_temporaria, u.criado_em,
           MAX(s.visto_em) AS ultimo_acesso, COUNT(s.id) AS sessoes
      FROM utilizadores u
      LEFT JOIN sessoes s ON s.id_utilizador = u.id
     GROUP BY u.id
     ORDER BY u.criado_em DESC`)
  return rows.map((l) => ({
    id: Number(l.id),
    email: String(l.email),
    nome: String(l.nome),
    papel: l.papel === 'admin' ? 'admin' : 'user',
    passwordTemporaria: l.password_temporaria === true,
    criadoEm: iso(l.criado_em),
    ultimoAcesso: l.ultimo_acesso ? iso(l.ultimo_acesso) : null,
    sessoes: Number(l.sessoes ?? 0),
  }))
}

/** Sem caracteres que se confundem (0/O, 1/l/I). */
const ALFABETO = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function gerarPasswordTemporaria(tamanho = 12): string {
  let resultado = ''
  for (let i = 0; i < tamanho; i++) resultado += ALFABETO[randomInt(ALFABETO.length)]
  return resultado
}

/**
 * Dá uma password temporária ao utilizador (devolvida uma única vez ao admin).
 * Termina todas as sessões dele; ao entrar com ela, tem de a mudar.
 */
export async function reporPassword(idUtilizador: number): Promise<{ email: string; password: string }> {
  const password = gerarPasswordTemporaria()
  const hash = await hashPassword(password)
  const db = await bd()
  return db.transacao(async (consulta) => {
    const { rows } = await consulta(
      'UPDATE utilizadores SET password_hash = $1, password_temporaria = true WHERE id = $2 RETURNING email',
      [hash, idUtilizador],
    )
    if (!rows[0]) throw new ErroHttp(404, 'Utilizador não encontrado.')
    await consulta('DELETE FROM sessoes WHERE id_utilizador = $1', [idUtilizador])
    return { email: String(rows[0].email), password }
  })
}

/** Muda o papel de uma conta. Tem de ficar sempre pelo menos um admin. */
export async function definirPapel(idUtilizador: number, papel: unknown): Promise<void> {
  if (papel !== 'admin' && papel !== 'user') throw new ErroHttp(400, 'Papel inválido.')
  const db = await bd()
  await db.transacao(async (consulta) => {
    const { rows } = await consulta('SELECT papel FROM utilizadores WHERE id = $1 FOR UPDATE', [idUtilizador])
    if (!rows[0]) throw new ErroHttp(404, 'Utilizador não encontrado.')
    if (rows[0].papel === 'admin' && papel === 'user') {
      const { rows: admins } = await consulta(`SELECT COUNT(*) AS n FROM utilizadores WHERE papel = 'admin'`)
      if (Number(admins[0]?.n ?? 0) <= 1) throw new ErroHttp(400, 'Tem de haver pelo menos um admin.')
    }
    await consulta('UPDATE utilizadores SET papel = $1 WHERE id = $2', [papel, idUtilizador])
  })
}

export type Contagem = { nome: string; sessoes: number }
export type DispositivosAdmin = { sistemas: Contagem[]; browsers: Contagem[] }

/**
 * Sessões ativas por sistema operativo e por browser (só contagens). O que não
 * se conseguiu detetar fica como "Desconhecido".
 */
export async function dispositivosAdmin(): Promise<DispositivosAdmin> {
  const db = await bd()
  const contar = async (coluna: 'sistema' | 'browser'): Promise<Contagem[]> => {
    const { rows } = await db.consulta(
      `SELECT COALESCE(NULLIF(${coluna}, ''), 'Desconhecido') AS nome, COUNT(*) AS sessoes
         FROM sessoes
        WHERE expira_em > now()
        GROUP BY 1
        ORDER BY 2 DESC, 1`,
    )
    return rows.map((l) => ({ nome: String(l.nome), sessoes: Number(l.sessoes ?? 0) }))
  }
  return { sistemas: await contar('sistema'), browsers: await contar('browser') }
}
