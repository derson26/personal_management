import { describe, expect, it } from 'vitest'
import type { Conta } from '../../app/types/dominio'
import { formatarValorRelatorio, gerarRelatorio, totaisRelatorioPorMoeda } from '../../app/utils/relatorio'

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

describe('relatório PDF (gerarRelatorio)', () => {
  it('gera um PDF válido com contas', async () => {
    const bytes = await gerarRelatorio([
      conta({ id_conta: 1, nome: 'Ordem' }),
      conta({ id_conta: 2, tipo_de_conta: 'Investimento', nome: 'Corretora', valor_atual: 50000 }),
    ])

    const assinatura = String.fromCharCode(...bytes.slice(0, 5))
    expect(assinatura).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(1000)
  })

  it('gera um PDF válido mesmo sem contas', async () => {
    const bytes = await gerarRelatorio([])
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('formata o valor com separador de milhares e sinal', () => {
    expect(formatarValorRelatorio(123456789, 'EUR')).toBe('1 234 567,89 EUR')
    expect(formatarValorRelatorio(-2500, 'STN')).toBe('-25,00 STN')
    expect(formatarValorRelatorio(5, 'EUR')).toBe('0,05 EUR')
  })

  it('totaliza por moeda: saldo + valor atual das contas de investimento', () => {
    const totais = totaisRelatorioPorMoeda([
      conta({ id_conta: 1, valor: 1000 }),
      conta({ id_conta: 2, tipo_de_conta: 'Investimento', valor: 500, valor_atual: 9000 }),
      conta({ id_conta: 3, tipo_de_conta: 'Poupança', subtipo_de_conta: 'Poupança Normal', valor: 200, valor_atual: 7777 }),
      conta({ id_conta: 4, sigla_da_moeda: 'USD', valor: 300 }),
    ])
    expect(totais).toEqual([
      { sigla: 'EUR', contas: 3, saldo: 1700, atual: 9000, total: 10700 },
      { sigla: 'USD', contas: 1, saldo: 300, atual: 0, total: 300 },
    ])
  })

  it('gera várias páginas com muitas contas e nomes com caracteres fora do WinAnsi', async () => {
    const muitas = Array.from({ length: 40 }, (_, i) => conta({ id_conta: i + 1, nome: `Conta ${i} 🏦` }))
    const bytes = await gerarRelatorio(muitas)
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThan(1)
  })
})
