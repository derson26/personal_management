/**
 * PDF das contas de uma moeda (Painel › Analisar › Contas, «Resumo por
 * categoria» de `/contas` e Análise de Contas), em formato de painel
 * (`criarPdfPainel`), com os mesmos dados do ecrã da Análise de Contas
 * (`app/utils/painel-contas.ts`): os indicadores (Total geral, Poupança /
 * Investimento e a maior categoria), a tabela do resumo por categoria (n.º de
 * contas, valor e % do total) e cada conta num cartão com borda, agrupadas por
 * categoria. Os textos nunca são cortados com «…».
 */
import type { Conta } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { formatarMontante } from '~/utils/formato'
import { gruposPorTipo, indicadoresContas, resumoCategorias } from '~/utils/painel-contas'
import { corDoTipo, corDoValor, corDoTom, criarPdfPainel, hexParaRgb, type LinhaPainel, type RotulosConta } from '~/utils/pdf-painel'

/** Textos dos cartões das contas, na língua da app. */
export function rotulosConta(): RotulosConta {
  return {
    saldo: t('comum.saldo'),
    carteira: t('contas.valorInvestido'),
    valorAtual: t('contas.valorAtual'),
    variacao: t('contas.variacao'),
    total: `${t('comum.total')} (${t('comum.saldo')} + ${t('contas.valorAtual')})`,
  }
}

/** Gera o PDF das contas de uma moeda (`contas` já filtradas por essa moeda). */
export async function gerarPdfContas(titulo: string, contas: Conta[], sigla: string): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, sigla)

  const painel = await criarPdfPainel(titulo, {
    subtitulo: `${t('comum.moeda')}: ${contas[0]?.moeda ? `${contas[0].moeda} (${sigla})` : sigla}`,
    direita: t('contas.integradaNumContas', { n: contas.length }),
    formatar: formatarMontante,
  })

  if (!contas.length) {
    painel.vazio(t('contas.semContasAnalise'))
    return await painel.guardar()
  }

  painel.indicadores(
    indicadoresContas(contas, sigla, formatarMontante).map((c) => ({
      rotulo: c.rotulo,
      valor: c.valor,
      corValor: corDoTom(c.tom),
      linhas: [
        ...c.linhas.map((l) => ({ rotulo: l.rotulo, valor: l.valor, cor: l.tom ? corDoTom(l.tom) : undefined })),
        ...(c.direita ? [{ rotulo: c.direita.rotulo, valor: c.direita.valor }] : []),
      ],
    })),
  )

  const resumo = resumoCategorias(contas)
  const linhas: LinhaPainel[] = resumo.linhas.map((l) => ({
    celulas: [l.nome, String(l.contas), m(l.valor), l.percentagem],
    marca: corDoTipo(l.tipo),
    cores: { 2: corDoValor(l.valor) },
  }))
  linhas.push({ celulas: [t('contas.totalGeral'), String(contas.length), m(resumo.total), resumo.total ? '100%' : '—'], total: true })
  painel.tabela(
    t('contas.resumoCategoria'),
    [
      { titulo: t('contas.tipoConta'), peso: 2.4 },
      { titulo: t('painel.contas'), peso: 0.9, direita: true },
      { titulo: t('comum.valor'), peso: 1.5, direita: true },
      { titulo: '%', peso: 0.8, direita: true },
    ],
    linhas,
  )

  painel.contas(
    gruposPorTipo(contas).map((g) => ({ titulo: g.titulo, cor: hexParaRgb(g.cor), contas: g.contas })),
    rotulosConta(),
  )
  return await painel.guardar()
}
