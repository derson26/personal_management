/**
 * PDF do Desafio de uma moeda, em formato de painel (`criarPdfPainel`), na mesma
 * ordem do ecrã: os indicadores (valor inicial, valor atual com o líquido e a
 * variação do ano em curso com os juros do ano e o que falta), a tabela dos anos
 * (percentagem, juros, acumulado e estado do objetivo), o total no final e os
 * juros acumulados e, por último, as contas (valor, disponível e carteira).
 */
import type { ContaBase } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { formatarMontante } from '~/utils/formato'
import type { LinhaJurosCompostos } from '~/utils/juros'
import { COR_NEGATIVO, COR_POSITIVO, corDaVariacao, criarPdfPainel, type LinhaPainel } from '~/utils/pdf-painel'

export type DadosPdfDesafio = {
  moeda: string
  sigla: string
  /** «Percentagem 10% · Início 30 Out 2026 · Fim 30 Out 2031». */
  subtitulo: string
  valorInicial: number
  valorAtual: number
  liquido: number
  rotuloVariacao: string
  variacao: number
  jurosDoAno: { juros: number; falta: number } | null
  linhas: (LinhaJurosCompostos & { rotulo: string; progresso: number })[]
  totalFinal: number
  jurosTotal: number
  contas: ContaBase[]
}

/** Estado do objetivo de um ano, como a bola do ecrã. */
function estadoDoAno(progresso: number): string {
  if (progresso >= 1) return t('desafios.objetivoConseguido')
  if (progresso > 0) return t('desafios.objetivoEmAndamento', { pct: Math.floor(progresso * 100) })
  return t('desafios.objetivoPorAlcancar')
}

export async function gerarPdfDesafio(d: DadosPdfDesafio): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, d.sigla)
  const painel = await criarPdfPainel(`${t('desafios.titulo')} — ${d.moeda} (${d.sigla})`, {
    subtitulo: d.subtitulo,
    formatar: formatarMontante,
  })

  const variacao = [
    ...(d.jurosDoAno
      ? [
          { rotulo: t('desafios.jurosDoAno'), valor: m(d.jurosDoAno.juros) },
          {
            rotulo: t('desafios.faltaJuros'),
            valor: d.jurosDoAno.falta > 0 ? m(d.jurosDoAno.falta) : t('desafios.jurosAlcancados'),
            cor: d.jurosDoAno.falta > 0 ? COR_NEGATIVO : COR_POSITIVO,
          },
        ]
      : []),
  ]
  painel.indicadores([
    { rotulo: t('desafios.valorInicial'), valor: m(d.valorInicial) },
    {
      rotulo: t('desafios.valorAtual'),
      valor: m(d.valorAtual),
      linhas: [{ rotulo: t('desafios.valorLiquido'), valor: m(d.liquido) }],
    },
    {
      rotulo: d.rotuloVariacao,
      valor: `${d.variacao >= 0 ? '+' : '-'}${m(Math.abs(d.variacao))}`,
      corValor: corDaVariacao(d.variacao),
      linhas: variacao,
    },
  ])

  const linhas: LinhaPainel[] = d.linhas.map((l) => ({
    celulas: [l.rotulo, `${String(l.taxa).replace('.', ',')}%`, m(Math.round(l.juros)), m(Math.round(l.acumulado)), estadoDoAno(l.progresso)],
    marca: l.progresso >= 1 ? COR_POSITIVO : l.progresso > 0 ? undefined : COR_NEGATIVO,
    cores: { 4: l.progresso >= 1 ? COR_POSITIVO : l.progresso > 0 ? corDaVariacao(0) : COR_NEGATIVO },
  }))
  linhas.push({ celulas: [t('desafios.totalFinal'), '', m(Math.round(d.jurosTotal)), m(Math.round(d.totalFinal)), ''], total: true })
  painel.tabela(
    t('desafios.anosJuros'),
    [
      { titulo: t('desafios.anoColuna'), peso: 2.2 },
      { titulo: '%', peso: 0.7, direita: true },
      { titulo: t('desafios.jurosColuna'), peso: 1.3, direita: true },
      { titulo: t('desafios.acumuladoColuna'), peso: 1.4, direita: true },
      { titulo: t('desafios.estadoColuna'), peso: 1.6 },
    ],
    linhas,
  )

  painel.indicadores([
    { rotulo: t('desafios.totalFinal'), valor: m(Math.round(d.totalFinal)) },
    { rotulo: t('desafios.jurosAcumulados'), valor: m(Math.round(d.jurosTotal)), corValor: corDaVariacao(d.jurosTotal) },
  ])

  if (d.contas.length) {
    painel.tabela(
      t('desafios.contasColuna'),
      [
        { titulo: t('comum.conta'), peso: 2.2 },
        { titulo: t('comum.valor'), peso: 1.3, direita: true },
        { titulo: t('desafios.disponivelColuna'), peso: 1.3, direita: true },
        { titulo: t('contas.valorInvestido'), peso: 1.5, direita: true },
      ],
      [
        ...d.contas.map((c) => ({
          celulas: [c.nome, m(c.base), m(c.disponivel), c.carteira ? m(c.carteira) : '—'],
          cores: { 2: COR_POSITIVO },
        })),
        { celulas: [t('comum.total'), m(d.valorAtual), m(d.liquido), ''], total: true },
      ],
    )
  }
  return await painel.guardar()
}
