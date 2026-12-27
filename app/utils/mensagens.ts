/** Messenger interno: tipos da API (`/api/mensagens`) e textos partilhados. */
import { traduzir as t } from '~/composables/useI18n'

export type ContactoMensagens = { id: number; nome: string; admin: boolean; partilha?: true; email?: string }
export type MensagemConversa = {
  id: number
  minha: boolean
  texto: string
  apagada: boolean
  /** Mensagem de voz (o som está em `/api/mensagens/audio/<id>`). */
  audio: { duracaoMs: number } | null
  /** Chamada de voz já terminada; 0 = não atendida. */
  chamada: { duracaoMs: number } | null
  lida: boolean
  destinatarios: number
  criadaEm: string
}
export type ConversaResumo = { contacto: ContactoMensagens; ultima: MensagemConversa | null; naoLidas: number }
export type ConversaAberta = {
  contacto: ContactoMensagens
  podeEnviar: boolean
  mensagens: MensagemConversa[]
  haMais: boolean
}

export const MAX_TEXTO_MENSAGEM = 2000
export const MENSAGENS_POR_PAGINA = 50
export const MAX_DURACAO_AUDIO_MS = 2 * 60 * 1000

/** «1:05» */
export function formatarDuracao(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Envia uma mensagem de voz a contas (ids) ou, só admin, a `'todos'`. */
export function enviarVoz(para: number[] | 'todos', som: Blob, duracaoMs: number): Promise<{ enviadas: number }> {
  return $fetch('/api/mensagens/voz', {
    method: 'POST',
    query: { para: para === 'todos' ? para : para.join(','), duracao: duracaoMs },
    headers: { 'content-type': 'application/octet-stream' },
    body: som,
  })
}

/** «Admin - Ana Costa» para os administradores; o nome para as outras contas. */
export function nomeContacto(c: ContactoMensagens): string {
  return c.admin ? t('mensagens.nomeAdmin', { nome: c.nome }) : c.nome
}

/** «Chamada de voz (1:05)», «Chamada não atendida» ou, para quem ligou, «Sem resposta». */
export function resumoChamada(m: MensagemConversa): string {
  if (m.chamada?.duracaoMs) return t('chamada.feita', { duracao: formatarDuracao(m.chamada.duracaoMs) })
  return t(m.minha ? 'chamada.semResposta' : 'chamada.perdida')
}

/** O que se mostra na lista das conversas: o fim da conversa numa linha. */
export function resumoMensagem(m: MensagemConversa): string {
  if (m.apagada) return t(m.minha ? 'mensagens.apagadaPorTi' : 'mensagens.apagada')
  if (m.chamada) return resumoChamada(m)
  const texto = m.audio ? t('mensagens.voz', { duracao: formatarDuracao(m.audio.duracaoMs) }) : m.texto
  return m.minha ? t('mensagens.tu', { texto }) : texto
}

/** Dia local de uma data ISO (`AAAA-MM-DD`), para separar as mensagens por dia. */
export function diaLocal(iso: string): string {
  const d = new Date(iso)
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

/** Contactos cujo nome ou email contém o texto (sem acentos nem maiúsculas). */
export function filtrarContactos(lista: ContactoMensagens[], procura: string): ContactoMensagens[] {
  const simples = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const termo = simples(procura.trim())
  return termo ? lista.filter((c) => simples(`${c.nome} ${c.email ?? ''}`).includes(termo)) : lista
}
