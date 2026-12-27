/**
 * Messenger interno: conversas a dois entre contas da app.
 *
 * Regras (sempre verificadas aqui, no servidor):
 * - um **admin** envia a qualquer conta: a uma, a várias ou a todas;
 * - um **user** só envia a admins e a quem partilha os dados com ele (`PARTILHAM_COM`);
 *   se a partilha acabar, a conversa fica só de leitura.
 *
 * Um envio a várias pessoas grava uma mensagem por destinatário (cada um só vê a
 * sua conversa com quem enviou), ligadas por `id_difusao`.
 *
 * Apagar: `mim` esconde a mensagem só para quem a apaga; `todos` (só quem a
 * enviou) apaga o texto da BD e deixa «Mensagem apagada»; `difusao` faz o mesmo em
 * todas as conversas do envio. Uma mensagem escondida pelos dois sai da BD.
 *
 * O texto é guardado cifrado (`cifra-dados.ts`), como os dados dos espaços.
 *
 * Mensagens de voz: o som fica em `mensagens_audio`, uma vez por envio (as cópias de
 * um envio a várias pessoas apontam para o mesmo), e é apagado quando mais nenhuma
 * mensagem o usa.
 */
import { randomUUID } from 'node:crypto'
import { validarAudio } from './audio'
import { bd, type Consulta, type Linha } from './bd'
import { cifrarDados, contextoAudio, contextoMensagem, decifrarDados } from './cifra-dados'
import type { Utilizador } from './contas'
import { ErroHttp } from './erros'
import { notificarMensagem } from './notificacoes'
import { PARTILHAM_COM } from './partilha'

export const MAX_TEXTO_MENSAGEM = 2000
export const MENSAGENS_POR_PAGINA = 50
const MAX_MENSAGENS = 1000
const ERRO_DESTINATARIO = 'Só podes enviar mensagens ao administrador e a quem partilha os dados contigo.'
/** Mensagens que um user (não admin) pode enviar por minuto. */
const MAX_POR_MINUTO = 20
/** Linhas por INSERT num envio a muitas pessoas. */
const LOTE = 200

/** Espaço que as mensagens de voz de um user podem ocupar (as que ainda existem). */
const MAX_AUDIO_POR_CONTA = 50 * 1024 * 1024

type Eu = Pick<Utilizador, 'id' | 'papel' | 'nome'>
/** `partilha`: tem acesso aos mesmos dados (falta se não tiver). */
export type Contacto = { id: number; nome: string; admin: boolean; partilha?: true; email?: string }
export type Mensagem = {
  id: number
  minha: boolean
  /** Vazio se foi apagada para todos. */
  texto: string
  apagada: boolean
  /** Mensagem de voz (o som pede-se em `/api/mensagens/audio/<id>`). */
  audio: { duracaoMs: number } | null
  /** Chamada de voz já terminada (`chamadas.ts`); 0 = não atendida. */
  chamada: { duracaoMs: number } | null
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
    ...(l.partilha === true ? { partilha: true as const } : {}),
    // Os admins já veem os emails em /admin e quem partilha os dados em /partilha.
    ...(eu.papel === 'admin' || l.partilha === true ? { email: String(l.email) } : {}),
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
    audio: !apagada && l.duracao_ms != null ? { duracaoMs: Number(l.duracao_ms) } : null,
    chamada: !apagada && l.chamada_ms != null ? { duracaoMs: Number(l.chamada_ms) } : null,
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
 * Conversas da conta, a mais recente primeiro. Aparecem sempre, mesmo sem mensagens,
 * para poder começar a conversa: quem partilha os dados e, para um user, os admins.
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
     SELECT c.id AS id_contacto, c.nome, c.email, c.papel, c.id IN ${PARTILHAM_COM} AS partilha, u.id, u.id_remetente, u.id_destinatario,
            u.texto, u.chamada_ms, u.lida_em, u.criada_em, a.duracao_ms, COALESCE(p.n, 0) AS nao_lidas
       FROM utilizadores c
       LEFT JOIN ultimas u ON u.outro = c.id
       LEFT JOIN mensagens_audio a ON a.id = u.id_audio
       LEFT JOIN por_ler p ON p.outro = c.id
      WHERE c.id <> $1 AND (u.id IS NOT NULL OR ($2 AND c.papel = 'admin') OR c.id IN ${PARTILHAM_COM})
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
  const { rows: contas } = await db.consulta(
    `SELECT id, nome, email, papel, id IN ${PARTILHAM_COM} AS partilha FROM utilizadores WHERE id = $2`,
    [eu.id, outro],
  )
  const conta = contas[0]
  const podeEnviar = !!conta && outro !== eu.id && (eu.papel === 'admin' || conta.papel === 'admin' || conta.partilha === true)
  const { rows } = await db.consulta(
    `SELECT m.*, (SELECT COUNT(*) FROM mensagens d WHERE d.id_difusao = m.id_difusao) AS difundidas,
            (SELECT duracao_ms FROM mensagens_audio a WHERE a.id = m.id_audio) AS duracao_ms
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
  return entregar(eu, para, texto)
}

/** Envia uma mensagem de voz a `para` (as mesmas regras de `enviarMensagem`). */
export async function enviarVoz(
  eu: Eu,
  para: unknown,
  bytes: Uint8Array | undefined,
  duracao: unknown,
): Promise<{ enviadas: number }> {
  const { tipo, duracaoMs } = validarAudio(bytes, duracao)
  return entregar(eu, para, '', { bytes: bytes!, tipo, duracaoMs })
}

async function entregar(
  eu: Eu,
  para: unknown,
  texto: string,
  audio?: { bytes: Uint8Array; tipo: string; duracaoMs: number },
): Promise<{ enviadas: number }> {
  const admin = eu.papel === 'admin'
  if (para === 'todos' && !admin) throw new ErroHttp(403, ERRO_DESTINATARIO)
  const ids = para === 'todos' ? [] : [...new Set((Array.isArray(para) ? para : [para]).map(Number))]
  if (para !== 'todos' && (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0 || id === eu.id))) {
    throw new ErroHttp(400, 'Escolhe a quem enviar a mensagem.')
  }

  const db = await bd()
  const destinatarios = await db.transacao(async (consulta) => {
    const { rows } =
      para === 'todos'
        ? await consulta('SELECT id, papel FROM utilizadores WHERE id <> $1 ORDER BY id', [eu.id])
        : await consulta(
            `SELECT id, papel, id IN ${PARTILHAM_COM} AS partilha FROM utilizadores WHERE id = ANY($2::bigint[]) ORDER BY id`,
            [eu.id, ids],
          )
    if (!rows.length || (para !== 'todos' && rows.length !== ids.length)) {
      throw new ErroHttp(400, 'Escolhe a quem enviar a mensagem.')
    }
    if (!admin) {
      if (rows.some((l) => l.papel !== 'admin' && l.partilha !== true)) throw new ErroHttp(403, ERRO_DESTINATARIO)
      const { rows: recentes } = await consulta(
        `SELECT COUNT(*) AS n FROM mensagens WHERE id_remetente = $1 AND criada_em > now() - interval '1 minute'`,
        [eu.id],
      )
      if (Number(recentes[0]?.n ?? 0) + rows.length > MAX_POR_MINUTO) {
        throw new ErroHttp(429, 'Estás a enviar mensagens demasiado depressa. Espera um pouco.')
      }
      if (audio) {
        const { rows: uso } = await consulta(
          'SELECT COALESCE(SUM(length(dados)), 0) AS total FROM mensagens_audio WHERE id_remetente = $1',
          [eu.id],
        )
        if (Number(uso[0]?.total ?? 0) + audio.bytes.length > MAX_AUDIO_POR_CONTA) {
          throw new ErroHttp(409, 'Já tens muitas mensagens de voz guardadas. Apaga algumas para todos e tenta de novo.')
        }
      }
    }
    const difusao = rows.length > 1 ? randomUUID() : null
    const bytes = new Uint8Array(Buffer.from(texto, 'utf8'))
    const idAudio = audio ? randomUUID() : null
    if (audio && idAudio) {
      await consulta('INSERT INTO mensagens_audio (id, id_remetente, dados, tipo, duracao_ms) VALUES ($1, $2, $3, $4, $5)', [
        idAudio,
        eu.id,
        cifrarDados(audio.bytes, contextoAudio(idAudio)),
        audio.tipo,
        audio.duracaoMs,
      ])
    }
    for (let i = 0; i < rows.length; i += LOTE) {
      const lote = rows.slice(i, i + LOTE).map((l) => Number(l.id))
      await consulta(
        `INSERT INTO mensagens (id_remetente, id_difusao, id_audio, id_destinatario, texto)
         VALUES ${lote.map((_, n) => `($1, $2, $3, $${n * 2 + 4}, $${n * 2 + 5})`).join(', ')}`,
        [eu.id, difusao, idAudio, ...lote.flatMap((id) => [id, cifrarDados(bytes, contextoMensagem(eu.id, id))])],
      )
    }
    return rows.map((l) => Number(l.id))
  })
  // Sem esperar: a mensagem já está gravada e o aviso não a pode atrasar nem falhar.
  void notificarMensagem(eu, destinatarios, audio ? 'voz' : 'texto')
  return { enviadas: destinatarios.length }
}

/** Som de uma mensagem de voz que `eu` ainda vê. */
export async function lerAudio(eu: Eu, idMensagem: unknown): Promise<{ bytes: Uint8Array; tipo: string }> {
  const id = Number(idMensagem)
  if (!Number.isSafeInteger(id) || id <= 0) throw new ErroHttp(404, 'Mensagem não encontrada.')
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT id, dados, tipo FROM mensagens_audio
      WHERE id = (SELECT m.id_audio FROM mensagens m WHERE m.id = $2 AND ${VISIVEL})`,
    [eu.id, id],
  )
  const audio = rows[0]
  if (!audio) throw new ErroHttp(404, 'Mensagem não encontrada.')
  return {
    bytes: decifrarDados(new Uint8Array(audio.dados as Uint8Array), contextoAudio(String(audio.id))),
    tipo: String(audio.tipo),
  }
}

/** Apaga o som se já nenhuma mensagem o usa. */
async function limparAudio(consulta: Consulta, idAudio: unknown): Promise<void> {
  if (!idAudio) return
  await consulta(
    'DELETE FROM mensagens_audio WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM mensagens WHERE id_audio = $1)',
    [idAudio],
  )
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
      if (m[outraColuna] === true) {
        await consulta('DELETE FROM mensagens WHERE id = $1', [id])
        await limparAudio(consulta, m.id_audio)
      } else await consulta(`UPDATE mensagens SET ${minhaColuna} = true WHERE id = $1`, [id])
      return
    }
    if (!minha) throw new ErroHttp(403, 'Só quem enviou a mensagem a pode apagar para todos.')
    if (modo === 'difusao' && m.id_difusao) {
      await consulta('UPDATE mensagens SET texto = NULL, id_audio = NULL WHERE id_difusao = $1 AND id_remetente = $2', [
        m.id_difusao,
        eu.id,
      ])
    } else {
      await consulta('UPDATE mensagens SET texto = NULL, id_audio = NULL WHERE id = $1', [id])
    }
    await limparAudio(consulta, m.id_audio)
  })
}
