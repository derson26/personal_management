/**
 * GET /api/valor-base -> valor poupado/investido total, agrupado por moeda.
 *
 * Para cada moeda com contas Poupança/Investimento devolve:
 * - `poupanca`: saldo (`valor`) das contas Poupança "normais" (Poupança Normal e
 *   Poupança Seguro, isto é, sem componente de investimento);
 * - `investimento`: valor total das contas de investimento (tipo `Investimento`
 *   ou Poupança do subtipo `Poupança Investimento`), que inclui o valor líquido
 *   disponível na conta (`valor`) mais o valor atual (`valor_atual`) — ou seja,
 *   saldo líquido + valor investido + variação;
 * - `valor_base`: a soma dos dois;
 * - `contas`: contribuição de cada conta para essa base.
 *
 * Valores em cêntimos.
 */
export default defineEventHandler(() => {
  const db = useDatabase()

  type ContaResumo = {
    id_conta: number
    nome: string
    moeda: string
    sigla_da_moeda: string
    tipo_de_conta: string
    subtipo_de_conta: string | null
    valor: number
    valor_atual: number
  }

  const contas = db
    .prepare(
      `SELECT id_conta, nome, moeda, sigla_da_moeda, tipo_de_conta, subtipo_de_conta, valor, valor_atual
       FROM Conta
       WHERE tipo_de_conta IN ('Poupança', 'Investimento')
       ORDER BY nome COLLATE NOCASE`,
    )
    .all() as ContaResumo[]

  type GrupoMoeda = {
    moeda: string
    sigla_da_moeda: string
    poupanca: number
    investimento: number
    contas: { id_conta: number; nome: string; base: number }[]
  }

  const porMoeda = new Map<string, GrupoMoeda>()

  for (const conta of contas) {
    const ehInvestimento =
      conta.tipo_de_conta === 'Investimento' ||
      (conta.tipo_de_conta === 'Poupança' && conta.subtipo_de_conta === 'Poupança Investimento')
    const base = ehInvestimento ? conta.valor + conta.valor_atual : conta.valor

    let grupo = porMoeda.get(conta.sigla_da_moeda)
    if (!grupo) {
      grupo = {
        moeda: conta.moeda,
        sigla_da_moeda: conta.sigla_da_moeda,
        poupanca: 0,
        investimento: 0,
        contas: [],
      }
      porMoeda.set(conta.sigla_da_moeda, grupo)
    }

    if (ehInvestimento) grupo.investimento += base
    else grupo.poupanca += base

    if (base !== 0) grupo.contas.push({ id_conta: conta.id_conta, nome: conta.nome, base })
  }

  const moedas = [...porMoeda.values()].map((grupo) => ({
    ...grupo,
    valor_base: grupo.poupanca + grupo.investimento,
  }))

  return { moedas }
})
