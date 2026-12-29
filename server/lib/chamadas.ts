/**
 * Chamadas de voz entre contas (as mesmas regras das mensagens: um admin liga a
 * qualquer conta; um user só liga a admins e a quem partilha os dados com ele).
 *
 * O som **não passa por aqui**: vai direto entre os dois browsers (WebRTC, cifrado).
 * O servidor só avisa quem está a ser chamado e passa os sinais de um lado ao outro.
 *
 * As chamadas e as ligações vivem em memória (há um só servidor): se ele reiniciar a
 * meio de uma chamada, o som continua, e só se perde o registo dela na conversa.
 *
 * - **Cliente**: cada separador/app aberta tem um id próprio e um canal de eventos
 *   (`/api/chamadas/eventos`). Uma chamada toca em todos os clientes de quem recebe e
 *   fica com o primeiro que a atender.
 * - Ao terminar fica na conversa como mensagem (`mensagens.chamada_ms`; 0 = não atendida).
 */
import { randomUUID } from 'node:crypto'
import { bd } from './bd'
import { cifrarDados, contextoMensagem } from './cifra-dados'
import type { Utilizador } from './contas'
import { ErroHttp } from './erros'
import { calarChamada, notificarChamada } from './notificacoes'
import { PARTILHAM_COM } from './partilha'

/** Tempo a tocar antes de desistir. */
export const TEMPO_A_TOCAR_MS = 45_000
/** Quem liga perdeu o canal (fechou a app): a chamada deixa de tocar. */
const ESPERA_QUEM_LIGA_MS = 10_000
/** Os dois perderam o canal durante a chamada: dá-a por terminada. */
const ESPERA_OS_DOIS_MS = 90_000
/** Repete o aviso push enquanto toca: no iPhone cada um só faz um som curto. */
const REPETIR_AVISO_MS = 5000
const MAX_CLIENTES_POR_CONTA = 20
/** Chamadas que um user (não admin) pode fazer por minuto. */
const MAX_POR_MINUTO = 6
const MAX_SINAL = 64 * 1024
const MAX_PENDENTES = 100

type Eu = Pick<Utilizador, 'id' | 'papel' | 'nome'>
export type MotivoFim = 'terminada' | 'recusada' | 'cancelada' | 'sem-resposta' | 'outro-dispositivo'
export type EventoChamada =
  /** Ao abrir o canal: as chamadas desta conta que ainda existem. */
  | { tipo: 'estado'; ids: string[] }
  | { tipo: 'chamada'; id: string; de: { id: number; nome: string; admin: boolean } }
  | { tipo: 'atendida'; id: string }
  | { tipo: 'sinal'; id: string; dados: unknown }
  | { tipo: 'fim'; id: string; motivo: MotivoFim }

type Ligacao = { idUtilizador: number; enviar: (e: EventoChamada) => void }
type Chamada = {
  id: string
  de: Eu
  para: number
  clienteDe: string
  /** Só depois de atendida. */
  clientePara: string | null
  atendidaEm: number
  relogio: ReturnType<typeof setTimeout>
  avisos: ReturnType<typeof setInterval>
}

const ligacoes = new Map<string, Ligacao>()
const chamadas = new Map<string, Chamada>()
/** Eventos para um cliente de uma chamada que está a refazer o canal. */
const pendentes = new Map<string, EventoChamada[]>()
const recentes = new Map<number, number[]>()

function validarCliente(cliente: unknown): string {
  if (typeof cliente !== 'string' || !/^[\w-]{16,64}$/.test(cliente)) throw new ErroHttp(400, 'Chamada inválida.')
  return cliente
}

function depois(ms: number, fn: () => void) {
  const relogio = setTimeout(fn, ms)
  relogio.unref?.()
  return relogio
}

const daConta = (c: Chamada, id: number) => c.de.id === id || c.para === id
const doCliente = (c: Chamada, cliente: string) => c.clienteDe === cliente || c.clientePara === cliente
const eventoChamada = (c: Chamada): EventoChamada => ({
  tipo: 'chamada',
  id: c.id,
  de: { id: c.de.id, nome: c.de.nome, admin: c.de.papel === 'admin' },
})

/** Para um cliente que está na chamada: se perdeu o canal, recebe-o quando voltar. */
function enviarA(cliente: string, evento: EventoChamada): void {
  const ligacao = ligacoes.get(cliente)
  if (ligacao) return ligacao.enviar(evento)
  const fila = pendentes.get(cliente) ?? []
  if (!fila.length) depois(ESPERA_OS_DOIS_MS, () => pendentes.delete(cliente))
  if (fila.length < MAX_PENDENTES) pendentes.set(cliente, [...fila, evento])
}

/** Para todos os clientes abertos de uma conta. Devolve a quantos chegou. */
function enviarAConta(id: number, evento: EventoChamada, exceto?: string | null): number {
  let n = 0
  for (const [cliente, l] of ligacoes) {
    if (l.idUtilizador !== id || cliente === exceto) continue
    l.enviar(evento)
    n++
  }
  return n
}

/** Abre o canal de um cliente. Devolve a função que o fecha. */
export function ligarCliente(eu: Eu, clienteBruto: unknown, enviar: (e: EventoChamada) => void): () => void {
  const cliente = validarCliente(clienteBruto)
  const anterior = ligacoes.get(cliente)
  if (anterior && anterior.idUtilizador !== eu.id) throw new ErroHttp(400, 'Chamada inválida.')
  if (!anterior && [...ligacoes.values()].filter((l) => l.idUtilizador === eu.id).length >= MAX_CLIENTES_POR_CONTA) {
    throw new ErroHttp(429, 'Demasiados pedidos. Tenta de novo daqui a pouco.')
  }
  const ligacao: Ligacao = { idUtilizador: eu.id, enviar }
  ligacoes.set(cliente, ligacao)

  enviar({ tipo: 'estado', ids: [...chamadas.values()].filter((c) => daConta(c, eu.id)).map((c) => c.id) })
  for (const evento of pendentes.get(cliente) ?? []) enviar(evento)
  pendentes.delete(cliente)
  // Abriu a app pelo aviso: a chamada ainda está a tocar.
  for (const c of chamadas.values()) if (c.para === eu.id && !c.clientePara) enviar(eventoChamada(c))

  return () => {
    // Já foi substituída por uma ligação mais recente do mesmo cliente.
    if (ligacoes.get(cliente) !== ligacao) return
    ligacoes.delete(cliente)
    for (const c of chamadas.values()) {
      if (!doCliente(c, cliente)) continue
      depois(c.clientePara ? ESPERA_OS_DOIS_MS : ESPERA_QUEM_LIGA_MS, () => {
        const abandonada = c.clientePara
          ? !ligacoes.has(c.clienteDe) && !ligacoes.has(c.clientePara)
          : !ligacoes.has(c.clienteDe)
        if (abandonada) void acabar(c, c.clientePara ? 'terminada' : 'cancelada')
      })
    }
  }
}

/** Servidores que ajudam os browsers a encontrarem-se (STUN) ou retransmitem o som (TURN). */
export function servidoresIce(): { urls: string[]; username?: string; credential?: string }[] {
  const lista = (v?: string) => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  const turn = lista(process.env.PM_TURN_URLS)
  return [
    { urls: ['stun:stun.l.google.com:19302'] },
    ...(turn.length
      ? [{ urls: turn, username: process.env.PM_TURN_UTILIZADOR ?? '', credential: process.env.PM_TURN_PASSWORD ?? '' }]
      : []),
  ]
}

/** Começa uma chamada. `toca`: há pelo menos um dispositivo com a app aberta. */
export async function ligar(eu: Eu, paraBruto: unknown, clienteBruto: unknown) {
  const cliente = validarCliente(clienteBruto)
  const para = Number(paraBruto)
  if (!Number.isSafeInteger(para) || para <= 0 || para === eu.id) throw new ErroHttp(400, 'Escolhe a quem ligar.')
  if (ligacoes.get(cliente)?.idUtilizador !== eu.id) {
    throw new ErroHttp(409, 'A ligação ao servidor ainda não está pronta. Tenta de novo.')
  }
  const db = await bd()
  const { rows } = await db.consulta(
    `SELECT papel, id IN ${PARTILHAM_COM} AS partilha FROM utilizadores WHERE id = $2`,
    [eu.id, para],
  )
  // Um user não fica a saber que contas existem: a resposta é a mesma.
  if (eu.papel !== 'admin' && rows[0]?.papel !== 'admin' && rows[0]?.partilha !== true) {
    throw new ErroHttp(403, 'Só podes ligar ao administrador e a quem partilha os dados contigo.')
  }
  if (!rows[0]) throw new ErroHttp(400, 'Escolhe a quem ligar.')

  const agora = Date.now()
  const minhas = (recentes.get(eu.id) ?? []).filter((t) => t > agora - 60_000)
  if (eu.papel !== 'admin' && minhas.length >= MAX_POR_MINUTO) throw new ErroHttp(429, 'Estás a ligar demasiadas vezes. Espera um pouco.')
  for (const c of chamadas.values()) {
    if (doCliente(c, cliente)) throw new ErroHttp(409, 'Já estás numa chamada.')
    if (daConta(c, para)) throw new ErroHttp(409, 'A pessoa está noutra chamada. Tenta mais tarde.')
  }
  recentes.set(eu.id, [...minhas, agora])

  const chamada: Chamada = {
    id: randomUUID(),
    de: { id: eu.id, nome: eu.nome, papel: eu.papel },
    para,
    clienteDe: cliente,
    clientePara: null,
    atendidaEm: 0,
    relogio: depois(TEMPO_A_TOCAR_MS, () => void acabar(chamada, 'sem-resposta')),
    avisos: setInterval(() => void notificarChamada(chamada.de, para, 'chamada', chamada.id, true), REPETIR_AVISO_MS),
  }
  chamada.avisos.unref?.()
  chamadas.set(chamada.id, chamada)
  const toca = enviarAConta(para, eventoChamada(chamada)) > 0
  void notificarChamada(eu, para, 'chamada', chamada.id)
  return { id: chamada.id, toca, iceServers: servidoresIce() }
}

/** A chamada ainda toca para esta conta (nem atendida nem terminada). */
export function estaATocar(eu: Pick<Eu, 'id'>, id: unknown): boolean {
  const c = chamadas.get(String(id))
  return !!c && c.para === eu.id && !c.clientePara
}

function obter(eu: Eu, id: unknown): Chamada {
  const c = chamadas.get(String(id))
  if (!c || !daConta(c, eu.id)) throw new ErroHttp(404, 'A chamada já terminou.')
  return c
}

export function atender(eu: Eu, id: unknown, clienteBruto: unknown) {
  const cliente = validarCliente(clienteBruto)
  const c = obter(eu, id)
  if (c.para !== eu.id || c.clientePara || ligacoes.get(cliente)?.idUtilizador !== eu.id) {
    throw new ErroHttp(409, 'A chamada já terminou.')
  }
  clearTimeout(c.relogio)
  clearInterval(c.avisos)
  c.clientePara = cliente
  c.atendidaEm = Date.now()
  void calarChamada(c.para, c.id)
  enviarA(c.clienteDe, { tipo: 'atendida', id: c.id })
  enviarAConta(c.para, { tipo: 'fim', id: c.id, motivo: 'outro-dispositivo' }, cliente)
  return { iceServers: servidoresIce() }
}

/** Passa um sinal WebRTC (oferta, resposta ou caminho de rede) ao outro lado. */
export function passarSinal(eu: Eu, id: unknown, clienteBruto: unknown, dados: unknown): void {
  const cliente = validarCliente(clienteBruto)
  const c = obter(eu, id)
  if (!c.clientePara || !doCliente(c, cliente)) throw new ErroHttp(404, 'A chamada já terminou.')
  // O cliente tem de ser o do próprio (os ids não são segredo para o outro lado).
  if (cliente !== (eu.id === c.de.id ? c.clienteDe : c.clientePara)) throw new ErroHttp(404, 'A chamada já terminou.')
  if (!dados || typeof dados !== 'object' || JSON.stringify(dados).length > MAX_SINAL) {
    throw new ErroHttp(400, 'Chamada inválida.')
  }
  enviarA(cliente === c.clienteDe ? c.clientePara : c.clienteDe, { tipo: 'sinal', id: c.id, dados })
}

/** Desliga, cancela (quem ligou) ou recusa (quem recebe). Repetir não faz mal. */
export async function terminar(eu: Eu, id: unknown, clienteBruto: unknown): Promise<void> {
  const cliente = validarCliente(clienteBruto)
  const c = chamadas.get(String(id))
  if (!c || !daConta(c, eu.id)) return
  // Depois de atendida, só os dois dispositivos que estão nela a desligam.
  if (c.clientePara && !doCliente(c, cliente)) return
  await acabar(c, c.clientePara ? 'terminada' : eu.id === c.de.id ? 'cancelada' : 'recusada')
}

async function acabar(c: Chamada, motivo: MotivoFim): Promise<void> {
  if (!chamadas.delete(c.id)) return
  clearTimeout(c.relogio)
  clearInterval(c.avisos)
  const fim: EventoChamada = { tipo: 'fim', id: c.id, motivo }
  enviarA(c.clienteDe, fim)
  if (c.clientePara) enviarA(c.clientePara, fim)
  else {
    enviarAConta(c.para, fim)
    void calarChamada(c.para, c.id)
  }

  const perdida = motivo === 'cancelada' || motivo === 'sem-resposta'
  try {
    const db = await bd()
    const duracao = c.atendidaEm ? Math.max(Date.now() - c.atendidaEm, 1) : 0
    // Só uma chamada perdida fica por ler.
    await db.consulta(
      `INSERT INTO mensagens (id_remetente, id_destinatario, texto, chamada_ms, lida_em)
       VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN NULL ELSE now() END)`,
      [c.de.id, c.para, cifrarDados(new Uint8Array(), contextoMensagem(c.de.id, c.para)), Math.min(duracao, 2 ** 31 - 1), perdida],
    )
  } catch (erro) {
    console.error('[chamadas] não foi possível registar a chamada:', (erro as Error).message)
  }
  if (perdida) void notificarChamada(c.de, c.para, 'perdida')
}

/** Só para os testes. */
export function limparChamadas(): void {
  for (const c of chamadas.values()) {
    clearTimeout(c.relogio)
    clearInterval(c.avisos)
  }
  for (const m of [chamadas, ligacoes, pendentes, recentes]) m.clear()
}
