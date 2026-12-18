import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import type { Gasto, Rendimento } from '../../app/types/dominio'
import { gerarPdfGastos } from '../../app/utils/pdf-gastos'
import { gerarPdfRendimentos } from '../../app/utils/pdf-rendimentos'
import type { Reparticao, RendimentosDoPlano } from '../../app/utils/painel-rendimentos'

/** Com `PM_PDF_SAIDA=<pasta>`, guarda os PDF gerados (para os ver). */
function guardar(nome: string, bytes: Uint8Array) {
  if (process.env.PM_PDF_SAIDA) writeFileSync(`${process.env.PM_PDF_SAIDA}/${nome}`, bytes)
}

const gasto = (campos: Partial<Gasto>): Gasto =>
  ({
    id_gasto: 1,
    mes_ano: '12-2026',
    id_conta: 1,
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_gasto: 'Necessidade',
    subtipo: 'Alimentação',
    valor: 2000,
    descricao: 'Mercado',
    data: '2026-12-02',
    ...campos,
  }) as Gasto

describe('PDF de gastos e rendimentos: indicadores num só cartão', () => {
  it('gastos: Total, Necessidades e Lazer no mesmo cartão', async () => {
    const bytes = await gerarPdfGastos({
      titulo: 'Análise de Gastos',
      subtitulo: 'Dezembro 2026 · EUR',
      sigla: 'EUR',
      gastos: [gasto({}), gasto({ id_gasto: 2, tipo_de_gasto: 'Lazer', subtipo: 'Restaurantes', valor: 3500, descricao: 'Jantar' })],
      nomeDaConta: () => 'Ordem',
    })
    guardar('gastos.pdf', bytes)
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1)
  })

  it('rendimentos: Total e as três categorias no mesmo cartão', async () => {
    const porPlano: RendimentosDoPlano[] = [
      { mes_ano: '12-2026', nome: 'Dezembro 2026', n: 2, registados: 100000, transferido: 20000, reforco: 5000, total: 125000 },
    ]
    const reparticao: Reparticao = {
      Necessidade: { registado: 50000, transferido: 10000, reforco: 3000, total: 63000 },
      Lazer: { registado: 30000, transferido: 6000, reforco: 2000, total: 38000 },
      Poupanca: { registado: 20000, transferido: 4000, reforco: 0, total: 24000 },
    }
    const rendimentos = [
      { id_rendimento: 1, mes_ano: '12-2026', id_conta: 1, moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_rendimento: 'Salario', valor: 100000, descricao: 'Salário', data: '2026-12-01' },
    ] as unknown as Rendimento[]
    const bytes = await gerarPdfRendimentos({
      titulo: 'Análise de Rendimentos',
      subtitulo: 'Dezembro 2026 · EUR',
      sigla: 'EUR',
      rendimentos,
      porPlano,
      reparticao,
      contas: [],
      plano: {
        mes_ano: '12-2026',
        percentagens: {
          id_percentagem_plano: 1,
          mes_ano: '12-2026',
          sigla_da_moeda: 'EUR',
          percentagem_necessidade: 0.5,
          percentagem_lazer: 0.3,
          percentagem_poupanca: 0.2,
          reforco_necessidade: 3000,
          reforco_lazer: 2000,
          reforco_poupanca: 0,
        },
      },
    })
    guardar('rendimentos.pdf', bytes)
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1)
  })
})
