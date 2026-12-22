import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import type { Conta, Desafio, Gasto, PercentagensPlano, Plano, Rendimento } from '../../app/types/dominio'
import { calcularPlanos, type ResumoPlano } from '../../app/utils/plano'
import { rendimentosPorPlano, reparticaoPorCategoria } from '../../app/utils/painel-rendimentos'
import {
  dadosDesafio,
  dadosRelatorioFinanceiro,
  textoPercentagem,
} from '../../app/utils/relatorio-financeiro'
import { gerarPdfRelatorioFinanceiro } from '../../app/utils/pdf-relatorio-financeiro'

const plano = (mes_ano: string, sigla = 'EUR', estado: Plano['estado'] = 'Anterior'): Plano => ({
  id_plano: `${mes_ano}|${sigla}`,
  mes_ano,
  moeda: sigla === 'EUR' ? 'Euro' : 'Dobra',
  sigla_da_moeda: sigla,
  estado,
})

const categoria = (tipo: string, percentagem: number, orcado: number, gasto: number) => ({
  tipo,
  percentagem,
  base: orcado,
  reforco: 0,
  gasto,
  transferido: 0,
  orcado,
  restante: orcado - gasto,
  progresso: 0,
})

const resumo = (id: string, registado: number, transferido: number, cats: ReturnType<typeof categoria>[]) =>
  ({
    id_plano: id,
    rendimentoRegistado: registado,
    rendimentoTransferido: transferido,
    rendimentoTotal: registado + transferido,
    rendimentoPorCategoria: { Necessidade: 0, Lazer: 0, Poupanca: 0 },
    categorias: cats,
  }) as unknown as ResumoPlano

const gasto = (mes_ano: string, tipo_de_gasto: string, valor: number, sigla = 'EUR'): Gasto =>
  ({ id_gasto: 1, mes_ano, id_conta: 1, sigla_da_moeda: sigla, tipo_de_gasto, subtipo: 'Outros', valor, descricao: 'x' }) as Gasto

const conta = (tipo_de_conta: string, valor: number, extra: Partial<Conta> = {}): Conta =>
  ({
    id_conta: Math.random(),
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta,
    subtipo_de_conta: tipo_de_conta === 'Poupança' ? 'Poupança Normal' : null,
    iban_id: 'PT',
    valor,
    valor_investido: 0,
    valor_atual: 0,
    nome: tipo_de_conta,
    id_conta_mae: null,
    ...extra,
  }) as Conta

const desafio = (valor_base: number, percentagem = 10, anos = 3): Desafio =>
  ({
    id_desafio: 1,
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    percentagem,
    data_inicio: '2026-01-01',
    data_fim: '2029-01-01',
    valor_base,
    duracao: anos * 12,
    valor_retorno: 0,
    total_vencimento: 0,
    criado_em: '2026-01-01',
  }) as Desafio

const novembro = plano('11-2026')
const dezembro = plano('12-2026', 'EUR', 'Ativo')
const resumos = {
  [novembro.id_plano]: resumo(novembro.id_plano, 100000, 0, [
    categoria('Necessidade', 0.5, 50000, 40000),
    categoria('Lazer', 0.3, 30000, 10000),
    categoria('Poupanca', 0.2, 20000, 0),
  ]),
  [dezembro.id_plano]: resumo(dezembro.id_plano, 100000, 10000, [
    categoria('Necessidade', 0.5, 60000, 70000),
    categoria('Lazer', 0.3, 33000, 5000),
    categoria('Poupanca', 0.2, 22000, 0),
  ]),
}
const gastos = [
  gasto('12-2026', 'Necessidade', 70000),
  gasto('12-2026', 'Lazer', 5000),
  gasto('11-2026', 'Necessidade', 40000),
  gasto('11-2026', 'Lazer', 10000),
  gasto('12-2026', 'Lazer', 99999, 'STN'),
]
const contas = [
  conta('Ordem', 150000),
  conta('Poupança', 200000),
  conta('Investimento', 50000, { valor_atual: 50000 }),
  conta('Ordem', 999999, { sigla_da_moeda: 'STN' }),
]

describe('relatório financeiro do plano', () => {
  const d = dadosRelatorioFinanceiro({
    plano: dezembro,
    resumos,
    planos: [dezembro, novembro, plano('12-2026', 'STN')],
    gastos,
    contas,
    desafios: [desafio(250000)],
  })

  it('entradas = soma do orçado (registado + transferido + reforços), gastos e saldo do plano na moeda dele', () => {
    expect(d.entradas).toBe(115000)
    expect(d.registado).toBe(100000)
    expect(d.transferido).toBe(10000)
    expect(d.reforcos).toBe(5000)
    expect(d.gastos).toBe(75000)
    expect(d.nGastos).toBe(2)
    expect(d.saldo).toBe(40000)
    expect(Math.round(d.usado)).toBe(65)
  })

  it('categorias na ordem Necessidade, Lazer, Poupança, com o usado e o disponível (negativo quando passou)', () => {
    expect(d.categorias.map((c) => c.tipo)).toEqual(['Necessidade', 'Lazer', 'Poupanca'])
    expect(d.categorias[0]!.disponivel).toBe(-10000)
    expect(Math.round(d.categorias[0]!.usado)).toBe(117)
    expect(d.gastosPorCategoria.map((f) => [f.chave, f.valor])).toEqual([
      ['Necessidade', 70000],
      ['Lazer', 5000],
    ])
  })

  it('evolução: os planos desta moeda até ao escolhido, por ordem, com o atual marcado', () => {
    expect(d.evolucao.map((p) => [p.mes_ano, p.entradas, p.gastos, p.atual])).toEqual([
      ['11-2026', 100000, 50000, false],
      ['12-2026', 115000, 75000, true],
    ])
  })

  it('contas só da moeda do plano: património (saldo + carteira) e por tipo', () => {
    expect(d.nContas).toBe(3)
    expect(d.patrimonio).toBe(450000)
    expect(d.poupancaInvestida).toBe(300000)
    expect(d.contasPorTipo.map((f) => f.chave)).toEqual(['Ordem', 'Poupança', 'Investimento'])
  })

  it('desafio da moeda: objetivo final, ano em curso e progresso', () => {
    expect(d.desafio).not.toBeNull()
    expect(d.desafio!.objetivoFinal).toBe(332750) // 2500 € × 1,1³
    expect(d.desafio!.ano).toBe(2) // o ano 1 já foi alcançado: o ano em curso é o 2
    expect(d.desafio!.objetivoAno).toBe(302500)
    expect(d.desafio!.faltaAno).toBe(2500)
    expect(d.desafio!.anosConseguidos).toBe(1) // 3000 € ≥ 2750 € (ano 1)
  })

  it('o PDF gera-se com os gráficos (barras e circulares), também sem dados', async () => {
    const bytes = await gerarPdfRelatorioFinanceiro(d)
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1)

    const vazio = dadosRelatorioFinanceiro({ plano: novembro, resumos: {}, planos: [novembro], gastos: [], contas: [], desafios: [] })
    expect(vazio.desafio).toBeNull()
    expect(vazio.categorias).toEqual([])
    const bytesVazio = await gerarPdfRelatorioFinanceiro(vazio)
    expect((await PDFDocument.load(bytesVazio)).getPageCount()).toBe(1)
  })
})

describe('total de rendimento igual ao de Painel › Rendimento', () => {
  it('«Por Categoria» conta como registado e Poupança → Ordem não é rendimento', () => {
    const percentagens = [
      {
        mes_ano: '12-2026',
        sigla_da_moeda: 'EUR',
        percentagem_necessidade: 0.65,
        percentagem_lazer: 0.05,
        percentagem_poupanca: 0.3,
        reforco_necessidade: 100246,
        reforco_lazer: 0,
        reforco_poupanca: 0,
      } as PercentagensPlano,
    ]
    const rendimento = (valor: number, categoria: Rendimento['categoria'] = null) =>
      ({ mes_ano: '12-2026', sigla_da_moeda: 'EUR', id_conta: 1, tipo_de_rendimento: categoria ? 'Por Categoria' : 'Salario', categoria, valor }) as Rendimento
    const rendimentos = [rendimento(379254), rendimento(84440, 'Necessidade')]
    const gastosDez = [gasto('12-2026', 'Necessidade', 300000)]
    const d = dadosRelatorioFinanceiro({
      plano: dezembro,
      resumos: calcularPlanos([dezembro], percentagens, rendimentos, gastosDez, {
        [dezembro.id_plano]: { transferido: 253234, reforco: 492906 },
      }),
      planos: [dezembro],
      gastos: gastosDez,
      contas: [],
      desafios: [],
    })
    const [painel] = rendimentosPorPlano(rendimentos, [dezembro], percentagens, 'EUR', '12-2026')
    const reparticao = reparticaoPorCategoria(rendimentos, [dezembro], percentagens, 'EUR', '12-2026')
    expect(d.entradas).toBe(painel!.total)
    expect([d.registado, d.transferido, d.reforcos]).toEqual([463694, 0, 100246])
    expect(d.categorias.map((c) => c.orcado)).toEqual([reparticao.Necessidade.total, reparticao.Lazer.total, reparticao.Poupanca.total])
    expect(d.categorias.reduce((s, c) => s + c.disponivel, 0)).toBe(d.saldo)
  })
})

describe('desafio no relatório', () => {
  it('sem desafio dá null; valor atual acima de todos os anos fica no último, alcançado', () => {
    expect(dadosDesafio(null, 1000)).toBeNull()
    const d = dadosDesafio(desafio(100000, 10, 2), 200000)!
    expect(d.ano).toBe(2)
    expect(d.anosConseguidos).toBe(2)
    expect(d.faltaAno).toBe(0)
    expect(d.progressoTotal).toBe(1)
  })
})

describe('textoPercentagem', () => {
  it('inteiro, com uma casa abaixo de 10%', () => {
    expect(textoPercentagem(65.2)).toBe('65%')
    expect(textoPercentagem(4.26)).toBe('4,3%')
    expect(textoPercentagem(0)).toBe('0%')
  })
})
