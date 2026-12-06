import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import type { Conta } from '../../app/types/dominio'
import { gerarPdfContas } from '../../app/utils/pdf-contas'
import { gruposPorTipo, indicadoresContas, ordenarContasPorTipo, poupancaInvestimento } from '../../app/utils/painel-contas'
import { criarPdfPainel } from '../../app/utils/pdf-painel'

function conta(campos: Partial<Conta> = {}): Conta {
  return {
    id_conta: 1,
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    subtipo_de_conta: null,
    iban_id: 'PT50',
    valor: 100000,
    valor_investido: 0,
    valor_atual: 0,
    nome: 'Conta',
    id_conta_mae: null,
    ...campos,
  }
}

describe('PDF em painel das contas', () => {
  it('ordena as contas por categoria e nome e agrupa-as por categoria', () => {
    const contas = [
      conta({ id_conta: 1, tipo_de_conta: 'Refeição', nome: 'R' }),
      conta({ id_conta: 2, nome: 'B' }),
      conta({ id_conta: 3, tipo_de_conta: 'Carteira', nome: 'Bolso' }),
      conta({ id_conta: 4, nome: 'A' }),
    ]
    expect(ordenarContasPorTipo(contas).map((c) => c.nome)).toEqual(['A', 'B', 'Bolso', 'R'])
    expect(gruposPorTipo(contas).map((g) => g.contas.length)).toEqual([2, 1, 1])
  })

  it('Poupança / Investimento: soma das Poupanças e do total investido', () => {
    const contas = [
      conta({ id_conta: 1, valor: 100000 }),
      conta({ id_conta: 2, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', valor: 50000 }),
      conta({ id_conta: 3, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Investimento', valor: 1000, valor_atual: 9000 }),
      conta({ id_conta: 4, tipo_de_conta: 'Investimento', valor: 2000, valor_investido: 7000, valor_atual: 8000 }),
    ]
    expect(poupancaInvestimento(contas)).toEqual({ poupancas: 60000, investido: 10000, total: 70000, existe: true })
    const fmt = (v: number, s: string) => `${v} ${s}`
    const cartao = indicadoresContas(contas, 'EUR', fmt).find((c) => c.id === 'poupanca-investimento')!
    expect(cartao.rotulo).toBe('Poupança / Investimento')
    expect(cartao.valor).toBe('70000 EUR')
    expect(cartao.linhas.map((l) => [l.rotulo, l.valor])).toEqual([['Poupanças', '60000 EUR'], ['Total investido', '10000 EUR']])
    // O 3.º cartão é sempre a Conta à Ordem, mesmo quando a Poupança tem mais.
    const stn = [
      conta({ id_conta: 5, sigla_da_moeda: 'STN', valor: 130700 }),
      conta({ id_conta: 6, sigla_da_moeda: 'STN', tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', valor: 2000000 }),
    ]
    const cartoes = indicadoresContas(stn, 'STN', fmt)
    expect(cartoes.map((c) => c.id)).toEqual(['total-geral', 'poupanca-investimento', 'conta-ordem'])
    expect(cartoes[2]!.rotulo).toBe('Conta à Ordem')
    expect(cartoes[2]!.valor).toBe('130700 STN')
    expect(cartoes[2]!.linhas.map((l) => l.valor)).toEqual(['1', '6,1%'])
    // Sem contas à Ordem, o cartão aparece a 0.
    const semOrdem = indicadoresContas([stn[1]!], 'STN', fmt).find((c) => c.id === 'conta-ordem')!
    expect(semOrdem.valor).toBe('0 STN')
    // Sem contas Poupança nem Investimento, não há cartão.
    expect(indicadoresContas([conta()], 'EUR', fmt).some((c) => c.id === 'poupanca-investimento')).toBe(false)
  })

  it('gera o PDF das contas (várias páginas com muitas contas) e sem contas', async () => {
    const muitas = Array.from({ length: 30 }, (_, i) =>
      conta({ id_conta: i + 1, nome: `Conta ${i} 🏦`, tipo_de_conta: i % 5 ? 'Ordem' : 'Investimento', valor_investido: 1000, valor_atual: 1500 }),
    )
    const doc = await PDFDocument.load(await gerarPdfContas('Contas bancárias', muitas, 'EUR'))
    expect(doc.getPageCount()).toBeGreaterThan(1)
    const vazio = await gerarPdfContas('Contas bancárias', [], 'EUR')
    expect(String.fromCharCode(...vazio.slice(0, 5))).toBe('%PDF-')
  })

  it('o construtor desenha indicadores, tabela, aviso e contas', async () => {
    const painel = await criarPdfPainel('Título muito comprido '.repeat(6), { subtitulo: 'Sub', direita: '3 contas', formatar: (v, s) => `${v} ${s}` })
    painel.indicadores([{ rotulo: 'Total', valor: '1 EUR', linhas: [{ rotulo: 'a', valor: 'b' }] }])
    painel.aviso('Atenção ≈ →')
    painel.tabela('Tabela', [{ titulo: 'A' }, { titulo: 'B', direita: true }], [{ celulas: ['x'.repeat(200), '1'] }, { celulas: ['Total', '1'], total: true }])
    painel.contas([{ titulo: 'Grupo', contas: [conta({ tipo_de_conta: 'Investimento', valor_atual: 10 })] }])
    const doc = await PDFDocument.load(await painel.guardar())
    expect(doc.getPageCount()).toBe(1)
  })
})
