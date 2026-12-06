import type { Conta } from '~/types/dominio'
import { corDoTipo, corDoValor, criarPdfPainel, type LinhaPainel } from '~/utils/pdf-painel'

const ORDEM_TIPOS = ['Ordem', 'Carteira', 'Poupança', 'Investimento', 'Refeição']
const NOMES_TIPO: Record<string, string> = {
  Ordem: 'Contas à Ordem',
  Carteira: 'Carteiras Físicas / Bolso',
  Poupança: 'Contas Poupança',
  Investimento: 'Contas de Investimento',
  Refeição: 'Contas Refeição',
}

/** Cêntimos -> "1 234,56 EUR" (com sinal quando negativo). */
export function formatarValorRelatorio(centimos: number, sigla: string): string {
  const sinal = centimos < 0 ? '-' : ''
  const [inteiro, decimal] = (Math.abs(centimos) / 100).toFixed(2).split('.')
  const milhares = inteiro!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${sinal}${milhares},${decimal} ${sigla}`
}

/** Conta "de investimento": tipo Investimento ou Poupança Investimento. */
function ehInvestimento(conta: Conta): boolean {
  return (
    conta.tipo_de_conta === 'Investimento' ||
    (conta.tipo_de_conta === 'Poupança' && conta.subtipo_de_conta === 'Poupança Investimento')
  )
}

/** Nome do ficheiro PDF, com a data atual. */
export function nomeRelatorio(): string {
  return `saldos-bancarios-${new Date().toISOString().slice(0, 10)}.pdf`
}

/** Totais de um conjunto de contas, por moeda (ordem de aparição). */
export type TotalMoedaRelatorio = { sigla: string; contas: number; saldo: number; atual: number; total: number }

/** Saldo bancário, valor atual da carteira (investimento) e total, por moeda. */
export function totaisRelatorioPorMoeda(contas: Conta[]): TotalMoedaRelatorio[] {
  const porMoeda = new Map<string, TotalMoedaRelatorio>()
  for (const conta of contas) {
    const sigla = conta.sigla_da_moeda
    const t = porMoeda.get(sigla) ?? { sigla, contas: 0, saldo: 0, atual: 0, total: 0 }
    t.contas++
    t.saldo += conta.valor
    if (ehInvestimento(conta)) t.atual += conta.valor_atual
    t.total = t.saldo + t.atual
    porMoeda.set(sigla, t)
  }
  return [...porMoeda.values()]
}

/** Tipos de conta pela ordem do relatório (os desconhecidos no fim). */
function tiposOrdenados(contas: Conta[]): string[] {
  const tipos = new Set(contas.map((c) => c.tipo_de_conta))
  return [...ORDEM_TIPOS.filter((t) => tipos.has(t)), ...[...tipos].filter((t) => !ORDEM_TIPOS.includes(t))]
}

/**
 * Gera o relatório PDF dos saldos bancários atuais, como um painel
 * (`criarPdfPainel`): cartões com o total de cada moeda, tabela com o resumo por
 * tipo de conta e, por fim, cada conta num cartão com borda (agrupadas por tipo).
 * Nas contas de investimento mostra também a carteira e o valor atual; o total
 * de cada moeda é o saldo + o valor atual das carteiras.
 */
export async function gerarRelatorio(contas: Conta[]): Promise<Uint8Array> {
  const painel = await criarPdfPainel('Relatório de Saldos Bancários', {
    direita: `${contas.length} ${contas.length === 1 ? 'conta' : 'contas'}`,
    formatar: formatarValorRelatorio,
  })

  if (!contas.length) {
    painel.vazio('Sem contas registadas.')
    return await painel.guardar()
  }

  painel.seccao('Resumo por moeda')
  painel.indicadores(
    totaisRelatorioPorMoeda(contas).map((t) => ({
      rotulo: `Total ${t.sigla}`,
      valor: formatarValorRelatorio(t.total, t.sigla),
      corValor: corDoValor(t.total),
      linhas: [
        { rotulo: 'Saldo bancário', valor: formatarValorRelatorio(t.saldo, t.sigla) },
        ...(t.atual !== 0 ? [{ rotulo: 'Valor atual das carteiras', valor: formatarValorRelatorio(t.atual, t.sigla) }] : []),
        { rotulo: 'Contas', valor: String(t.contas) },
      ],
    })),
  )

  const tipos = tiposOrdenados(contas)
  const linhas: LinhaPainel[] = []
  for (const tipo of tipos) {
    for (const t of totaisRelatorioPorMoeda(contas.filter((c) => c.tipo_de_conta === tipo))) {
      linhas.push({
        celulas: [NOMES_TIPO[tipo] ?? tipo, t.sigla, String(t.contas), formatarValorRelatorio(t.saldo, t.sigla)],
        marca: corDoTipo(tipo),
        cores: { 3: corDoValor(t.saldo) },
      })
    }
  }
  painel.tabela(
    'Resumo por tipo de conta',
    [
      { titulo: 'Tipo de conta', peso: 0.46 },
      { titulo: 'Moeda', peso: 0.14 },
      { titulo: 'N.º de contas', peso: 0.16, direita: true },
      { titulo: 'Saldo', peso: 0.24, direita: true },
    ],
    linhas,
  )

  painel.contas(
    tipos.map((tipo) => {
      const doTipo = contas.filter((c) => c.tipo_de_conta === tipo)
      return { titulo: `${NOMES_TIPO[tipo] ?? tipo} (${doTipo.length})`, cor: corDoTipo(tipo), contas: doTipo }
    }),
  )
  return await painel.guardar()
}
