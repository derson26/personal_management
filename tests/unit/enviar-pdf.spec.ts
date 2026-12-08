import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { definirBd, executorPglite } from '../../server/lib/bd'
import { registarUtilizador } from '../../server/lib/contas'
import { definirEnvioEmail, type Email } from '../../server/lib/email'
import { emailDoPdf, enviarPdfPorEmail, limparEnviosPdf, nomeSeguro } from '../../server/lib/enviar-pdf'

const opcoes = { timeout: 30_000 }
let enviados: Email[] = []
const PDF = Buffer.from('%PDF-1.7\n%conteudo de teste\n%%EOF')
const pdf64 = PDF.toString('base64')

beforeEach(async () => {
  enviados = []
  limparEnviosPdf()
  definirEnvioEmail(async (email) => {
    enviados.push(email)
  })
  definirBd(await executorPglite())
}, 30_000)

afterEach(() => definirEnvioEmail())

describe('enviar o PDF de um dashboard por email', opcoes, () => {
  it('envia para o email da própria conta, com o PDF em anexo', async () => {
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const para = await enviarPdfPorEmail(u.id, { pdf: pdf64, nome: 'analise-gastos-11-2026.pdf', titulo: 'Análise de Gastos', lingua: 'pt' })
    expect(para).toBe('ana@x.pt')
    expect(enviados).toHaveLength(1)
    expect(enviados[0]!.para).toBe('ana@x.pt')
    expect(enviados[0]!.assunto).toContain('Análise de Gastos')
    expect(enviados[0]!.anexos).toHaveLength(1)
    expect(enviados[0]!.anexos![0]!.nome).toBe('analise-gastos-11-2026.pdf')
    expect(Buffer.from(enviados[0]!.anexos![0]!.conteudo)).toEqual(PDF)
  })

  it('recusa o que não é PDF e limita os envios por hora', async () => {
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    await expect(enviarPdfPorEmail(u.id, { pdf: Buffer.from('<html>').toString('base64') })).rejects.toMatchObject({ statusCode: 400 })
    await expect(enviarPdfPorEmail(u.id, { pdf: '' })).rejects.toMatchObject({ statusCode: 400 })
    for (let i = 0; i < 20; i++) await enviarPdfPorEmail(u.id, { pdf: pdf64 })
    await expect(enviarPdfPorEmail(u.id, { pdf: pdf64 })).rejects.toMatchObject({ statusCode: 429 })
    expect(enviados).toHaveLength(20)
  })

  it('falha no envio devolve 502', async () => {
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    definirEnvioEmail(async () => {
      throw new Error('sem rede')
    })
    await expect(enviarPdfPorEmail(u.id, { pdf: pdf64 })).rejects.toMatchObject({ statusCode: 502 })
  })

  it('nome do ficheiro seguro e email na língua pedida, com o título escapado', () => {
    expect(nomeSeguro('../Análise «x»/y.pdf')).toBe('Analise-x-y.pdf')
    expect(nomeSeguro('')).toBe('relatorio.pdf')
    const en = emailDoPdf('Ana', '<b>Gastos</b>', 'en')
    expect(en.texto).toContain('Attached is the PDF')
    expect(en.html).toContain('&lt;b&gt;Gastos&lt;/b&gt;')
  })
})
