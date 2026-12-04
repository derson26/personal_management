/**
 * Contas e planos com movimentos não se apagam (a mesma regra do servidor,
 * `app/db/regras-apagar.ts`): estas funções dizem ao cliente se o botão Apagar
 * fica desativado e porquê.
 */
import type { Gasto, Movimento, PercentagensPlano, Plano, PosicaoInvestimento, ReforcoPlano, Rendimento } from '~/types/dominio'

/** Motivo para a conta não se poder apagar (`null` = pode). */
export function bloqueioApagarConta(
  idConta: number,
  movimentos: readonly Pick<Movimento, 'id_conta' | 'id_conta_contraparte'>[],
  posicoes: readonly Pick<PosicaoInvestimento, 'id_conta'>[],
): 'movimentos' | 'acoes' | null {
  if (movimentos.some((m) => m.id_conta === idConta || m.id_conta_contraparte === idConta)) return 'movimentos'
  if (posicoes.some((p) => p.id_conta === idConta)) return 'acoes'
  return null
}

type DoPlano = { mes_ano: string; sigla_da_moeda: string }

/** O plano tem gastos, rendimentos ou reforços (não se pode apagar). */
export function planoTemMovimentos(
  plano: Pick<Plano, 'mes_ano' | 'sigla_da_moeda'>,
  gastos: readonly Pick<Gasto, 'mes_ano' | 'sigla_da_moeda'>[],
  rendimentos: readonly Pick<Rendimento, 'mes_ano' | 'sigla_da_moeda'>[],
  percentagens: readonly Pick<
    PercentagensPlano,
    'mes_ano' | 'sigla_da_moeda' | 'reforco_necessidade' | 'reforco_lazer' | 'reforco_poupanca'
  >[],
  reforcos: readonly Pick<ReforcoPlano, 'mes_ano' | 'sigla_da_moeda'>[] = [],
): boolean {
  const doPlano = (x: DoPlano) => x.mes_ano === plano.mes_ano && x.sigla_da_moeda === plano.sigla_da_moeda
  return (
    gastos.some(doPlano) ||
    rendimentos.some(doPlano) ||
    reforcos.some(doPlano) ||
    percentagens.some(
      (p) => doPlano(p) && (!!p.reforco_necessidade || !!p.reforco_lazer || !!p.reforco_poupanca),
    )
  )
}
