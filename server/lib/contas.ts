/**
 * Contas de utilizador, sessões e espaços (a que espaços pertence cada um).
 *
 * - Password guardada com scrypt (sal aleatório, comparação em tempo constante).
 * - Sessão = token aleatório de 32 bytes (cookie httpOnly); o servidor guarda só
 *   o SHA-256. Cada sessão regista o nome do dispositivo e o browser.
 * - Ao registar-se, cada utilizador recebe o seu espaço pessoal (é o dono).
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { bd, emailsAdmin, type Consulta } from './bd'
import { ErroHttp } from './erros'

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>

const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
/** Duração de uma sessão (renovada enquanto o dispositivo for usado). */
export const DURACAO_SESSAO_MS = 180 * 24 * 60 * 60 * 1000
const PASSWORD_MIN = 8

/** Papel da conta na app: `admin` vê a página /admin. */
export type PapelConta = 'admin' | 'user'
export type Utilizador = {
  id: number
  email: string
  nome: string
  papel: PapelConta
  /** Entrou com uma password temporária dada por um admin: tem de a mudar. */
  passwordTemporaria: boolean
}
export type Papel = 'dono' | 'membro'
export type EspacoResumo = { id: number; nome: string; papel: Papel; versao: number }
export type Sessao = {
  id: number
  dispositivo: string
  browser: string
  /** Sistema detetado pelo browser (Android, iPhone/iPad, Windows, Mac, Linux), ou ''. */
  sistema: string
  criado_em: string
  visto_em: string
}

// --- utilitários ----------------------------------------------------------

export function normalizarEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : ''
}

export function ehEmailValido(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export function validarPassword(password: unknown): string {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
    throw new ErroHttp(400, `A password tem de ter pelo menos ${PASSWORD_MIN} caracteres.`)
  }
  if (password.length > 200) throw new ErroHttp(400, 'A password é demasiado longa.')
  return password
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf-8').digest('hex')
}

export function gerarToken(): string {
  return randomBytes(32).toString('hex')
}

export async function hashPassword(password: string): Promise<string> {
  const sal = randomBytes(16)
  const hash = await scrypt(password, sal, 32, SCRYPT)
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, sal.toString('base64'), hash.toString('base64')].join('$')
}

export async function verificarPassword(password: string, guardado: string): Promise<boolean> {
  const [alg, n, r, p, sal, hash] = guardado.split('$')
  if (alg !== 'scrypt' || !n || !r || !p || !sal || !hash) return false
  const esperado = Buffer.from(hash, 'base64')
  const obtido = await scrypt(password, Buffer.from(sal, 'base64'), esperado.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  })
  return obtido.length === esperado.length && timingSafeEqual(obtido, esperado)
}

function paraUtilizador(linha: Record<string, unknown>): Utilizador {
  return {
    id: Number(linha.id),
    email: String(linha.email),
    nome: String(linha.nome),
    papel: linha.papel === 'admin' ? 'admin' : 'user',
    passwordTemporaria: linha.password_temporaria === true,
  }
}

/** Colunas de `utilizadores` que formam um `Utilizador`. */
const COLUNAS_UTILIZADOR = 'id, email, nome, papel, password_temporaria'

function iso(valor: unknown): string {
  return valor instanceof Date ? valor.toISOString() : String(valor ?? '')
}

// --- utilizadores ---------------------------------------------------------

/** Cria o utilizador e o seu espaço pessoal (de que é dono). */
export async function registarUtilizador(emailBruto: unknown, nomeBruto: unknown, passwordBruta: unknown): Promise<Utilizador> {
  const email = normalizarEmail(emailBruto)
  if (!ehEmailValido(email)) throw new ErroHttp(400, 'Email inválido.')
  const nome = typeof nomeBruto === 'string' && nomeBruto.trim() ? nomeBruto.trim().slice(0, 60) : email.split('@')[0]!
  const password = validarPassword(passwordBruta)
  const hash = await hashPassword(password)

  const db = await bd()
  return db.transacao(async (consulta) => {
    const { rows: existentes } = await consulta('SELECT 1 FROM utilizadores WHERE email = $1', [email])
    if (existentes.length) throw new ErroHttp(409, 'Já existe uma conta com este email.')
    const papel: PapelConta = emailsAdmin().includes(email) ? 'admin' : 'user'
    const { rows } = await consulta(
      `INSERT INTO utilizadores (email, nome, password_hash, papel) VALUES ($1, $2, $3, $4) RETURNING ${COLUNAS_UTILIZADOR}`,
      [email, nome, hash, papel],
    )
    const utilizador = paraUtilizador(rows[0]!)
    await criarEspacoCom(consulta, `Espaço de ${nome}`, utilizador.id)
    return utilizador
  })
}

/** Verifica email + password. Mensagem genérica para não revelar que emails existem. */
export async function autenticarUtilizador(emailBruto: unknown, password: unknown): Promise<Utilizador> {
  const email = normalizarEmail(emailBruto)
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT ${COLUNAS_UTILIZADOR}, password_hash FROM utilizadores WHERE email = $1`,
    [email],
  )
  const linha = rows[0]
  const ok =
    typeof password === 'string' && linha ? await verificarPassword(password, String(linha.password_hash)) : false
  if (!linha || !ok) throw new ErroHttp(401, 'Email ou password incorretos.')
  return paraUtilizador(linha)
}

export async function alterarPassword(idUtilizador: number, atual: unknown, nova: unknown, manterSessao: number): Promise<void> {
  const db = await bd()
  const { rows } = await db.consulta('SELECT password_hash FROM utilizadores WHERE id = $1', [idUtilizador])
  if (!rows[0] || typeof atual !== 'string' || !(await verificarPassword(atual, String(rows[0].password_hash)))) {
    throw new ErroHttp(400, 'Password atual incorreta.')
  }
  const hash = await hashPassword(validarPassword(nova))
  await db.transacao(async (consulta) => {
    await consulta('UPDATE utilizadores SET password_hash = $1, password_temporaria = false WHERE id = $2', [
      hash,
      idUtilizador,
    ])
    // Termina as outras sessões (quem tinha a password antiga deixa de ter acesso).
    await consulta('DELETE FROM sessoes WHERE id_utilizador = $1 AND id <> $2', [idUtilizador, manterSessao])
  })
}

export async function atualizarNome(idUtilizador: number, nomeBruto: unknown): Promise<void> {
  const nome = typeof nomeBruto === 'string' ? nomeBruto.trim().slice(0, 60) : ''
  if (!nome) throw new ErroHttp(400, 'Indica o nome.')
  const db = await bd()
  await db.consulta('UPDATE utilizadores SET nome = $1 WHERE id = $2', [nome, idUtilizador])
}

// --- sessões --------------------------------------------------------------

export async function criarSessao(
  idUtilizador: number,
  dispositivo: string,
  browser: string,
  sistema = '',
): Promise<string> {
  const token = gerarToken()
  const db = await bd()
  await db.consulta(
    'INSERT INTO sessoes (id_utilizador, token_hash, dispositivo, browser, sistema, expira_em) VALUES ($1, $2, $3, $4, $5, $6)',
    [
      idUtilizador,
      hashToken(token),
      dispositivo.slice(0, 60),
      browser.slice(0, 60),
      sistema.slice(0, 30),
      new Date(Date.now() + DURACAO_SESSAO_MS),
    ],
  )
  return token
}

/** Devolve a sessão + utilizador do token (ou null). Renova `visto_em`/validade no máximo 1×/min. */
export async function obterSessao(token: string): Promise<{ idSessao: number; utilizador: Utilizador } | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT s.id AS id_sessao, s.visto_em, s.expira_em, u.id, u.email, u.nome, u.papel, u.password_temporaria
       FROM sessoes s JOIN utilizadores u ON u.id = s.id_utilizador
      WHERE s.token_hash = $1`,
    [hashToken(token)],
  )
  const linha = rows[0]
  if (!linha) return null
  if (new Date(iso(linha.expira_em)).getTime() < Date.now()) {
    await db.consulta('DELETE FROM sessoes WHERE id = $1', [linha.id_sessao])
    return null
  }
  if (Date.now() - new Date(iso(linha.visto_em)).getTime() > 60_000) {
    await db.consulta('UPDATE sessoes SET visto_em = now(), expira_em = $2 WHERE id = $1', [
      linha.id_sessao,
      new Date(Date.now() + DURACAO_SESSAO_MS),
    ])
  }
  return { idSessao: Number(linha.id_sessao), utilizador: paraUtilizador(linha) }
}

export async function terminarSessao(token: string): Promise<void> {
  const db = await bd()
  await db.consulta('DELETE FROM sessoes WHERE token_hash = $1', [hashToken(token)])
}

export async function listarSessoes(idUtilizador: number): Promise<Sessao[]> {
  const db = await bd()
  const { rows } = await db.consulta(
    'SELECT id, dispositivo, browser, sistema, criado_em, visto_em FROM sessoes WHERE id_utilizador = $1 ORDER BY visto_em DESC',
    [idUtilizador],
  )
  return rows.map((l) => ({
    id: Number(l.id),
    dispositivo: String(l.dispositivo),
    browser: String(l.browser),
    sistema: String(l.sistema ?? ''),
    criado_em: iso(l.criado_em),
    visto_em: iso(l.visto_em),
  }))
}

export async function terminarSessaoPorId(idUtilizador: number, idSessao: number): Promise<void> {
  const db = await bd()
  await db.consulta('DELETE FROM sessoes WHERE id = $1 AND id_utilizador = $2', [idSessao, idUtilizador])
}

// --- espaços --------------------------------------------------------------

async function criarEspacoCom(consulta: Consulta, nome: string, dono: number): Promise<number> {
  const { rows } = await consulta('INSERT INTO espacos (nome, criado_por) VALUES ($1, $2) RETURNING id', [nome.slice(0, 80), dono])
  const id = Number(rows[0]!.id)
  await consulta("INSERT INTO membros (id_espaco, id_utilizador, papel) VALUES ($1, $2, 'dono')", [id, dono])
  return id
}

export async function criarEspaco(nomeBruto: unknown, dono: number): Promise<number> {
  const nome = typeof nomeBruto === 'string' ? nomeBruto.trim() : ''
  if (!nome) throw new ErroHttp(400, 'Indica o nome do espaço.')
  const db = await bd()
  return db.transacao((consulta) => criarEspacoCom(consulta, nome, dono))
}

export async function listarEspacos(idUtilizador: number): Promise<EspacoResumo[]> {
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT e.id, e.nome, e.versao, m.papel FROM membros m JOIN espacos e ON e.id = m.id_espaco
      WHERE m.id_utilizador = $1 ORDER BY m.papel = 'dono' DESC, e.id`,
    [idUtilizador],
  )
  return rows.map((l) => ({ id: Number(l.id), nome: String(l.nome), papel: l.papel as Papel, versao: Number(l.versao) }))
}

/** Último espaço escolhido pela conta (em qualquer dispositivo), se ainda for membro dele. */
export async function espacoAtualDaConta(idUtilizador: number): Promise<number | null> {
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT m.id_espaco FROM utilizadores u JOIN membros m ON m.id_utilizador = u.id AND m.id_espaco = u.id_espaco_atual
      WHERE u.id = $1`,
    [idUtilizador],
  )
  return rows[0] ? Number(rows[0].id_espaco) : null
}

/** Guarda o espaço escolhido, para os outros dispositivos da conta abrirem nele. */
export async function guardarEspacoAtual(idUtilizador: number, idEspaco: number): Promise<void> {
  await exigirMembro(idEspaco, idUtilizador)
  const db = await bd()
  await db.consulta('UPDATE utilizadores SET id_espaco_atual = $1 WHERE id = $2', [idEspaco, idUtilizador])
}

/** Papel do utilizador no espaço (ou null se não for membro). */
export async function papelNoEspaco(idEspaco: number, idUtilizador: number): Promise<Papel | null> {
  const db = await bd()
  const { rows } = await db.consulta('SELECT papel FROM membros WHERE id_espaco = $1 AND id_utilizador = $2', [
    idEspaco,
    idUtilizador,
  ])
  return (rows[0]?.papel as Papel | undefined) ?? null
}

/** Garante que o utilizador é membro (ou dono, com `exigirDono`). Lança 404 para não revelar espaços alheios. */
export async function exigirMembro(idEspaco: number, idUtilizador: number, exigirDono = false): Promise<Papel> {
  const papel = Number.isSafeInteger(idEspaco) ? await papelNoEspaco(idEspaco, idUtilizador) : null
  if (!papel) throw new ErroHttp(404, 'Espaço não encontrado.')
  if (exigirDono && papel !== 'dono') throw new ErroHttp(403, 'Só o dono do espaço pode fazer isto.')
  return papel
}

export async function renomearEspaco(idEspaco: number, nomeBruto: unknown): Promise<void> {
  const nome = typeof nomeBruto === 'string' ? nomeBruto.trim().slice(0, 80) : ''
  if (!nome) throw new ErroHttp(400, 'Indica o nome do espaço.')
  const db = await bd()
  await db.consulta('UPDATE espacos SET nome = $1 WHERE id = $2', [nome, idEspaco])
}
