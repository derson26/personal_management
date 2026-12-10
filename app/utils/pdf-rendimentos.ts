/**
 * PDF da Análise de Rendimentos, em painel (`criarPdfPainel`), com os mesmos
 * dados do ecrã (`app/utils/painel-rendimentos.ts`): indicadores, rendimento por
 * plano, repartição por categoria, a composição de cada categoria, totais por tipo e por conta e a lista dos
 * rendimentos — só do plano escolhido (ou de todos). Nunca corta com «…».
 */
import type { Conta, Rendimento } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { formatarData, formatarMontante, nomeDoMes } from '~/utils/formato'
import type { TipoCategoria } from '~/utils/plano'
import { percentagem } from '~/utils/painel-contas'
import {
  corDaCategoriaRendimento,
  indicadoresRendimentos,
  numeroDeRendimentos,
  partesParaCartao,
  totaisPorConta,
  totaisPorTipoDeRendimento,
  type ComposicaoCategorias,
  type PlanoDoSelo,
  type RendimentosDoPlano,
  type Reparticao,
} from '~/utils/painel-rendimentos'
import { corDoTom, criarPdfPainel, hexParaRgb, type LinhaPainel } from '~/utils/pdf-painel'

export type OpcoesPdfRendimentos = {
  titulo: string
  subtitulo: string
  sigla: string
  /** Rendimentos já filtrados (moeda e plano escolhidos). */
  rendimentos: Rendimento[]
  porPlano: RendimentosDoPlano[]
  reparticao: Reparticao
  contas: Conta[]
  /** Plano escolhido (um só), para a percentagem no cabeçalho das categorias. */
  plano?: PlanoDoSelo | null
  /** Partes de cada categoria (`composicaoPorCategoria`), para a tabela «Composição por categoria». */
  composicao?: ComposicaoCategorias
  /** Com «Todos os planos»: a origem de cada parte leva também o mês. */
  variosPlanos?: boolean
}

export async function gerarPdfRendimentos(o: OpcoesPdfRendimentos): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, o.sigla)
  const painel = await criarPdfPainel(o.titulo, {
    subtitulo: o.subtitulo,
    direita: t('rendimentos.numRendimentos', { n: numeroDeRendimentos(o.porPlano) }),
    formatar: formatarMontante,
  })

  if (!o.porPlano.length) {
    painel.vazio(t('rendimentos.semRendimentosAnalise'))
    return await painel.guardar()
  }

  painel.indicadores(
    indicadoresRendimentos(o.porPlano, o.reparticao, o.sigla, formatarMontante, o.plano).map((c) => ({
      rotulo: c.rotulo,
      ...(c.selo ? { selo: c.selo } : {}),
      valor: c.valor,
      corValor: corDoTom(c.tom),
      linhas: c.linhas.map((l) => ({ rotulo: l.rotulo, valor: l.valor, cor: l.tom ? corDoTom(l.tom) : undefined })),
    })),
  )

  const soma = (k: 'n' | 'registados' | 'transferido' | 'reforco' | 'total') => o.porPlano.reduce((s, p) => s + p[k], 0)
  const linhasPlano: LinhaPainel[] = o.porPlano.map((p) => ({
    celulas: [p.nome, String(p.n), m(p.registados), m(p.transferido), m(p.reforco), m(p.total)],
  }))
  linhasPlano.push({
    celulas: [t('comum.total'), String(soma('n')), m(soma('registados')), m(soma('transferido')), m(soma('reforco')), m(soma('total'))],
    total: true,
  })
  painel.tabela(
    t('rendimentos.porPlano'),
    [
      { titulo: t('comum.plano'), peso: 1.6 },
      { titulo: t('rendimentos.numeroCurto'), peso: 0.7, direita: true },
      { titulo: t('rendimentos.registadosCurto'), peso: 1.4, direita: true },
      { titulo: t('rendimentos.transferidoCurto'), peso: 1.4, direita: true },
      { titulo: t('comum.reforco'), peso: 1.2, direita: true },
      { titulo: t('comum.total'), peso: 1.4, direita: true },
    ],
    linhasPlano,
  )

  // Repartição por categoria (registado, transferido, reforço, total e %).
  const categorias: [TipoCategoria, string][] = [
    ['Necessidade', t('comum.necessidades')],
    ['Lazer', t('comum.lazer')],
    ['Poupanca', t('comum.poupanca')],
  ]
  const totalRep = categorias.reduce((s, [c]) => s + o.reparticao[c].total, 0)
  const linhasRep: LinhaPainel[] = categorias.map(([c, nome]) => ({
    celulas: [nome, m(o.reparticao[c].registado), m(o.reparticao[c].transferido), m(o.reparticao[c].reforco), m(o.reparticao[c].total), percentagem(o.reparticao[c].total, totalRep)],
    marca: hexParaRgb(corDaCategoriaRendimento(c)),
  }))
  const somaRep = (k: 'registado' | 'transferido' | 'reforco') => categorias.reduce((s, [c]) => s + o.reparticao[c][k], 0)
  linhasRep.push({ celulas: [t('comum.total'), m(somaRep('registado')), m(somaRep('transferido')), m(somaRep('reforco')), m(totalRep), totalRep ? '100%' : '—'], total: true })
  painel.tabela(
    t('rendimentos.reparticao'),
    [
      { titulo: t('rendimentos.categoria'), peso: 1.6 },
      { titulo: t('rendimentos.registadosCurto'), peso: 1.5, direita: true },
      { titulo: t('rendimentos.transferidoCurto'), peso: 1.3, direita: true },
      { titulo: t('comum.reforco'), peso: 1.2, direita: true },
      { titulo: t('comum.total'), peso: 1.4, direita: true },
      { titulo: '%', peso: 0.8, direita: true },
    ],
    linhasRep,
  )

  // Composição de cada categoria: «65% de 1 200,64 EUR», a origem e o valor, com o total.
  if (o.composicao) {
    const linhasComp: LinhaPainel[] = []
    for (const [c, nome] of categorias) {
      const partes = partesParaCartao(o.composicao[c], o.sigla, formatarMontante, !!o.variosPlanos)
      if (!partes.length) continue
      const marca = hexParaRgb(corDaCategoriaRendimento(c))
      for (const p of partes) {
        linhasComp.push({
          celulas: [nome, p.percentagem ? `${p.percentagem} ${t('rendimentos.de')} ${p.base}` : '—', p.origem, p.valor],
          marca,
        })
      }
      linhasComp.push({ celulas: [`${t('comum.total')} ${nome}`, '', '', m(o.reparticao[c].total)], total: true })
    }
    if (linhasComp.length) {
      painel.tabela(
        t('rendimentos.composicaoPorCategoria'),
        [
          { titulo: t('rendimentos.categoria'), peso: 1.5 },
          { titulo: t('rendimentos.calculo'), peso: 1.9 },
          { titulo: t('rendimentos.origem'), peso: 2 },
          { titulo: t('comum.valor'), peso: 1.3, direita: true },
        ],
        linhasComp,
      )
    }
  }

  if (o.rendimentos.length) {
    for (const [titulo, rotulo, dados] of [
      [t('rendimentos.totalPorTipo'), t('comum.tipo'), totaisPorTipoDeRendimento(o.rendimentos)],
      [t('rendimentos.totalPorConta'), t('comum.conta'), totaisPorConta(o.rendimentos, o.contas)],
    ] as const) {
      const linhas: LinhaPainel[] = dados.linhas.map((l) => ({ celulas: [l.nome, String(l.n), m(l.valor), l.percentagem] }))
      linhas.push({ celulas: [t('comum.total'), String(dados.n), m(dados.total), dados.total ? '100%' : '—'], total: true })
      painel.tabela(
        titulo,
        [
          { titulo: rotulo, peso: 2.4 },
          { titulo: t('rendimentos.numeroRendimentos'), peso: 1, direita: true },
          { titulo: t('comum.total'), peso: 1.4, direita: true },
          { titulo: '%', peso: 0.8, direita: true },
        ],
        linhas,
      )
    }

  }

  // Cada rendimento, com o transferido do plano anterior (uma linha por plano) primeiro.
  const transferidos = o.porPlano.filter((p) => p.transferido > 0)
  if (o.rendimentos.length || transferidos.length) {
    const nomes = new Map(o.contas.map((c) => [c.id_conta, c.nome]))
    const ordenados = [...o.rendimentos].sort(
      (a, b) => a.mes_ano.localeCompare(b.mes_ano) || (a.data ?? '').localeCompare(b.data ?? ''),
    )
    const linhas: LinhaPainel[] = transferidos.map((p) => ({
      celulas: [t('planos.rendimentoTransferido'), t('rendimentos.transferidoAutomatico'), p.nome, '—', '—', m(p.transferido)],
    }))
    linhas.push(...ordenados.map((r) => ({
      celulas: [
        r.descricao,
        r.tipo_de_rendimento,
        nomeDoMes(r.mes_ano),
        nomes.get(r.id_conta) ?? '—',
        r.data ? formatarData(r.data) : '—',
        m(r.valor),
      ],
    })))
    linhas.push({
      celulas: [`${t('comum.total')} (${o.rendimentos.length + transferidos.length})`, '', '', '', '', m(soma('registados') + soma('transferido'))],
      total: true,
    })
    painel.tabela(
      t('rendimentos.listaRendimentos'),
      [
        { titulo: t('comum.descricao'), peso: 1.9 },
        { titulo: t('comum.tipo'), peso: 1.3 },
        { titulo: t('comum.plano'), peso: 1.1 },
        { titulo: t('comum.conta'), peso: 1.4 },
        { titulo: t('comum.data'), peso: 1 },
        { titulo: t('comum.valor'), peso: 1.2, direita: true },
      ],
      linhas,
    )
  }
  return await painel.guardar()
}
