/**
 * PDF das contas de uma moeda (Painel › Analisar › Contas, «Resumo por
 * categoria» de `/contas` e Análise de Contas), em formato de painel
 * (`criarPdfPainel`): indicadores (total geral, saldo, carteira), a tabela do
 * resumo por categoria (n.º de contas, valor e % do total) e cada conta num
 * cartão com borda, agrupadas por categoria. Os textos nunca são cortados com «…».
 */
import type { Conta } from '~/types/dominio'
import type { ChaveMensagem } from '~/i18n/pt'
import { traduzir as t } from '~/composables/useI18n'
import { ehContaInvestimento } from '~/utils/dominio'
import { formatarMontante } from '~/utils/formato'
import { corDaVariacao, corDoTipo, corDoValor, criarPdfPainel, type LinhaPainel, type RotulosConta } from '~/utils/pdf-painel'

/** Ordem de apresentação das categorias de conta (como no resumo de `/contas`). */
export const ORDEM_TIPOS_CONTA = ['Ordem', 'Carteira', 'Poupança', 'Investimento', 'Refeição']

/** Valor total de uma conta: saldo + valor atual (contas de investimento incluem a carteira). */
export function valorTotalDaConta(conta: Conta): number {
  return ehContaInvestimento(conta) ? conta.valor + (conta.valor_atual ?? 0) : conta.valor
}

/** Total de cada categoria de conta (0 quando não há contas dessa categoria). */
export function totaisPorTipoDeConta(contas: Conta[]): Record<string, number> {
  const totais: Record<string, number> = {}
  for (const tipo of ORDEM_TIPOS_CONTA) totais[tipo] = 0
  for (const conta of contas) totais[conta.tipo_de_conta] = (totais[conta.tipo_de_conta] ?? 0) + valorTotalDaConta(conta)
  return totais
}

/** Nome traduzido de uma categoria de conta (o próprio valor se não houver tradução). */
export function nomeDoTipoDeConta(tipo: string): string {
  const chave = {
    Ordem: 'contas.tipoOrdem',
    Carteira: 'contas.tipoCarteira',
    Poupança: 'contas.tipoPoupanca',
    Investimento: 'contas.tipoInvestimento',
    Refeição: 'contas.tipoRefeicao',
  }[tipo] as ChaveMensagem | undefined
  return chave ? t(chave) : tipo
}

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

/** Contas ordenadas por categoria e, dentro de cada uma, pelo nome. */
export function ordenarContasPorTipo(contas: Conta[]): Conta[] {
  const ordem = (tipo: string) => {
    const i = ORDEM_TIPOS_CONTA.indexOf(tipo)
    return i < 0 ? ORDEM_TIPOS_CONTA.length : i
  }
  return [...contas].sort((a, b) => ordem(a.tipo_de_conta) - ordem(b.tipo_de_conta) || a.nome.localeCompare(b.nome))
}

/** Grupos de contas por categoria (só as categorias com contas). */
export function gruposPorTipo(contas: Conta[]) {
  const ordenadas = ordenarContasPorTipo(contas)
  const tipos = [...new Set(ordenadas.map((c) => c.tipo_de_conta))]
  return tipos.map((tipo) => {
    const doTipo = ordenadas.filter((c) => c.tipo_de_conta === tipo)
    return { titulo: `${nomeDoTipoDeConta(tipo)} (${doTipo.length})`, cor: corDoTipo(tipo), contas: doTipo }
  })
}

/** Gera o PDF das contas de uma moeda (`contas` já filtradas por essa moeda). */
export async function gerarPdfContas(titulo: string, contas: Conta[], sigla: string): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, sigla)
  const totais = totaisPorTipoDeConta(contas)
  const totalGeral = contas.reduce((soma, conta) => soma + valorTotalDaConta(conta), 0)
  const saldo = contas.reduce((soma, conta) => soma + conta.valor, 0)
  const investimento = contas.filter(ehContaInvestimento)
  const atual = investimento.reduce((soma, c) => soma + (c.valor_atual ?? 0), 0)
  const investido = investimento.reduce((soma, c) => soma + (c.valor_investido ?? 0), 0)

  const painel = await criarPdfPainel(titulo, {
    subtitulo: `${t('comum.moeda')}: ${contas[0]?.moeda ? `${contas[0].moeda} (${sigla})` : sigla}`,
    direita: t('contas.integradaNumContas', { n: contas.length }),
    formatar: formatarMontante,
  })

  if (!contas.length) {
    painel.vazio(t('contas.semContasAnalise'))
    return await painel.guardar()
  }

  painel.indicadores([
    {
      rotulo: t('contas.totalGeral'),
      valor: m(totalGeral),
      corValor: corDoValor(totalGeral),
      linhas: [
        { rotulo: t('comum.saldo'), valor: m(saldo) },
        { rotulo: t('painel.contas'), valor: String(contas.length) },
      ],
    },
    ...(investimento.length
      ? [
          {
            rotulo: t('contas.valorAtual'),
            valor: m(atual),
            linhas: [
              { rotulo: t('contas.valorInvestido'), valor: m(investido) },
              { rotulo: t('contas.variacao'), valor: `${atual > investido ? '+' : ''}${m(atual - investido)}`, cor: corDaVariacao(atual - investido) },
            ],
          },
        ]
      : []),
    ...ORDEM_TIPOS_CONTA.filter((tipo) => totais[tipo] !== 0)
      .sort((a, b) => totais[b]! - totais[a]!)
      .slice(0, 1)
      .map((tipo) => ({
        rotulo: nomeDoTipoDeConta(tipo),
        valor: m(totais[tipo]!),
        linhas: [
          { rotulo: t('painel.contas'), valor: String(contas.filter((c) => c.tipo_de_conta === tipo).length) },
          { rotulo: '%', valor: percentagem(totais[tipo]!, totalGeral) },
        ],
      })),
  ])

  const linhas: LinhaPainel[] = Object.entries(totais).map(([tipo, valor]) => ({
    celulas: [nomeDoTipoDeConta(tipo), String(contas.filter((c) => c.tipo_de_conta === tipo).length), m(valor), percentagem(valor, totalGeral)],
    marca: corDoTipo(tipo),
    cores: { 2: corDoValor(valor) },
  }))
  linhas.push({ celulas: [t('contas.totalGeral'), String(contas.length), m(totalGeral), totalGeral ? '100%' : '—'], total: true })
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

  painel.contas(gruposPorTipo(contas), rotulosConta())
  return await painel.guardar()
}

/** Parte de `valor` em `total`, em % com uma casa decimal («—» com total 0). */
function percentagem(valor: number, total: number): string {
  if (!total) return '—'
  return `${((valor / total) * 100).toFixed(1).replace('.', ',')}%`
}
