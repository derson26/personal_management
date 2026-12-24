/**
 * PDF da Análise de Gastos, em painel (`criarPdfPainel`), com os mesmos dados
 * do ecrã (`app/utils/painel-gastos.ts`): os indicadores, os gastos por plano,
 * os totais por tipo e por subtipo e a lista dos gastos — só do plano escolhido
 * (ou de todos). Os textos nunca são cortados com «…».
 */
import type { Gasto } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { formatarData, formatarMontante, nomeDoMes } from '~/utils/formato'
import type { ResumoPlano } from '~/utils/plano'
import {
  corDaCategoriaGasto,
  gastosPorPlano,
  indicadoresGastos,
  nomeDaCategoriaGasto,
  totaisPorCategoria,
  totaisPorSubtipo,
} from '~/utils/painel-gastos'
import { corDoTom, criarPdfPainel, hexParaRgb, type LinhaPainel } from '~/utils/pdf-painel'

export type OpcoesPdfGastos = {
  titulo: string
  subtitulo: string
  sigla: string
  /** Gastos já filtrados (moeda e plano escolhidos). */
  gastos: Gasto[]
  /** Resumo do plano escolhido (orçado/disponível), se for só um. */
  resumo?: ResumoPlano | null
  nomeDaConta: (id: number) => string
}

export async function gerarPdfGastos(o: OpcoesPdfGastos): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, o.sigla)
  const painel = await criarPdfPainel(o.titulo, {
    subtitulo: o.subtitulo,
    direita: t('gastos.numGastos', { n: o.gastos.length }),
    formatar: formatarMontante,
  })

  if (!o.gastos.length) {
    painel.vazio(t('gastos.semGastosAnalise'))
    return await painel.guardar()
  }

  // Um só cartão: o Total em cima e as categorias por baixo, como no ecrã.
  const [principal, ...partes] =
    indicadoresGastos(o.gastos, o.sigla, formatarMontante, o.resumo).map((c) => ({
      rotulo: c.rotulo,
      ...(c.selo ? { selo: c.selo } : {}),
      valor: c.valor,
      corValor: corDoTom(c.tom),
      linhas: c.linhas.map((l) => ({ rotulo: l.rotulo, valor: l.valor, cor: l.tom ? corDoTom(l.tom) : undefined })),
    }))
  if (principal) painel.indicadorUnico(principal, partes)

  // Gastos por plano (com o total quando há mais de um).
  const planos = gastosPorPlano(o.gastos)
  const linhasPlano: LinhaPainel[] = planos.map((p) => ({
    celulas: [p.nome, String(p.n), m(p.necessidade), m(p.lazer), m(p.poupanca), m(p.total)],
  }))
  const soma = (k: 'necessidade' | 'lazer' | 'poupanca' | 'total') => planos.reduce((s, p) => s + p[k], 0)
  linhasPlano.push({
    celulas: [t('comum.total'), String(o.gastos.length), m(soma('necessidade')), m(soma('lazer')), m(soma('poupanca')), m(soma('total'))],
    total: true,
  })
  painel.tabela(
    t('gastos.porPlano'),
    [
      { titulo: t('comum.plano'), peso: 1.6 },
      { titulo: t('gastos.numeroGastos'), peso: 0.9, direita: true },
      { titulo: t('comum.necessidades'), peso: 1.3, direita: true },
      { titulo: t('comum.lazer'), peso: 1.3, direita: true },
      { titulo: t('comum.poupanca'), peso: 1.3, direita: true },
      { titulo: t('comum.total'), peso: 1.3, direita: true },
    ],
    linhasPlano,
  )

  const colunasTotais = (rotulo: string) => [
    { titulo: rotulo, peso: 2.4 },
    { titulo: t('gastos.numeroGastos'), peso: 1, direita: true },
    { titulo: t('comum.total'), peso: 1.4, direita: true },
    { titulo: '%', peso: 0.8, direita: true },
  ]
  for (const [titulo, rotulo, dados, comCor] of [
    [t('gastos.totalPorTipo'), t('comum.tipo'), totaisPorCategoria(o.gastos), true],
    [t('gastos.totalPorSubtipo'), t('comum.subtipo'), totaisPorSubtipo(o.gastos), false],
  ] as const) {
    const linhas: LinhaPainel[] = dados.linhas.map((l) => ({
      celulas: [l.nome, String(l.n), m(l.valor), l.percentagem],
      ...(comCor && l.cor ? { marca: hexParaRgb(l.cor) } : {}),
    }))
    linhas.push({ celulas: [t('comum.total'), String(dados.n), m(dados.total), dados.total ? '100%' : '—'], total: true })
    painel.tabela(titulo, colunasTotais(rotulo), linhas)
  }

  // Cada gasto (por data), com a bolinha da cor da categoria.
  const ordenados = [...o.gastos].sort((a, b) => (a.data ?? '').localeCompare(b.data ?? '') || a.mes_ano.localeCompare(b.mes_ano))
  const linhasGastos: LinhaPainel[] = ordenados.map((g) => ({
    celulas: [
      g.estado === 'Pendente' ? `${g.descricao} (${t('estado.pendente')})` : g.descricao,
      `${nomeDaCategoriaGasto(g.tipo_de_gasto)}${g.subtipo ? ` · ${g.subtipo}` : ''}`,
      nomeDoMes(g.mes_ano),
      o.nomeDaConta(g.id_conta),
      g.data ? formatarData(g.data) : '—',
      m(g.valor),
    ],
    marca: hexParaRgb(corDaCategoriaGasto(g.tipo_de_gasto)),
  }))
  linhasGastos.push({ celulas: [`${t('comum.total')} (${o.gastos.length})`, '', '', '', '', m(soma('total'))], total: true })
  painel.tabela(
    t('painel.gastos'),
    [
      { titulo: t('comum.descricao'), peso: 1.9 },
      { titulo: `${t('comum.tipo')} · ${t('comum.subtipo')}`, peso: 1.6 },
      { titulo: t('comum.plano'), peso: 1.1 },
      { titulo: t('comum.conta'), peso: 1.3 },
      { titulo: t('comum.data'), peso: 1 },
      { titulo: t('comum.valor'), peso: 1.2, direita: true },
    ],
    linhasGastos,
  )
  return await painel.guardar()
}
