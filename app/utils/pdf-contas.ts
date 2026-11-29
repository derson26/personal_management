/**
 * PDF das contas (Painel › Analisar › Contas e o «Resumo por categoria» de
 * `/contas`): primeiro o resumo por categoria (total de cada tipo de conta e o
 * total geral) e depois cada conta com o nome completo, o tipo/subtipo/IBAN e o
 * valor (saldo + carteira nas contas de investimento). Os textos nunca são
 * cortados com «…».
 */
import type { Conta } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { ehContaInvestimento, ibanVisivel } from '~/utils/dominio'
import { formatarMontante } from '~/utils/formato'
import { gerarPdfAnalise, type LinhaAnalise } from '~/utils/analise'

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

/** Gera o PDF das contas de uma moeda (`contas` já filtradas por essa moeda). */
export async function gerarPdfContas(titulo: string, contas: Conta[], sigla: string): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, sigla)
  const totais = totaisPorTipoDeConta(contas)
  const totalGeral = contas.reduce((soma, conta) => soma + valorTotalDaConta(conta), 0)

  const resumo: LinhaAnalise[] = Object.entries(totais).map(([tipo, valor]) => ({
    rotulo: tipo,
    contas: String(contas.filter((c) => c.tipo_de_conta === tipo).length),
    valor: m(valor),
  }))
  resumo.push({ rotulo: t('contas.totalGeral'), contas: String(contas.length), valor: m(totalGeral), _negrito: '1' })

  // As contas pela ordem das categorias do resumo.
  const ordem = (tipo: string) => {
    const i = ORDEM_TIPOS_CONTA.indexOf(tipo)
    return i < 0 ? ORDEM_TIPOS_CONTA.length : i
  }
  const ordenadas = [...contas].sort((a, b) => ordem(a.tipo_de_conta) - ordem(b.tipo_de_conta))
  const detalhe: LinhaAnalise[] = ordenadas.map((conta) => ({
    rotulo: conta.nome,
    detalhe: [conta.tipo_de_conta, conta.subtipo_de_conta, ibanVisivel(conta)].filter(Boolean).join(' · '),
    valor: m(valorTotalDaConta(conta)),
  }))
  detalhe.push({ rotulo: '', detalhe: '', valor: '' }, { rotulo: t('comum.total'), detalhe: '', valor: m(totalGeral), _negrito: '1' })

  return await gerarPdfAnalise(
    titulo,
    [
      { rotulo: t('contas.resumoCategoria'), chave: 'rotulo', peso: 2.6 },
      { rotulo: t('painel.contas'), chave: 'contas', peso: 0.8, alinharDireita: true },
      { rotulo: t('comum.valor'), chave: 'valor', peso: 1.4, alinharDireita: true },
    ],
    resumo,
    sigla,
    {
      quebrarLinhas: true,
      seccoes: [
        {
          titulo: t('painel.contas'),
          colunas: [
            { rotulo: t('comum.conta'), chave: 'rotulo', peso: 2.2, alinharDireita: false },
            { rotulo: t('comum.tipo'), chave: 'detalhe', peso: 2.4, alinharDireita: false },
            { rotulo: t('comum.valor'), chave: 'valor', peso: 1.3, alinharDireita: true },
          ],
          linhas: detalhe,
        },
      ],
    },
  )
}
