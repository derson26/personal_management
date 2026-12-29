/**
 * Notificações push (Web Push): avisam da mensagem nova mesmo com a app fechada.
 *
 * - Cada dispositivo que as ativa guarda aqui a sua subscrição, ligada à **sessão**:
 *   terminar a sessão (ou mudar a password) apaga-a, e o dispositivo deixa de receber.
 * - As chaves VAPID (que identificam este servidor perante o Google/Apple/Mozilla) são
 *   geradas na primeira utilização e guardadas em `config_servidor`, cifradas.
 * - O aviso diz só quem escreveu, nunca o texto: aparece no ecrã bloqueado.
 */
import { generateVAPIDKeys, sendNotification, type PushSubscription } from 'web-push'
import { avisosNativosAtivos, enviarNativo, type DadosNativos } from './avisos-nativos'
import { bd } from './bd'
import { cifrarDados, contextoConfig, decifrarDados } from './cifra-dados'
import { ErroHttp } from './erros'

const CHAVE_VAPID = 'vapid'
/** Envios em simultâneo (uma mensagem pode ir para todas as contas). */
const EM_PARALELO = 10
const MAX_POR_CONTA = 20

/**
 * Serviços de push dos browsers. O endereço vem do cliente e o servidor faz-lhe um
 * pedido: sem esta lista, serviria para o pôr a chamar endereços internos.
 */
const SERVICOS_PUSH = [
  /^fcm\.googleapis\.com$/,
  // Endereço que alguns Chrome recentes usam em vez do anterior.
  /^jmt17\.google\.com$/,
  /^([\w-]+\.)*push\.apple\.com$/,
  /^([\w-]+\.)*push\.services\.mozilla\.com$/,
  /^([\w-]+\.)*notify\.windows\.com$/,
]

type ChavesVapid = { publicKey: string; privateKey: string }
export type Aviso = {
  titulo: string
  corpo: string
  url: string
  etiqueta: string
  /** Id da chamada a tocar: o aviso toca sem parar e só interessa durante uns segundos. */
  chamada?: string
  /** Botões do aviso (o iPhone não os mostra). */
  acoes?: { action: 'atender' | 'recusar'; title: string }[]
}
export type EnvioPush = (subscricao: PushSubscription, aviso: Aviso, vapid: ChavesVapid) => Promise<void>

/** Identificação exigida pelos serviços de push: o endereço da app. */
function assuntoVapid(): string {
  const url = process.env.PM_URL_APP ?? ''
  return url.startsWith('https://') ? url : 'https://github.com/derson26/personal_management'
}

const enviarPorOmissao: EnvioPush = async (subscricao, aviso, vapid) => {
  await sendNotification(subscricao, JSON.stringify(aviso), {
    vapidDetails: { subject: assuntoVapid(), ...vapid },
    TTL: aviso.chamada ? 15 : 24 * 60 * 60,
    urgency: 'high',
    timeout: 10_000,
  })
}
let enviar = enviarPorOmissao

/** Os testes trocam o envio (sem argumento, repõe o verdadeiro). */
export function definirEnvioPush(fn?: EnvioPush): void {
  enviar = fn ?? enviarPorOmissao
}

export async function chavesVapid(): Promise<ChavesVapid> {
  const db = await bd()
  const ler = async () =>
    (await db.consulta('SELECT valor FROM config_servidor WHERE chave = $1', [CHAVE_VAPID])).rows[0]?.valor
  let valor = await ler()
  if (!valor) {
    const novas = Buffer.from(JSON.stringify(generateVAPIDKeys()))
    // Se dois pedidos chegarem ao mesmo tempo, fica o primeiro par e ambos o usam.
    await db.consulta('INSERT INTO config_servidor (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO NOTHING', [
      CHAVE_VAPID,
      cifrarDados(new Uint8Array(novas), contextoConfig(CHAVE_VAPID)),
    ])
    valor = await ler()
  }
  const claro = decifrarDados(new Uint8Array(valor as Uint8Array), contextoConfig(CHAVE_VAPID))
  return JSON.parse(Buffer.from(claro).toString('utf8')) as ChavesVapid
}

function validarSubscricao(bruta: unknown): PushSubscription {
  const s = (bruta ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  const { endpoint } = s
  const p256dh = s.keys?.p256dh
  const auth = s.keys?.auth
  const invalida = () => new ErroHttp(400, 'Não foi possível ativar as notificações neste dispositivo.')
  if (typeof endpoint !== 'string' || endpoint.length > 1000) throw invalida()
  if (typeof p256dh !== 'string' || Buffer.from(p256dh, 'base64url').length !== 65) throw invalida()
  if (typeof auth !== 'string' || Buffer.from(auth, 'base64url').length !== 16) throw invalida()
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    throw invalida()
  }
  if (url.protocol !== 'https:' || url.port || url.username || !SERVICOS_PUSH.some((r) => r.test(url.hostname))) {
    throw invalida()
  }
  return { endpoint: url.href, keys: { p256dh, auth } }
}

const LINGUAS = ['pt', 'en', 'fr', 'de'] as const
type Lingua = (typeof LINGUAS)[number]

/** Guarda (ou passa para esta sessão) a subscrição do dispositivo. */
export async function ativarNotificacoes(idSessao: number, bruta: unknown, lingua: unknown): Promise<void> {
  const { endpoint, keys } = validarSubscricao(bruta)
  const db = await bd()
  await db.transacao(async (consulta) => {
    // Uma só subscrição por sessão: o browser troca de endereço de vez em quando.
    await consulta('DELETE FROM subscricoes_push WHERE id_sessao = $1 AND endpoint <> $2', [idSessao, endpoint])
    await consulta(
      `INSERT INTO subscricoes_push (endpoint, id_sessao, p256dh, auth, lingua) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE
         SET id_sessao = EXCLUDED.id_sessao, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, lingua = EXCLUDED.lingua`,
      [endpoint, idSessao, keys.p256dh, keys.auth, LINGUAS.find((l) => l === lingua) ?? 'pt'],
    )
  })
}

export async function desativarNotificacoes(idSessao: number): Promise<void> {
  const db = await bd()
  await db.consulta('DELETE FROM subscricoes_push WHERE id_sessao = $1', [idSessao])
  await db.consulta('DELETE FROM dispositivos_nativos WHERE id_sessao = $1', [idSessao])
}

/** Guarda (ou passa para esta sessão) o registo da app Android. */
export async function ativarNativo(idSessao: number, token: unknown, lingua: unknown): Promise<void> {
  if (typeof token !== 'string' || !/^[\w:-]{20,1000}$/.test(token)) {
    throw new ErroHttp(400, 'Não foi possível ativar as notificações neste dispositivo.')
  }
  if (!avisosNativosAtivos()) throw new ErroHttp(503, 'As chamadas na app Android ainda não estão configuradas no servidor.')
  const db = await bd()
  await db.transacao(async (consulta) => {
    await consulta('DELETE FROM dispositivos_nativos WHERE id_sessao = $1 AND token <> $2', [idSessao, token])
    await consulta(
      `INSERT INTO dispositivos_nativos (token, id_sessao, lingua) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET id_sessao = EXCLUDED.id_sessao, lingua = EXCLUDED.lingua`,
      [token, idSessao, LINGUAS.find((l) => l === lingua) ?? 'pt'],
    )
  })
}

type TipoAviso = 'texto' | 'voz' | 'chamada' | 'perdida' | 'teste'
const TEXTOS: Record<Lingua, Record<TipoAviso, string>> = {
  pt: {
    texto: 'Enviou-te uma mensagem.',
    voz: 'Enviou-te uma mensagem de voz.',
    chamada: 'Está a ligar-te. Toca para atender.',
    perdida: 'Chamada não atendida.',
    teste: 'As notificações funcionam neste dispositivo.',
  },
  en: {
    texto: 'Sent you a message.',
    voz: 'Sent you a voice message.',
    chamada: 'Is calling you. Tap to answer.',
    perdida: 'Missed call.',
    teste: 'Notifications work on this device.',
  },
  fr: {
    texto: 'T’a envoyé un message.',
    voz: 'T’a envoyé un message vocal.',
    chamada: 'T’appelle. Appuie pour répondre.',
    perdida: 'Appel manqué.',
    teste: 'Les notifications fonctionnent sur cet appareil.',
  },
  de: {
    texto: 'Hat dir eine Nachricht gesendet.',
    voz: 'Hat dir eine Sprachnachricht gesendet.',
    chamada: 'Ruft dich an. Zum Annehmen tippen.',
    perdida: 'Verpasster Anruf.',
    teste: 'Benachrichtigungen funktionieren auf diesem Gerät.',
  },
}

const BOTOES: Record<Lingua, { recusar: string; atender: string }> = {
  pt: { recusar: 'Recusar', atender: 'Atender' },
  en: { recusar: 'Decline', atender: 'Answer' },
  fr: { recusar: 'Refuser', atender: 'Répondre' },
  de: { recusar: 'Ablehnen', atender: 'Annehmen' },
}

/** Envia já um aviso ao dispositivo desta sessão e, ao contrário dos outros, diz se falhou. */
export async function testarNotificacoes(idSessao: number): Promise<void> {
  const db = await bd()
  const nativos = await db.consulta('SELECT token, lingua FROM dispositivos_nativos WHERE id_sessao = $1', [idSessao])
  if (nativos.rows[0]) return testarNativo(String(nativos.rows[0].token), nativos.rows[0].lingua)
  const { rows } = await db.consulta('SELECT endpoint, p256dh, auth, lingua FROM subscricoes_push WHERE id_sessao = $1', [idSessao])
  const l = rows[0]
  if (!l) throw new ErroHttp(409, 'Este dispositivo não está registado para receber avisos. Desativa e volta a ativar.')
  const endpoint = String(l.endpoint)
  try {
    await enviar(
      { endpoint, keys: { p256dh: String(l.p256dh), auth: String(l.auth) } },
      { titulo: 'Personal Management', corpo: (TEXTOS[l.lingua as Lingua] ?? TEXTOS.pt).teste, url: '/mensagens', etiqueta: 'teste' },
      await chavesVapid(),
    )
  } catch (erro) {
    const { statusCode, message } = erro as { statusCode?: number; message?: string }
    console.error(`[push] falhou o aviso de teste (${statusCode ?? 'rede'}):`, message)
    if (statusCode === 404 || statusCode === 410) {
      await db.consulta('DELETE FROM subscricoes_push WHERE endpoint = $1', [endpoint])
      throw new ErroHttp(409, 'Este dispositivo não está registado para receber avisos. Desativa e volta a ativar.')
    }
    throw new ErroHttp(502, 'Não foi possível enviar o aviso. Tenta de novo daqui a pouco.')
  }
}

async function testarNativo(token: string, lingua: unknown): Promise<void> {
  const dados = { tipo: 'teste', titulo: 'Personal Management', corpo: (TEXTOS[lingua as Lingua] ?? TEXTOS.pt).teste, url: '/mensagens', etiqueta: 'teste' }
  let resultado
  try {
    resultado = await enviarNativo(token, dados, 60)
  } catch (erro) {
    console.error('[fcm] falhou o aviso de teste:', (erro as Error).message)
    throw new ErroHttp(502, 'Não foi possível enviar o aviso. Tenta de novo daqui a pouco.')
  }
  if (resultado === 'invalido') {
    await (await bd()).consulta('DELETE FROM dispositivos_nativos WHERE token = $1', [token])
    throw new ErroHttp(409, 'Este dispositivo não está registado para receber avisos. Desativa e volta a ativar.')
  }
}

/** Envia aos telemóveis com a app Android. Nunca falha: só regista. */
async function avisarNativos(destinatarios: number[], dados: (lingua: Lingua) => DadosNativos, duracaoS: number): Promise<void> {
  if (!avisosNativosAtivos()) return
  try {
    const db = await bd()
    const { rows } = await db.consulta(
      `SELECT d.token, d.lingua FROM dispositivos_nativos d
         JOIN sessoes s ON s.id = d.id_sessao
         JOIN utilizadores u ON u.id = s.id_utilizador
        WHERE s.id_utilizador = ANY($1::bigint[]) AND s.expira_em > now() AND NOT u.password_temporaria`,
      [destinatarios],
    )
    for (let i = 0; i < rows.length; i += EM_PARALELO) {
      await Promise.all(
        rows.slice(i, i + EM_PARALELO).map(async (l) => {
          try {
            const token = String(l.token)
            const resultado = await enviarNativo(token, dados(LINGUAS.find((x) => x === l.lingua) ?? 'pt'), duracaoS)
            if (resultado === 'invalido') await db.consulta('DELETE FROM dispositivos_nativos WHERE token = $1', [token])
          } catch (erro) {
            console.error('[fcm] falhou um aviso:', (erro as Error).message)
          }
        }),
      )
    }
  } catch (erro) {
    console.error('[fcm] não foi possível avisar:', (erro as Error).message)
  }
}

/** A chamada já não toca (atendida, recusada ou terminada): os telemóveis calam-se. */
export function calarChamada(para: number, id: string): Promise<void> {
  return avisarNativos([para], () => ({ tipo: 'fim', chamada: id }), 60)
}

type Remetente = { id: number; nome: string; papel: string }

/** Avisa os dispositivos de `destinatarios` de uma mensagem nova. Nunca falha: só regista. */
export function notificarMensagem(remetente: Remetente, destinatarios: number[], tipo: 'texto' | 'voz'): Promise<void> {
  void avisarNativos(destinatarios, (l) => dadosNativos(remetente, tipo, `mensagens-${remetente.id}`, l), DIA_S)
  return avisar(remetente, destinatarios, tipo, `mensagens-${remetente.id}`)
}

/**
 * Avisa de uma chamada a tocar; `perdida` substitui esse aviso se ninguém atendeu.
 * `repetido`: só para os browsers (a app Android toca sem parar com um só aviso).
 */
export function notificarChamada(remetente: Remetente, para: number, tipo: 'chamada' | 'perdida', id?: string, repetido = false): Promise<void> {
  if (!repetido) void avisarNativos([para], (l) => dadosNativos(remetente, tipo, `chamada-${remetente.id}`, l, id), tipo === 'chamada' ? 40 : DIA_S)
  return avisar(remetente, [para], tipo, `chamada-${remetente.id}`, id)
}

const DIA_S = 24 * 60 * 60
const nomeRemetente = (r: Remetente) => (r.papel === 'admin' ? `Admin - ${r.nome}` : r.nome)

const dadosNativos = (r: Remetente, tipo: TipoAviso, etiqueta: string, lingua: Lingua, chamada?: string): DadosNativos => ({
  tipo,
  titulo: nomeRemetente(r),
  corpo: TEXTOS[lingua][tipo],
  url: `/mensagens?com=${r.id}`,
  etiqueta,
  ...(chamada ? { chamada } : {}),
})

async function avisar(remetente: Remetente, destinatarios: number[], tipo: TipoAviso, etiqueta: string, chamada?: string): Promise<void> {
  try {
    const db = await bd()
    const { rows } = await db.consulta(
      `SELECT endpoint, p256dh, auth, lingua FROM (
         SELECT p.*, row_number() OVER (PARTITION BY s.id_utilizador ORDER BY s.visto_em DESC) AS ordem
           FROM subscricoes_push p
           JOIN sessoes s ON s.id = p.id_sessao
           JOIN utilizadores u ON u.id = s.id_utilizador
          WHERE s.id_utilizador = ANY($1::bigint[]) AND s.expira_em > now() AND NOT u.password_temporaria
       ) x WHERE ordem <= ${MAX_POR_CONTA}`,
      [destinatarios],
    )
    if (!rows.length) return
    const vapid = await chavesVapid()
    const titulo = nomeRemetente(remetente)
    for (let i = 0; i < rows.length; i += EM_PARALELO) {
      await Promise.all(
        rows.slice(i, i + EM_PARALELO).map(async (l) => {
          const endpoint = String(l.endpoint)
          const lingua = LINGUAS.find((x) => x === l.lingua) ?? 'pt'
          const aviso: Aviso = {
            titulo,
            corpo: TEXTOS[lingua][tipo],
            url: `/mensagens?com=${remetente.id}`,
            etiqueta,
            ...(chamada
              ? {
                  chamada,
                  acoes: (['recusar', 'atender'] as const).map((action) => ({ action, title: BOTOES[lingua][action] })),
                }
              : {}),
          }
          try {
            await enviar({ endpoint, keys: { p256dh: String(l.p256dh), auth: String(l.auth) } }, aviso, vapid)
          } catch (erro) {
            const { statusCode, message } = erro as { statusCode?: number; message?: string }
            // 404/410: o dispositivo desinstalou a app ou retirou a autorização.
            if (statusCode === 404 || statusCode === 410) {
              await db.consulta('DELETE FROM subscricoes_push WHERE endpoint = $1', [endpoint])
            } else {
              console.error(`[push] falhou um aviso (${statusCode ?? 'rede'}):`, message)
            }
          }
        }),
      )
    }
  } catch (erro) {
    console.error('[push] não foi possível avisar:', (erro as Error).message)
  }
}
