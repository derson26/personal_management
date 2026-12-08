/**
 * Envia por email (para a própria conta) o PDF de um dashboard — Gastos,
 * Rendimentos, Contas, Desafio, ... — gerado no browser com o pdf-lib.
 *
 * Só para o email da conta com sessão (nunca para outro endereço), no máximo
 * `MAX_ENVIOS_HORA` por conta numa hora e `MAX_BYTES` por PDF.
 */
import { bd } from './bd'
import { enviarEmail } from './email'
import { ErroHttp } from './erros'

export const MAX_BYTES_PDF = 8 * 1024 * 1024
const MAX_ENVIOS_HORA = 20
const JANELA_MS = 60 * 60 * 1000

export const ERRO_PDF_INVALIDO = 'O PDF é inválido.'
export const ERRO_PDF_GRANDE = 'O PDF é demasiado grande para enviar por email.'
export const ERRO_ENVIOS_A_MAIS = 'Já enviaste muitos emails. Tenta daqui a uma hora.'

/** Envios recentes por conta (em memória; chega para uma instância). */
const envios = new Map<number, number[]>()

export function limparEnviosPdf(): void {
  envios.clear()
}

type Lingua = 'pt' | 'en' | 'fr' | 'de'

const TEXTOS: Record<Lingua, { ola: (n: string) => string; corpo: (titulo: string) => string; fim: string }> = {
  pt: {
    ola: (n) => `Olá ${n},`,
    corpo: (t) => `Segue em anexo o PDF «${t}», tal como estava na app no momento do envio.`,
    fim: 'Enviado a teu pedido pela Personal Management.',
  },
  en: {
    ola: (n) => `Hi ${n},`,
    corpo: (t) => `Attached is the PDF “${t}”, as it was in the app when you sent it.`,
    fim: 'Sent at your request by Personal Management.',
  },
  fr: {
    ola: (n) => `Bonjour ${n},`,
    corpo: (t) => `Voici en pièce jointe le PDF « ${t} », tel qu’il était dans l’app au moment de l’envoi.`,
    fim: 'Envoyé à ta demande par Personal Management.',
  },
  de: {
    ola: (n) => `Hallo ${n},`,
    corpo: (t) => `Im Anhang findest du das PDF „${t}“, so wie es beim Senden in der App war.`,
    fim: 'Auf deinen Wunsch von Personal Management gesendet.',
  },
}

const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Nome de ficheiro seguro (letras, números, `-`, `_` e `.`), sempre `.pdf`. */
export function nomeSeguro(nome: unknown): string {
  const base = (typeof nome === 'string' ? nome : '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\.pdf$/i, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 100)
  return `${base || 'relatorio'}.pdf`
}

export function emailDoPdf(nome: string, titulo: string, lingua: unknown) {
  const tx = TEXTOS[(['pt', 'en', 'fr', 'de'] as const).find((l) => l === lingua) ?? 'pt']
  const texto = `${tx.ola(nome)}\n\n${tx.corpo(titulo)}\n\n${tx.fim}\n`
  const html = `<div style="font-family:Arial,sans-serif;max-width:32rem;color:#1e293b">
<p>${escapar(tx.ola(nome))}</p>
<p>${escapar(tx.corpo(titulo))}</p>
<p style="font-size:12px;color:#64748b">${escapar(tx.fim)}</p>
</div>`
  return { assunto: `${titulo} — Personal Management`, texto, html }
}

/** Lê o PDF (base64) e confirma que é mesmo um PDF dentro do tamanho permitido. */
export function lerPdf(base64: unknown): Uint8Array {
  if (typeof base64 !== 'string' || !base64) throw new ErroHttp(400, ERRO_PDF_INVALIDO)
  if (base64.length > Math.ceil((MAX_BYTES_PDF * 4) / 3) + 4) throw new ErroHttp(413, ERRO_PDF_GRANDE)
  const bytes = new Uint8Array(Buffer.from(base64, 'base64'))
  if (bytes.length > MAX_BYTES_PDF) throw new ErroHttp(413, ERRO_PDF_GRANDE)
  if (Buffer.from(bytes.subarray(0, 5)).toString('latin1') !== '%PDF-') throw new ErroHttp(400, ERRO_PDF_INVALIDO)
  return bytes
}

/** Envia o PDF para o email da conta. Devolve o email de destino. */
export async function enviarPdfPorEmail(
  idUtilizador: number,
  dados: { pdf?: unknown; nome?: unknown; titulo?: unknown; lingua?: unknown },
): Promise<string> {
  const bytes = lerPdf(dados.pdf)
  const titulo = (typeof dados.titulo === 'string' ? dados.titulo.trim() : '').slice(0, 150) || 'Relatório'
  const agora = Date.now()
  const recentes = (envios.get(idUtilizador) ?? []).filter((t) => agora - t < JANELA_MS)
  if (recentes.length >= MAX_ENVIOS_HORA) throw new ErroHttp(429, ERRO_ENVIOS_A_MAIS)

  const db = await bd()
  const { rows } = await db.consulta('SELECT email, nome FROM utilizadores WHERE id = $1', [idUtilizador])
  const utilizador = rows[0]
  if (!utilizador) throw new ErroHttp(401, 'Sessão inválida.')
  const para = String(utilizador.email)

  recentes.push(agora)
  envios.set(idUtilizador, recentes)
  try {
    await enviarEmail({
      para,
      ...emailDoPdf(String(utilizador.nome), titulo, dados.lingua),
      anexos: [{ nome: nomeSeguro(dados.nome), conteudo: bytes }],
    })
  } catch (erro) {
    console.error('[email] falhou o envio do PDF:', (erro as Error).message)
    throw new ErroHttp(502, 'Não foi possível enviar o email. Tenta mais tarde.')
  }
  return para
}
