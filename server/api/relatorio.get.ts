import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

type LinhaConta = {
  nome: string
  tipo_de_conta: string
  subtipo_de_conta: string | null
  valor: number
  valor_atual: number
  sigla_da_moeda: string
}

const LARGURA = 595.28 // A4
const ALTURA = 841.89
const MARGEM = 48
const ALTURA_LINHA = 18

const ORDEM_TIPOS = ['Ordem', 'Poupança', 'Investimento', 'Refeição']
const NOMES_TIPO: Record<string, string> = {
  Ordem: 'Contas à Ordem',
  Poupança: 'Contas Poupança',
  Investimento: 'Contas de Investimento',
  Refeição: 'Contas Refeição',
}

/** "AAAA-MM-DD" -> "dd/mm/aaaa". */
function formatarData(data: string): string {
  const [ano, mes, dia] = data.split('-')
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : data
}

/** Cêntimos -> "1 234,56 EUR" (com sinal quando negativo). */
function formatarValor(centimos: number, sigla: string): string {
  const sinal = centimos < 0 ? '-' : ''
  const valor = (Math.abs(centimos) / 100).toFixed(2).replace('.', ',')
  return `${sinal}${valor} ${sigla}`
}

/** Conta "de investimento": tipo Investimento ou Poupança Investimento. */
function ehInvestimento(conta: LinhaConta): boolean {
  return (
    conta.tipo_de_conta === 'Investimento' ||
    (conta.tipo_de_conta === 'Poupança' && conta.subtipo_de_conta === 'Poupança Investimento')
  )
}

/**
 * GET /api/relatorio -> relatório PDF dos saldos bancários atuais: o saldo de
 * cada conta (agrupado por tipo), o valor atual das contas de investimento e o
 * total por moeda (saldo + valor atual).
 */
export default defineEventHandler(async (event) => {
  const db = useDatabase()

  const contas = db
    .prepare(
      `SELECT nome, tipo_de_conta, subtipo_de_conta, valor, valor_atual, sigla_da_moeda
       FROM Conta
       ORDER BY CASE tipo_de_conta
         WHEN 'Ordem' THEN 1 WHEN 'Poupança' THEN 2 WHEN 'Investimento' THEN 3 WHEN 'Refeição' THEN 4 ELSE 5 END,
         nome COLLATE NOCASE`,
    )
    .all() as LinhaConta[]

  const pdfDoc = await PDFDocument.create()
  const fonte = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const fonteNegrito = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  const agora = new Date()
  const dataFicheiro = agora.toISOString().slice(0, 10)
  const subtitulo = `Gerado em ${formatarData(dataFicheiro)} às ${agora.toTimeString().slice(0, 5)}`

  const colNome = MARGEM
  const colValor = LARGURA - MARGEM

  let pagina = pdfDoc.addPage([LARGURA, ALTURA])
  let y = ALTURA - MARGEM

  function novaPagina() {
    pagina = pdfDoc.addPage([LARGURA, ALTURA])
    y = ALTURA - MARGEM
  }

  pagina.drawText('Relatório de Saldos Bancários', { x: MARGEM, y, size: 18, font: fonteNegrito })
  y -= 22
  pagina.drawText(subtitulo, { x: MARGEM, y, size: 9, font: fonte })
  y -= 30

  if (!contas.length) {
    pagina.drawText('Sem contas registadas.', { x: MARGEM, y, size: 10, font: fonte })
    const bytes = await pdfDoc.save()
    setHeader(event, 'Content-Type', 'application/pdf')
    setHeader(event, 'Content-Disposition', `attachment; filename="saldos-bancarios-${dataFicheiro}.pdf"`)
    return new Uint8Array(bytes)
  }

  const contasPorTipo = new Map<string, LinhaConta[]>()
  for (const conta of contas) {
    contasPorTipo.set(conta.tipo_de_conta, [...(contasPorTipo.get(conta.tipo_de_conta) ?? []), conta])
  }

  // Totais por moeda: saldo bancário e valor atual (só contas de investimento).
  const saldoPorMoeda = new Map<string, number>()
  const atualPorMoeda = new Map<string, number>()
  for (const conta of contas) {
    saldoPorMoeda.set(conta.sigla_da_moeda, (saldoPorMoeda.get(conta.sigla_da_moeda) ?? 0) + conta.valor)
    if (ehInvestimento(conta)) {
      atualPorMoeda.set(conta.sigla_da_moeda, (atualPorMoeda.get(conta.sigla_da_moeda) ?? 0) + conta.valor_atual)
    }
  }

  for (const tipo of ORDEM_TIPOS) {
    const doTipo = contasPorTipo.get(tipo) ?? []
    if (!doTipo.length) continue

    if (y < MARGEM + 48) novaPagina()
    const tituloTipo = NOMES_TIPO[tipo] ?? tipo
    pagina.drawText(tituloTipo, { x: MARGEM, y, size: 11, font: fonteNegrito })
    y -= ALTURA_LINHA

    for (const conta of doTipo) {
      if (y < MARGEM + ALTURA_LINHA) {
        novaPagina()
        pagina.drawText(tituloTipo, { x: MARGEM, y, size: 11, font: fonteNegrito })
        y -= ALTURA_LINHA
      }

      const saldo = formatarValor(conta.valor, conta.sigla_da_moeda)
      pagina.drawText(conta.nome, { x: colNome + 12, y, size: 9, font: fonte })
      pagina.drawText(saldo, { x: colValor - fonte.widthOfTextAtSize(saldo, 9), y, size: 9, font: fonte })
      y -= ALTURA_LINHA

      if (ehInvestimento(conta)) {
        if (y < MARGEM + ALTURA_LINHA) novaPagina()
        const atual = formatarValor(conta.valor_atual, conta.sigla_da_moeda)
        pagina.drawText('Valor atual', { x: colNome + 26, y, size: 8, font: fonte })
        pagina.drawText(atual, { x: colValor - fonte.widthOfTextAtSize(atual, 8), y, size: 8, font: fonte })
        y -= ALTURA_LINHA
      }
    }

    y -= 6
  }

  if (y < MARGEM + 60) novaPagina()

  const linhaY = y + 12
  pagina.drawLine({
    start: { x: MARGEM, y: linhaY },
    end: { x: LARGURA - MARGEM, y: linhaY },
    thickness: 1,
    color: rgb(0.3, 0.3, 0.3),
  })
  y -= 4

  const moedas = new Set([...saldoPorMoeda.keys(), ...atualPorMoeda.keys()])
  for (const sigla of moedas) {
    if (y < MARGEM + ALTURA_LINHA) novaPagina()

    const saldo = saldoPorMoeda.get(sigla) ?? 0
    const atual = atualPorMoeda.get(sigla) ?? 0
    const total = saldo + atual

    const textoSaldo = `Total saldo ${sigla}`
    const valorSaldo = formatarValor(saldo, sigla)
    pagina.drawText(textoSaldo, { x: MARGEM, y, size: 10, font: fonteNegrito })
    pagina.drawText(valorSaldo, {
      x: colValor - fonteNegrito.widthOfTextAtSize(valorSaldo, 10),
      y,
      size: 10,
      font: fonteNegrito,
    })
    y -= ALTURA_LINHA

    if (atual !== 0) {
      const textoAtual = `Total valor atual ${sigla}`
      const valorAtual = formatarValor(atual, sigla)
      pagina.drawText(textoAtual, { x: MARGEM, y, size: 10, font: fonteNegrito })
      pagina.drawText(valorAtual, {
        x: colValor - fonteNegrito.widthOfTextAtSize(valorAtual, 10),
        y,
        size: 10,
        font: fonteNegrito,
      })
      y -= ALTURA_LINHA

      const textoTotal = `Total ${sigla}`
      const valorTotal = formatarValor(total, sigla)
      pagina.drawText(textoTotal, { x: MARGEM, y, size: 11, font: fonteNegrito })
      pagina.drawText(valorTotal, {
        x: colValor - fonteNegrito.widthOfTextAtSize(valorTotal, 11),
        y,
        size: 11,
        font: fonteNegrito,
      })
      y -= ALTURA_LINHA
    }
  }

  const bytes = await pdfDoc.save()

  setHeader(event, 'Content-Type', 'application/pdf')
  setHeader(event, 'Content-Disposition', `attachment; filename="saldos-bancarios-${dataFicheiro}.pdf"`)
  return new Uint8Array(bytes)
})
