/**
 * PDF do Relatório financeiro do plano (Painel › Analisar › Relatório), em
 * painel (`criarPdfPainel`), na mesma ordem do ecrã: o resumo, os indicadores,
 * o orçamento por categoria (barras orçado × gasto), os gastos por categoria
 * (circular), a evolução dos últimos planos (barras entradas × gastos), as
 * contas por tipo (circular) e o desafio (indicadores e barras de progresso).
 * Os dados vêm de `dadosRelatorioFinanceiro` (`app/utils/relatorio-financeiro.ts`).
 */
import { traduzir as t } from '~/composables/useI18n'
import { formatarMontante, nomeDoMes } from '~/utils/formato'
import {
  COR_NEGATIVO,
  COR_POSITIVO,
  corDaVariacao,
  corDoValor,
  criarPdfPainel,
  hexParaRgb,
} from '~/utils/pdf-painel'
import {
  COR_ENTRADAS,
  COR_GASTOS,
  COR_ORCADO,
  percentagemDe,
  resumoTexto,
  textoPercentagem,
  type DadosRelatorioFinanceiro,
} from '~/utils/relatorio-financeiro'

/** Altura (aprox.) de um gráfico de barras e do circular, para o título não ficar sozinho no fim da página. */
const alturaBarras = (grupos: number, barrasPorGrupo: number) => 22 + grupos * (barrasPorGrupo * 15 + 8) + 20
const ALTURA_CIRCULAR = 150

export async function gerarPdfRelatorioFinanceiro(d: DadosRelatorioFinanceiro): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, d.sigla)
  const painel = await criarPdfPainel(`${t('relatorio.titulo')} · ${nomeDoMes(d.mes_ano)}`, {
    subtitulo: `${d.moeda} (${d.sigla}) · ${d.estado}`,
    direita: nomeDoMes(d.mes_ano),
    formatar: formatarMontante,
  })

  painel.paragrafo(resumoTexto(d, m))

  // Indicadores principais.
  painel.indicadores([
    {
      rotulo: t('relatorio.entradas'),
      valor: m(d.entradas),
      linhas: [
        { rotulo: t('relatorio.registados'), valor: m(d.registado) },
        { rotulo: t('relatorio.transferido'), valor: m(d.transferido) },
        { rotulo: t('relatorio.reforcos'), valor: m(d.reforcos) },
      ],
    },
    {
      rotulo: t('relatorio.gastos'),
      valor: m(d.gastos),
      linhas: [
        { rotulo: t('relatorio.numGastos'), valor: String(d.nGastos) },
        { rotulo: t('relatorio.usado'), valor: textoPercentagem(d.usado) },
      ],
    },
    {
      rotulo: t('relatorio.saldo'),
      valor: m(d.saldo),
      corValor: corDaVariacao(d.saldo),
      linhas: [
        { rotulo: t('relatorio.patrimonio'), valor: m(d.patrimonio), cor: corDoValor(d.patrimonio) },
        { rotulo: t('relatorio.poupancaInvestida'), valor: m(d.poupancaInvestida) },
      ],
    },
  ])

  // Orçamento por categoria: orçado × gasto.
  painel.seccao(t('relatorio.orcamentoCategorias'), undefined, alturaBarras(d.categorias.length, 2))
  if (d.categorias.length) {
    painel.barras(
      d.categorias.map((c) => ({
        rotulo: `${c.nome} (${textoPercentagem(c.percentagem * 100)})`,
        barras: [
          { valor: c.orcado, cor: hexParaRgb(COR_ORCADO), texto: m(c.orcado) },
          { valor: c.gasto, cor: hexParaRgb(COR_GASTOS), texto: `${m(c.gasto)} · ${textoPercentagem(c.usado)}` },
        ],
      })),
      [
        { nome: t('relatorio.orcado'), cor: hexParaRgb(COR_ORCADO) },
        { nome: t('relatorio.gasto'), cor: hexParaRgb(COR_GASTOS) },
      ],
    )
    painel.tabela(
      t('relatorio.disponivelCategoria'),
      [
        { titulo: t('comum.tipo'), peso: 1.6 },
        { titulo: t('relatorio.orcado'), peso: 1.2, direita: true },
        { titulo: t('relatorio.gasto'), peso: 1.2, direita: true },
        { titulo: t('relatorio.disponivel'), peso: 1.2, direita: true },
        { titulo: t('relatorio.usado'), peso: 0.8, direita: true },
      ],
      d.categorias.map((c) => ({
        celulas: [c.nome, m(c.orcado), m(c.gasto), m(c.disponivel), textoPercentagem(c.usado)],
        marca: hexParaRgb(c.cor),
        cores: { 3: c.disponivel < 0 ? COR_NEGATIVO : COR_POSITIVO },
      })),
    )
  } else {
    painel.vazio(t('relatorio.semPercentagens'))
  }

  // Gastos por categoria.
  painel.seccao(t('relatorio.gastosCategoria'), undefined, ALTURA_CIRCULAR)
  if (d.gastosPorCategoria.length) {
    painel.circular(
      d.gastosPorCategoria.map((f) => ({
        nome: f.nome,
        valor: f.valor,
        cor: hexParaRgb(f.cor),
        texto: `${m(f.valor)} · ${textoPercentagem(percentagemDe(f.valor, d.gastos))}`,
      })),
      { valor: m(d.gastos), rotulo: t('relatorio.gastos') },
    )
  } else {
    painel.vazio(t('relatorio.semGastos'))
  }

  // Evolução dos últimos planos.
  if (d.evolucao.length > 1) {
    painel.seccao(t('relatorio.evolucao', { n: d.evolucao.length }), undefined, alturaBarras(d.evolucao.length, 2))
    painel.barras(
      d.evolucao.map((p) => ({
        rotulo: nomeDoMes(p.mes_ano),
        barras: [
          { valor: p.entradas, cor: hexParaRgb(COR_ENTRADAS), texto: m(p.entradas) },
          { valor: p.gastos, cor: hexParaRgb(COR_GASTOS), texto: m(p.gastos) },
        ],
      })),
      [
        { nome: t('relatorio.entradas'), cor: hexParaRgb(COR_ENTRADAS) },
        { nome: t('relatorio.gastos'), cor: hexParaRgb(COR_GASTOS) },
      ],
    )
  }

  // Contas por tipo.
  painel.seccao(t('relatorio.contasTipo'), undefined, ALTURA_CIRCULAR)
  if (d.contasPorTipo.length) {
    painel.circular(
      d.contasPorTipo.map((f) => ({
        nome: `${f.nome} (${f.n})`,
        valor: Math.max(0, f.valor),
        cor: hexParaRgb(f.cor),
        texto: `${m(f.valor)} · ${textoPercentagem(percentagemDe(f.valor, d.patrimonio))}`,
      })),
      { valor: m(d.patrimonio), rotulo: t('relatorio.contasN', { n: d.nContas }) },
    )
  } else {
    painel.vazio(t('relatorio.semContas'))
  }

  // Desafio.
  painel.seccao(t('relatorio.desafio'), undefined, d.desafio ? 180 : 60)
  const desafio = d.desafio
  if (desafio) {
    painel.indicadores([
      { rotulo: t('desafios.valorInicial'), valor: m(desafio.valorInicial) },
      {
        rotulo: t('desafios.valorAtual'),
        valor: m(desafio.valorAtual),
        corValor: corDaVariacao(desafio.valorAtual - desafio.valorInicial),
      },
      {
        rotulo: t('relatorio.objetivoFinal'),
        valor: m(desafio.objetivoFinal),
        linhas: [
          { rotulo: t('relatorio.taxaAnual'), valor: textoPercentagem(desafio.percentagem) },
          { rotulo: t('relatorio.anosConseguidos'), valor: `${desafio.anosConseguidos} / ${desafio.anos}` },
        ],
      },
    ])
    painel.progresso(
      desafio.progressoAno,
      t('relatorio.objetivoAno', { ano: desafio.ano, valor: m(desafio.objetivoAno) }),
      desafio.faltaAno > 0 ? t('relatorio.falta', { valor: m(desafio.faltaAno) }) : t('desafios.jurosAlcancados'),
      desafio.faltaAno > 0 ? hexParaRgb(COR_ENTRADAS) : COR_POSITIVO,
    )
    painel.progresso(
      desafio.progressoTotal,
      t('relatorio.progressoTotal'),
      textoPercentagem(desafio.progressoTotal * 100),
      COR_POSITIVO,
    )
  } else {
    painel.vazio(t('relatorio.semDesafio'))
  }

  return await painel.guardar()
}
